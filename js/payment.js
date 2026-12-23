window.PaymentManager = (() => {
  let db;
  async function init(){db=await GitHubDB.get();await FeeManager.init();return db;}
  const paymentTime = form => {
    const value=form.datetime||`${form.date||Utils.today()}T${form.time||Utils.dateTimeLocalNow().slice(11)}`;
    if(!/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(value))throw new Error('Enter a valid payment date and time');
    return {date:value.slice(0,10),time:value.slice(11,16)};
  };
  const transactionReference = form => {
    const value=String(form.reference||'').trim();
    if(!value)throw new Error('Transaction reference or cash receipt number is required');
    return value;
  };
  async function recordPayment(form) {
    await init();
    const fee=db.fees.find(f=>f.id===form.feeId);
    if(!fee||fee.cancelled) throw new Error('The selected fee record is cancelled or unavailable');
    const detail=FeeManager.feeDetail(fee);
    const amount=Number(form.amount);
    if(!amount||amount<=0)throw new Error('Payment amount must be greater than zero');
    if(amount>detail.remaining)throw new Error(`Payment cannot exceed remaining amount of ${Utils.money(detail.remaining)}`);
    const timestamp=paymentTime(form),reference=transactionReference(form);
    const transactionId=Utils.id('TXN',db.payments.map(payment=>({id:payment.transactionId})));
    db.payments.push({id:Utils.id('PAY',db.payments),transactionId,transactionAmount:amount,studentId:fee.studentId,feeId:fee.id,
      category:fee.category,month:fee.month||'',amount,...timestamp,datetime:`${timestamp.date}T${timestamp.time}`,mode:form.mode,
      parentId:db.students.find(s=>s.id===fee.studentId)?.parentId||'',reference});
    await GitHubDB.save();
  }
  const monthAfter = value => {
    const [year,month]=value.split('-').map(Number);
    return month===12?`${year+1}-01`:`${year}-${String(month+1).padStart(2,'0')}`;
  };
  async function recordFamilyPayment(form) {
    await init();
    const amount=Math.round(Number(form.amount));
    if(!Number.isFinite(amount)||amount<=0) throw new Error('Payment amount must be greater than zero');
    const parent=db.parents.find(p=>p.id===form.parentId);
    if(!parent) throw new Error('Select a valid parent');
    const timestamp=paymentTime(form),reference=transactionReference(form);
    const children=db.students.filter(s=>s.parentId===parent.id);
    if(!children.length) throw new Error('This parent has no linked students');
    if(form.discountType&&!Number(form.discountAmount)) throw new Error('Enter the discount amount');

    const familyFees=db.fees.filter(f=>children.some(s=>s.id===f.studentId)&&FeeManager.activeFees(f))
      .sort((a,b)=>(a.month||a.dueDate?.slice(0,7)||'9999').localeCompare(b.month||b.dueDate?.slice(0,7)||'9999')
        ||a.studentId.localeCompare(b.studentId));
    const currentDue=familyFees.reduce((sum,fee)=>sum+FeeManager.feeDetail(fee).remaining,0);
    let discountTotal=0;
    if(form.discountType==='percentage'){
      const percent=Number(form.discountAmount);
      if(!Number.isFinite(percent)||percent<1||percent>40)throw new Error('Percentage discount must be between 1% and 40%');
      discountTotal=Math.round(currentDue*percent/100);
    }else if(form.discountType==='fixed'){
      discountTotal=Math.round(Number(form.discountAmount));
      if(!Number.isFinite(discountTotal)||discountTotal<=0)throw new Error('Enter a custom discount greater than zero');
      if(discountTotal>currentDue)throw new Error(`Discount cannot exceed the family balance of ${Utils.money(currentDue)}`);
    }else if(form.discountType)throw new Error('Choose a valid discount type');

    const newFeeIds=[];
    const discountIds=[];
    const paymentCount=db.payments.length;
    const transactionId=Utils.id('TXN',db.payments.map(payment=>({id:payment.transactionId})));
    try {
      let discountLeft=discountTotal;
      for(const fee of familyFees){
        if(discountLeft<=0)break;
        const share=Math.min(discountLeft,FeeManager.feeDetail(fee).remaining);
        if(share>0){
          const discount=FeeManager.addFeeDiscount(fee.id,'fixed',share);
          discountIds.push(discount.id);
          discountLeft-=share;
        }
      }

      let left=amount;
      const allocations=[];
      for(const fee of familyFees){
        const due=FeeManager.feeDetail(fee).remaining;
        if(!due||left<=0)continue;
        const paid=Math.min(left,due);
        allocations.push({fee,amount:paid});
        left-=paid;
      }

      if(left>0){
        const activeChildren=children.filter(s=>s.status==='active').sort((a,b)=>(a.admissionDate||'').localeCompare(b.admissionDate||'')||a.id.localeCompare(b.id));
        if(!activeChildren.length)throw new Error('No active student is available for advance tuition');
        const nextMonths=new Map(activeChildren.map(student=>{
          const months=db.fees.filter(f=>f.studentId===student.id&&f.category==='tuition'&&f.month&&FeeManager.activeFees(f)).map(f=>f.month).sort();
          return [student.id,months.length?monthAfter(months[months.length-1]):Utils.monthKey()];
        }));
        let advanceMonths=0;
        while(left>0){
          let allocatedThisRound=false;
          for(const student of activeChildren){
            if(left<=0)break;
            if(++advanceMonths>120*activeChildren.length)throw new Error('Advance payment cannot exceed 120 future tuition months per student');
            const month=nextMonths.get(student.id);
            const fee={id:Utils.id('F',db.fees),studentId:student.id,category:'tuition',
              amount:Number(student.monthlyFee)||300,month,
              dueDate:`${month}-${String(db.settings.monthlyDueDay||10).padStart(2,'0')}`,
              status:'active',cancelled:false};
            db.fees.push(fee);newFeeIds.push(fee.id);
            const paid=Math.min(left,fee.amount);
            allocations.push({fee,amount:paid,advance:true});
            left-=paid;allocatedThisRound=true;
            nextMonths.set(student.id,monthAfter(month));
          }
          if(!allocatedThisRound)throw new Error('Unable to allocate advance tuition');
        }
      }
      allocations.forEach(({fee,amount:paid,advance})=>db.payments.push({
        id:Utils.id('PAY',db.payments),transactionId,transactionAmount:amount,studentId:fee.studentId,feeId:fee.id,category:fee.category,month:fee.month||'',
        parentId:parent.id,amount:paid,...timestamp,datetime:`${timestamp.date}T${timestamp.time}`,
        mode:form.mode||'Cash',reference,advance:Boolean(advance)
      }));
      await GitHubDB.save();
      return { allocations,discount:discountTotal };
    } catch(error) {
      db.discounts=db.discounts.filter(item=>!discountIds.includes(item.id));
      db.payments.splice(paymentCount);
      db.fees=db.fees.filter(fee=>!newFeeIds.includes(fee.id));
      throw error;
    }
  }
  const allPaymentsForStudent=studentId=>(db?.payments||[]).filter(p=>p.studentId===studentId);
  const monthCollection=()=>{const month=Utils.monthKey();return(db?.payments||[]).filter(p=>Utils.monthKey(p.date)===month).reduce((s,p)=>s+(Number(p.amount)||0),0);};
  function familyPaymentHistory(parentId){
    if(!db)throw new Error('Payment data has not been initialized');
    const children=db.students.filter(student=>student.parentId===parentId);
    const childIds=new Set(children.map(student=>student.id));
    const childNames=new Map(children.map(student=>[student.id,student.name]));
    const groups=new Map();
    (db.payments||[]).filter(payment=>payment.parentId===parentId||childIds.has(payment.studentId)).forEach(payment=>{
      const date=payment.date||payment.datetime?.slice(0,10)||'';
      const time=payment.time||payment.datetime?.slice(11,16)||'';
      const reference=String(payment.reference||'').trim();
      const key=payment.transactionId
        ?`transaction:${payment.transactionId}`
        :reference
          ?`legacy:${JSON.stringify([parentId,date,time,payment.mode||'',reference])}`
          :`payment:${payment.id}`;
      let group=groups.get(key);
      if(!group){
        group={date,time,mode:payment.mode||'',reference,transactionId:payment.transactionId||'',
          paymentIds:new Set(),students:new Set(),amount:0,transactionAmount:null};
        groups.set(key,group);
      }
      group.paymentIds.add(payment.id);
      if(childNames.has(payment.studentId))group.students.add(childNames.get(payment.studentId));
      group.amount+=Number(payment.amount)||0;
      if(group.transactionAmount===null&&payment.transactionAmount!==undefined&&Number.isFinite(Number(payment.transactionAmount))){
        group.transactionAmount=Number(payment.transactionAmount);
      }
    });
    return [...groups.values()].map(group=>({
      ...group,
      paymentId:group.transactionId||[...group.paymentIds].join(', '),
      studentNames:[...group.students].join(', ')||'-',
      amount:group.transactionAmount===null?group.amount:group.transactionAmount
    })).sort((a,b)=>`${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));
  }
  return { init,recordPayment,recordFamilyPayment,allPaymentsForStudent,monthCollection,familyPaymentHistory };
})();
