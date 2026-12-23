window.FeeManager = (() => {
  let db;
  const activeFees = fee => fee && !fee.cancelled && fee.status !== 'cancelled';
  async function init() { db=await GitHubDB.get(); return db; }
  async function generateMonthlyFees() {
    await init();
    const current=Utils.monthKey();
    let changed=false;
    db.students.filter(s=>s.status==='active').forEach(student=>{
      const admission=String(student.admissionDate || '1970-01-01').slice(0,7);
      let cursor=admission;
      while (cursor <= current) {
        const exists=db.fees.some(f=>activeFees(f)&&f.studentId===student.id&&f.category==='tuition'&&f.month===cursor);
        if (!exists) {
          db.fees.push({
            id:Utils.id('F',db.fees),studentId:student.id,category:'tuition',
            amount:Number(student.monthlyFee)||300,month:cursor,
            dueDate:`${cursor}-${String(db.settings.monthlyDueDay||10).padStart(2,'0')}`,
            status:'active',cancelled:false
          });
          changed=true;
        }
        const [y,m]=cursor.split('-').map(Number);
        cursor=m===12?`${y+1}-01`:`${y}-${String(m+1).padStart(2,'0')}`;
      }
    });
    if (changed) await GitHubDB.save();
  }
  const discountForFee = fee => {
    if (!db) return 0;
    const matches=(db.discounts||[]).filter(d=>d.status!=='cancelled'&&!d.cancelled&&d.studentId===fee.studentId
      && (!d.feeId||d.feeId===fee.id)
      && (!d.category||d.category===fee.category||d.category==='all')
      && (!d.month||d.month===fee.month));
    return matches.reduce((sum,d)=>{
      const amount=d.type==='percentage'?Math.round((Number(fee.amount)||0)*Number(d.amount)/100):Number(d.amount)||0;
      return sum+amount;
    },0);
  };
  const paidForFee = fee => (db.payments||[]).filter(p=>p.feeId===fee.id||(!p.feeId&&p.category===fee.category&&p.studentId===fee.studentId&&(!fee.month||p.month===fee.month)))
    .reduce((sum,p)=>sum+(Number(p.amount)||0),0);
  const feeDetail = fee => {
    const gross=Number(fee.amount)||0;
    const discount=Math.min(gross,discountForFee(fee));
    const paid=Math.min(gross-discount,paidForFee(fee));
    return {gross,discount,net:gross-discount,paid,remaining:Math.max(0,gross-discount-paid)};
  };
  const studentFees = studentId => (db.fees||[]).filter(f=>f.studentId===studentId&&activeFees(f));
  const studentTotals = studentId => {
    const totals={tuition:0,late:0,exam:0,discount:0,paid:0,due:0,gross:0};
    studentFees(studentId).forEach(f=>{
      const d=feeDetail(f);       totals[f.category]=(totals[f.category]||0)+d.remaining;
      totals.discount+=d.discount; totals.paid+=d.paid; totals.due+=d.remaining; totals.gross+=d.gross;
    });
    return totals;
  };
  const parentTotals = parentId => {
    const result={tuition:0,late:0,exam:0,discount:0,paid:0,due:0,gross:0};
    db.students.filter(s=>s.parentId===parentId).forEach(s=>{
      const t=studentTotals(s.id);
      ['tuition','late','exam','discount','paid','due','gross'].forEach(k=>result[k]=(result[k]||0)+t[k]);
    });
    return result;
  };
  const statusForFee = fee => {
    const d=feeDetail(fee);
    if(d.remaining===0)return 'Paid';
    if(d.paid>0)return 'Partial Paid';
    return 'Unpaid';
  };
  async function addFee(form) {
    await init();
    const selectedMonths=Array.isArray(form.months)?form.months:form.months?[form.months]:[form.month];
    const months=[...new Set(selectedMonths.filter(Boolean))];
    const amount=Number(form.amount);
    if(!Number.isFinite(amount)||amount<=0)throw new Error('Fee amount must be greater than zero');
    if(form.category!=='exam'&&!months.length)throw new Error('Select at least one month');
    const student=db.students.find(item=>item.id===form.studentId);
    if(!student)throw new Error('Select a valid student');
    if(form.category==='tuition'){
      const admissionMonth=String(student.admissionDate||'1970-01').slice(0,7);
      if(months.some(month=>month<admissionMonth))throw new Error('Tuition cannot be added before the admission month');
    }
    const duplicates=form.category==='tuition'?months.filter(month=>db.fees.some(f=>activeFees(f)&&f.studentId===student.id&&f.category==='tuition'&&f.month===month)):[];
    if(duplicates.length)throw new Error(`Tuition already exists for: ${duplicates.map(Utils.monthLabel).join(', ')}`);
    const feeMonths=form.category==='exam'?['']:months;
    feeMonths.forEach(month=>{
      const fee={id:Utils.id('F',db.fees),studentId:form.studentId,category:form.category,
        amount,month,dueDate:form.category==='tuition'?`${month}-${String(db.settings.monthlyDueDay||10).padStart(2,'0')}`:form.dueDate||'',
        status:'active',cancelled:false};
      if(form.category==='exam'){fee.examName=form.examName||'';fee.examType=form.examType||'Other Examination';fee.examSession=form.examSession||'';}
      db.fees.push(fee);
    });
    await GitHubDB.save();
  }
  async function cancelFee(id) { await init(); const fee=db.fees.find(f=>f.id===id); if(fee){fee.cancelled=true;fee.status='cancelled';await GitHubDB.save();} }
  async function editFee(id, changes) {
    await init();
    const fee=db.fees.find(f=>f.id===id);
    if(!fee) throw new Error('Fee record not found');
    if(fee.category==='tuition' && db.payments.some(p=>p.feeId===id)){
      throw new Error('Use a payment adjustment workflow before changing a fee with payments');
    }
    Object.assign(fee,changes);
    fee.amount=Number(changes.amount);
    await GitHubDB.save();
  }
  const addFeeDiscount = (feeId, type, amount) => {
    const fee=db.fees.find(f=>f.id===feeId);
    if(!fee||!activeFees(fee)) throw new Error('Selected fee record is unavailable');
    const value=Number(amount);
    if(!Number.isFinite(value)||value<=0) throw new Error('Enter a discount greater than zero');
    if(type==='percentage'&&(value<1||value>40)) throw new Error('Percentage discount must be between 1% and 40%');
    if(type!=='percentage'&&type!=='fixed') throw new Error('Choose a valid discount type');
    const detail=feeDetail(fee);
    const discount=type==='percentage'?Math.round(detail.gross*value/100):Math.round(value);
    const remaining=detail.remaining;
    if(discount>remaining) throw new Error(`Discount cannot exceed the remaining fee of ${Utils.money(remaining)}`);
    const record={id:Utils.id('D',db.discounts),studentId:fee.studentId,feeId:fee.id,category:fee.category,month:fee.month||'',type,amount:value,status:'active',reason:'Discount at payment'};
    db.discounts.push(record);
    return record;
  };
  return { init,generateMonthlyFees,feeDetail,studentFees,studentTotals,parentTotals,statusForFee,addFee,cancelFee,editFee,addFeeDiscount,activeFees };
})();
