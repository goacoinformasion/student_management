window.AdminApp = (() => {
  let db;
  async function init(){
    Auth.requireAdmin();
    await GitHubDB.load();db=await GitHubDB.get();
    await FeeManager.generateMonthlyFees();db=await GitHubDB.get();
    await PaymentManager.init();
  }
  async function start(){
    await init();
    document.getElementById('currentDate').textContent=Utils.currentDateLabel();
    await updateSyncStatus();
    window.addEventListener('sfm:sync',updateSyncStatus);
    document.getElementById('mobileMenu').onclick=()=>document.querySelector('.sidebar').classList.toggle('open');
    document.querySelectorAll('[data-view]').forEach(btn=>btn.onclick=()=>{
      document.querySelectorAll('[data-view]').forEach(b=>b.classList.remove('active'));btn.classList.add('active');
      document.querySelector('.sidebar').classList.remove('open');
      if(btn.dataset.view==='dashboard')renderDashboard();
      if(btn.dataset.view==='students')StudentManager.renderTable();
      if(btn.dataset.view==='parents')ParentManager.renderTable();
      if(btn.dataset.view==='monthly')renderMonthlyReport();
    });
    document.getElementById('adminLogout').onclick=()=>{sessionStorage.removeItem('sfm-admin');location.href='index.html';};
    document.getElementById('backupBtn').onclick=()=>showDataTools();
    document.getElementById('syncCheckBtn').onclick=checkGitHubSync;
    renderDashboard();
  }
  async function updateSyncStatus(){
    const status=await GitHubDB.syncStatus();
    const label=document.getElementById('syncStatus');
    if(!label)return;
    label.textContent=status.mode==='demo'?'Demo mode · Browser storage':`GitHub · ${status.owner}/${status.repo}${status.lastSyncAt?` · Synced ${new Date(status.lastSyncAt).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}`:''}`;
  }
  async function checkGitHubSync(){
    const button=document.getElementById('syncCheckBtn');
    button.disabled=true;
    try{
      const result=await GitHubDB.checkSync();
      if(result.mode==='demo')Utils.showToast('Demo Mode is active; set GitHub settings to enable remote sync');
      else Utils.showToast('GitHub sync endpoint is reachable');
      await updateSyncStatus();
    }catch(error){Utils.showToast(error.message,true);}
    finally{button.disabled=false;}
  }
  function renderDashboard(){
    document.getElementById('pageTitle').textContent='Dashboard';
    const students=db.students.filter(s=>s.status==='active');
    let totalDue=0,tuitionDue=0,lateDue=0,examDue=0;
    students.forEach(s=>{const t=FeeManager.studentTotals(s.id);totalDue+=t.due;tuitionDue+=t.tuition-t.paid*0;lateDue+=t.late;examDue+=t.exam;});
    const dueStudents=students.map(s=>({student:s,totals:FeeManager.studentTotals(s.id)})).filter(x=>x.totals.due>0);
    const month=Utils.monthKey();
    const thisMonth=(db.payments||[]).filter(p=>Utils.monthKey(p.date)===month).reduce((s,p)=>s+Number(p.amount||0),0);
    document.getElementById('appContent').innerHTML=`<div class="cards">
      <div class="card summary-card accent"><div class="label">Total Students</div><div class="value">${students.length}</div></div>
      <div class="card summary-card"><div class="label">Total Due Fee</div><div class="value">${Utils.money(totalDue)}</div></div>
      <div class="card summary-card"><div class="label">This Month Paid Fee</div><div class="value">${Utils.money(thisMonth)}</div></div>
      <div class="card summary-card"><div class="label">Due Fee Students</div><div class="value">${dueStudents.length}</div></div>
    </div>
    <div class="cards">
      <div class="card"><div class="detail-label">Total Tuition Fee Due</div><div class="detail-value">${Utils.money(tuitionDue)}</div></div>
      <div class="card"><div class="detail-label">Total Late Fee Due</div><div class="detail-value">${Utils.money(lateDue)}</div></div>
      <div class="card"><div class="detail-label">Total Exam Fee Due</div><div class="detail-value">${Utils.money(examDue)}</div></div>
      <div class="card"><div class="detail-label">Total Overall Due</div><div class="detail-value">${Utils.money(totalDue)}</div></div>
    </div>
    <section class="panel"><div class="panel-header"><h2>Due Fee Students</h2><div><button class="btn btn-primary" id="addFeeBtn">Add Fee</button> <button class="btn btn-secondary" id="recordPaymentBtn">Record Family Payment</button></div></div>
      <div class="table-wrap"><table><thead><tr><th>Student ID</th><th>Student Name</th><th>Parent Name</th><th>Parent Mobile</th><th>Tuition Due</th><th>Late Due</th><th>Exam Due</th><th>Total Due</th><th>Due Months</th><th>Action</th></tr></thead><tbody>${dueStudents.map(x=>{
        const s=x.student,p=db.parents.find(p=>p.id===s.parentId)||{},t=x.totals;
        const months=[...new Set(FeeManager.studentFees(s.id).filter(f=>FeeManager.feeDetail(f).remaining>0).map(f=>f.month).filter(Boolean))].map(Utils.monthLabel).join(', ')||'-';
        return `<tr><td>${s.id}</td><td><strong>${Utils.escapeHtml(s.name)}</strong></td><td>${Utils.escapeHtml(p.name||'-')}</td><td>${Utils.escapeHtml(p.phone||'-')}</td><td>${Utils.money(t.tuition)}</td><td>${Utils.money(t.late)}</td><td>${Utils.money(t.exam)}</td><td>${Utils.money(t.due)}</td><td>${Utils.escapeHtml(months)}</td><td><button class="btn btn-secondary btn-small" data-dashboard-view="${s.id}">View Details</button></td></tr>`;
      }).join('')||'<tr><td colspan="10">No outstanding dues</td></tr>'}</tbody></table></div></section>`;
    document.getElementById('addFeeBtn').onclick=openAddFee;
    document.getElementById('recordPaymentBtn').onclick=openPayment;
    document.querySelectorAll('[data-dashboard-view]').forEach(b=>b.onclick=()=>StudentManager.openDetails(b.dataset.dashboardView).catch(error=>Utils.showToast(error.message,true)));
  }
  function openAddFee(){
    const studentOptions=db.students.map(s=>`<option value="${s.id}">${Utils.escapeHtml(s.name)} (${s.id})</option>`).join('');
    Utils.openModal('Add Fee',`<form id="feeForm" class="form-grid">
      <label>Student<select name="studentId" required><option value="">Select student</option>${studentOptions}</select></label>
      <label>Fee Category<select name="category" id="feeCategory" required><option value="tuition">Tuition Fee</option><option value="late">Late Fee</option><option value="exam">Exam Fee</option></select></label>
      <label>Amount (₹)<input name="amount" type="number" min="1" required></label>
      <div id="monthField" class="full"><span class="field-label">Applicable Months</span><div class="month-picker">${monthChoices()}</div></div>
      <label id="examNameField" class="hidden">Exam Name<input name="examName" placeholder="Half Yearly Examination"></label>
      <label id="examTypeField" class="hidden">Exam Type<select name="examType"><option>Monthly Test</option><option>Half Yearly Examination</option><option>Annual Examination</option><option>Other Examination</option></select></label>
      <label>Due Date<input name="dueDate" type="date" value="${Utils.today()}"></label>
      <div class="full"><button class="btn btn-primary">Save Fee</button></div></form>`);
    const category=document.getElementById('feeCategory');
    const toggle=()=>{document.getElementById('examNameField').classList.toggle('hidden',category.value!=='exam');document.getElementById('examTypeField').classList.toggle('hidden',category.value!=='exam');document.getElementById('monthField').classList.toggle('hidden',category.value==='exam');};
    category.onchange=toggle;
    document.getElementById('feeForm').onsubmit=async e=>{
      e.preventDefault();const f=new FormData(e.target),values=Object.fromEntries(f.entries());
      values.months=f.getAll('months');
      try{
        await FeeManager.addFee(values);
        db=await GitHubDB.get();Utils.closeModal();Utils.showToast('Fee record added');renderDashboard();
      }catch(error){Utils.showToast(error.message,true);}
    };
  }
  function monthChoices(){
    const result=[];
    for(let i=-12;i<=3;i++){
      const d=new Date();d.setDate(1);d.setMonth(d.getMonth()+i);
      const key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
      result.push(`<label class="month-choice"><input type="checkbox" name="months" value="${key}" ${i===0?'checked':''}><span>${Utils.monthLabel(key)}</span></label>`);
    }
    return result.join('');
  }
  function openPayment(){
    const parents=db.parents.map(p=>`<option value="${p.id}">${Utils.escapeHtml(p.name)} · ${Utils.escapeHtml(p.phone)}</option>`).join('');
    Utils.openModal('Record Family Payment',`<form id="paymentForm" class="form-grid">
      <label>Parent<select name="parentId" id="paymentParent" required><option value="">Select parent</option>${parents}</select></label>
      <section class="payment-box full">
        <label>Payment Amount (₹)<input name="amount" id="paymentAmount" type="number" min="1" step="1" inputmode="numeric" placeholder="Enter amount received" required></label>
        <label>Discount<select name="discountType" id="discountType"><option value="">No discount</option><option value="percentage">Percentage</option><option value="fixed">Custom amount</option></select></label>
        <label id="discountPercentField" class="hidden">Discount Percentage<select id="discountPercent"><option value="1">1%</option>${Array.from({length:39},(_,i)=>`<option value="${i+2}">${i+2}%</option>`).join('')}</select></label>
        <label id="discountCustomField" class="hidden">Custom Discount (₹)<input id="discountCustom" type="number" min="0" step="1" inputmode="numeric" placeholder="Auto-calculated; edit for a custom amount"></label>
        <input type="hidden" name="discountAmount" id="discountAmountHidden" value="">
        <p id="paymentHint" class="payment-hint full">Select a parent to see the family's outstanding balance. Any extra payment is assigned as tuition advance across their children.</p>
      </section>
      <label>Payment Date & Time<input name="datetime" type="datetime-local" value="${Utils.dateTimeLocalNow()}" required></label>
      <label>Payment Mode<select name="mode"><option>Cash</option><option>UPI</option><option>Other</option></select></label>
      <label class="full">Transaction Reference / Cash Receipt Number<input name="reference" placeholder="Required for every payment" required></label>
      <div class="full"><button class="btn btn-primary payment-submit">Save Payment</button></div></form>`);
    const parent=document.getElementById('paymentParent');
    const refreshPayment=()=>{
      const familyDue=parent.value?FeeManager.parentTotals(parent.value).due:0;
      const type=document.getElementById('discountType').value;
      const percent=Number(document.getElementById('discountPercent').value)||0;
      const custom=Number(document.getElementById('discountCustom').value)||0;
      const discount=type==='percentage'?Math.round(familyDue*percent/100):type==='fixed'?custom:0;
      const amount=Number(document.getElementById('paymentAmount').value)||0;
      const extra=Math.max(0,amount-Math.max(0,familyDue-discount));
      document.getElementById('discountAmountHidden').value=type==='percentage'?String(percent):type==='fixed'?String(custom):'';
      document.getElementById('paymentHint').textContent=`Family balance: ${Utils.money(familyDue)} · Discount: ${Utils.money(discount)} · Balance after discount: ${Utils.money(Math.max(0,familyDue-discount))}${extra?` · ${Utils.money(extra)} will be assigned as advance tuition.`:''}`;
    };
    const updatePercentDiscount=()=>{
      const familyDue=parent.value?FeeManager.parentTotals(parent.value).due:0;
      const value=Math.round(familyDue*Number(document.getElementById('discountPercent').value)/100);
      document.getElementById('discountCustom').value=String(value);
      refreshPayment();
    };
    parent.onchange=()=>discountType.value==='percentage'?updatePercentDiscount():refreshPayment();
    const discountType=document.getElementById('discountType');
    discountType.onchange=()=>{
      const percent=discountType.value==='percentage',custom=discountType.value==='fixed';
      document.getElementById('discountPercentField').classList.toggle('hidden',!percent);
      document.getElementById('discountCustomField').classList.toggle('hidden',!custom&&!percent);
      if(percent)updatePercentDiscount();
      else if(custom)refreshPayment();
      else{document.getElementById('discountCustom').value='';refreshPayment();}
    };
    document.getElementById('discountPercent').onchange=updatePercentDiscount;
    document.getElementById('discountCustom').oninput=()=>{
      if(discountType.value==='percentage')discountType.value='fixed';
      document.getElementById('discountPercentField').classList.add('hidden');
      refreshPayment();
    };
    document.getElementById('paymentAmount').oninput=refreshPayment;
    document.getElementById('paymentForm').onsubmit=async e=>{
      e.preventDefault();
      const form=Object.fromEntries(new FormData(e.target).entries());
      if(form.discountType==='percentage')form.discountAmount=document.getElementById('discountPercent').value;
      else if(form.discountType==='fixed')form.discountAmount=document.getElementById('discountCustom').value;
      else form.discountAmount='';
      try{
        const result=await PaymentManager.recordFamilyPayment(form);
        db=await GitHubDB.get();Utils.closeModal();
        Utils.showToast(result.allocations.some(item=>item.advance)?'Family payment saved with tuition advance':'Family payment saved');
        renderDashboard();
      }catch(error){Utils.showToast(error.message,true);}
    };
  }
  function renderMonthlyReport(){
    document.getElementById('pageTitle').textContent='Monthly Fee Accounts';
    const months=new Map();
    db.fees.filter(FeeManager.activeFees).forEach(fee=>{
      const month=fee.month||(fee.dueDate||'').slice(0,7);
      if(!month)return;
      if(!months.has(month))months.set(month,{month,gross:0,discount:0,paid:0,due:0,fees:[]});
      const row=months.get(month),detail=FeeManager.feeDetail(fee);
      row.gross+=detail.gross;row.discount+=detail.discount;row.paid+=detail.paid;row.due+=detail.remaining;row.fees.push(fee);
    });
    const rows=[...months.values()].sort((a,b)=>b.month.localeCompare(a.month));
    const totalPaid=rows.reduce((sum,row)=>sum+row.paid,0);
    const totalDue=rows.reduce((sum,row)=>sum+row.due,0);
    document.getElementById('appContent').innerHTML=`<div class="cards">
      <div class="card summary-card"><div class="label">Months With Fee Records</div><div class="value">${rows.length}</div></div>
      <div class="card summary-card accent"><div class="label">Total Paid By Fee Month</div><div class="value">${Utils.money(totalPaid)}</div></div>
      <div class="card summary-card"><div class="label">Total Fee Due</div><div class="value">${Utils.money(totalDue)}</div></div>
      </div>
      <section class="panel"><div class="panel-header"><h2>Monthly Due & Paid</h2><span class="muted">Amounts are grouped by fee month, not payment date.</span></div>
      <div class="table-wrap"><table><thead><tr><th>Month</th><th>Total Fee</th><th>Discount</th><th>Paid</th><th>Due</th><th>Due Students</th></tr></thead><tbody>
      ${rows.map(row=>`<tr><td><strong>${Utils.monthLabel(row.month)}</strong></td><td>${Utils.money(row.gross)}</td><td>${Utils.money(row.discount)}</td><td>${Utils.money(row.paid)}</td><td>${Utils.money(row.due)}</td><td><button class="btn btn-secondary btn-small" data-month-due="${row.month}">Show Due Students</button></td></tr>`).join('')||'<tr><td colspan="6">No fee records yet</td></tr>'}
      </tbody></table></div></section>`;
    document.querySelectorAll('[data-month-due]').forEach(button=>button.onclick=()=>showMonthDue(button.dataset.monthDue));
  }
  function showMonthDue(month){
    const dueByStudent=new Map();
    db.fees.filter(f=>FeeManager.activeFees(f)&&(f.month||(f.dueDate||'').slice(0,7))===month).forEach(fee=>{
      const due=FeeManager.feeDetail(fee).remaining;
      if(!due)return;
      const student=db.students.find(s=>s.id===fee.studentId);
      if(!student)return;
      const parent=db.parents.find(p=>p.id===student.parentId)||{};
      const row=dueByStudent.get(student.id)||{student,parent,due:0,categories:new Set()};
      row.due+=due;row.categories.add(fee.category);dueByStudent.set(student.id,row);
    });
    const rows=[...dueByStudent.values()];
    Utils.openModal(`${Utils.monthLabel(month)} — Students With Due`,`<div class="table-wrap"><table><thead><tr><th>Student</th><th>Student ID</th><th>Parent</th><th>Mobile</th><th>Fee Categories</th><th>Due</th></tr></thead><tbody>
      ${rows.map(row=>`<tr><td>${Utils.escapeHtml(row.student.name)}</td><td>${row.student.id}</td><td>${Utils.escapeHtml(row.parent.name||'-')}</td><td>${Utils.escapeHtml(row.parent.phone||'-')}</td><td>${[...row.categories].join(', ')}</td><td>${Utils.money(row.due)}</td></tr>`).join('')||'<tr><td colspan="6">No students have a pending balance for this month.</td></tr>'}
      </tbody></table></div>`);
  }
  function showDataTools(){
    Utils.openModal('Backup & Restore',`<div class="form-grid"><button class="btn btn-primary" id="downloadBackup">Download Backup</button>
      <label>Import JSON Backup<input id="importBackup" type="file" accept="application/json"></label></div>
      <p class="muted" style="margin-top:18px">Import replaces the current demo database only after confirmation.</p>`);
    document.getElementById('downloadBackup').onclick=()=>GitHubDB.backupData();
    document.getElementById('importBackup').onchange=async e=>{
      const file=e.target.files[0];if(!file)return;
      try{const data=JSON.parse(await file.text());if(!confirm('Replace existing data with this backup?'))return;await GitHubDB.restoreData(data);db=await GitHubDB.get();Utils.closeModal();Utils.showToast('Backup restored');renderDashboard();}
      catch(error){Utils.showToast(error.message,true);}
    };
  }
  return { start,renderDashboard };
})();
