window.StudentManager = (() => {
  let db;
  async function init(){db=await GitHubDB.get();await FeeManager.init();return db;}
  const statusClass = status => `status status-${status.toLowerCase().replaceAll(' ','-')}`;
  async function renderTable(containerId='appContent') {
    await init();
    const container=document.getElementById(containerId);
    container.innerHTML=`<section class="panel"><div class="panel-header"><h2>Student Management</h2><button class="btn btn-primary" id="addStudentBtn">Add Student</button></div>
      <div class="toolbar"><div class="search-box"><input id="studentSearch" placeholder="Search name, ID or parent"></div>
      <select id="studentFilter" class="filter-select"><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
      <div class="table-wrap"><table><thead><tr><th>Student ID</th><th>Student Name</th><th>Parent Name</th><th>Parent Mobile</th><th>Monthly Tuition</th><th>Total Paid</th><th>Total Due</th><th>Status</th><th>Action</th></tr></thead><tbody id="studentRows"></tbody></table></div></section>`;
    const draw=()=>{
      const term=document.getElementById('studentSearch').value.toLowerCase();
      const filter=document.getElementById('studentFilter').value;
      const rows=db.students.filter(s=>{
        const parent=db.parents.find(p=>p.id===s.parentId)||{};
        const match=`${s.id} ${s.name} ${parent.name||''}`.toLowerCase().includes(term);
        return match&&(filter==='all'||s.status===filter);
      }).map(s=>{
        const parent=db.parents.find(p=>p.id===s.parentId)||{};
        const totals=FeeManager.studentTotals(s.id);
        return `<tr><td>${Utils.escapeHtml(s.id)}</td><td><strong>${Utils.escapeHtml(s.name)}</strong></td><td>${Utils.escapeHtml(parent.name||'-')}</td><td>${Utils.escapeHtml(parent.phone||'-')}</td><td>${Utils.money(s.monthlyFee)}</td><td>${Utils.money(totals.paid)}</td><td>${Utils.money(totals.due)}</td><td><span class="${statusClass(s.status)}">${Utils.escapeHtml(s.status)}</span></td>
        <td><button class="btn btn-secondary btn-small" data-view="${s.id}">View</button><button class="btn btn-secondary btn-small" data-edit="${s.id}">Edit</button><button class="btn btn-danger btn-small" data-delete="${s.id}">Delete</button></td></tr>`;
      }).join('');
      document.getElementById('studentRows').innerHTML=rows||'<tr><td colspan="9">No students found</td></tr>';
    };
    document.getElementById('studentSearch').oninput=draw;
    document.getElementById('studentFilter').onchange=draw;
    document.getElementById('addStudentBtn').onclick=()=>openAdd();
    container.onclick=event=>{
      const view=event.target.dataset.view,edit=event.target.dataset.edit,del=event.target.dataset.delete;
      if(view)openDetails(view).catch(error=>Utils.showToast(error.message,true)); if(edit)openEdit(edit); if(del)deleteStudent(del);
    };
    draw();
  }
  function openAdd(){openForm();}
  function openFormWithParent(parentId){
    openForm(null,parentId);
  }
  async function openEdit(id){const s=db.students.find(x=>x.id===id);if(s)openForm(s);}
  function openForm(student=null,prefilledParentId=null){
    const isEdit=!!student;
    const parentOptions=db.parents.map(p=>`<option value="${p.id}" ${student&&student.parentId===p.id||prefilledParentId===p.id?'selected':''}>${Utils.escapeHtml(p.name)} (${Utils.escapeHtml(p.phone)})</option>`).join('');
    Utils.openModal(isEdit?'Edit Student':'Add Student',`<form id="studentForm" class="form-grid">
      <label>Student Name<input name="name" value="${isEdit?Utils.escapeHtml(student.name):''}" required></label>
      <label>Student ID<input name="id" value="${isEdit?student.id:Utils.id('S',db.students)}" ${isEdit?'readonly':''}></label>
      <label>Existing Parent<select name="parentId"><option value="">Select or create below</option>${parentOptions}</select></label>
      ${isEdit?'':`<label>New Parent Name<input name="newParentName" placeholder="Create new parent"></label><label>New Parent Mobile<input name="newParentMobile" inputmode="numeric" maxlength="10"></label>`}
      <label>Monthly Tuition Fee (₹)<input name="monthlyFee" type="number" min="0" value="${isEdit?student.monthlyFee:300}" required></label>
      <label>Admission Date<input name="admissionDate" type="date" value="${isEdit?student.admissionDate:Utils.today()}" required></label>
      <label>Student Status<select name="status"><option ${!isEdit||student.status==='active'?'selected':''}>active</option><option ${isEdit&&student.status==='inactive'?'selected':''}>inactive</option></select></label>
      <div class="full"><button class="btn btn-primary" type="submit">${isEdit?'Save Changes':'Add Student'}</button></div>
    </form>`);
    document.getElementById('studentForm').onsubmit=async event=>{
      event.preventEvent?.();
      event.preventDefault();
      const form=new FormData(event.target);
      const record={id:form.get('id'),name:form.get('name').trim(),parentId:form.get('parentId'),
        monthlyFee:Number(form.get('monthlyFee')),admissionDate:form.get('admissionDate'),status:form.get('status')};
      if(!record.parentId&&!isEdit){
        const newParentName=form.get('newParentName')?.trim();
        const newParentPhone=form.get('newParentMobile')?.trim();
        if(!newParentName||!/^[0-9]{10}$/.test(newParentPhone||'')){Utils.showToast('Select a parent or enter a new parent name and 10-digit mobile',true);return;}
        if(db.parents.some(p=>p.phone===newParentPhone)){Utils.showToast('This mobile number is already registered',true);return;}
        const parent={id:Utils.id('P',db.parents),name:newParentName,phone:newParentPhone,address:''};
        db.parents.push(parent);record.parentId=parent.id;
      }
      if(!record.parentId){Utils.showToast('Select or create a parent',true);return;}
      if(isEdit)Object.assign(db.students.find(s=>s.id===student.id),record);
      else db.students.push(record);
      try{
        await GitHubDB.save();await FeeManager.generateMonthlyFees();Utils.closeModal();Utils.showToast(isEdit?'Student updated':'Student added');renderTable();
      }catch(error){Utils.showToast(error.message,true);}
    };
  }
  async function deleteStudent(id){
    if(!confirm('Delete this student and keep historical fee records?'))return;
    db.students=db.students.filter(s=>s.id!==id);
    try{await GitHubDB.save();Utils.showToast('Student deleted');renderTable();}
    catch(error){Utils.showToast(error.message,true);}
  }
  async function openDetails(id){
    if(!db)await init();
    const student=db.students.find(s=>s.id===id);if(!student)return;
    const parent=db.parents.find(p=>p.id===student.parentId)||{};
    const siblings=db.students.filter(s=>s.parentId===student.parentId);
    const totals=FeeManager.studentTotals(id);
    const fees=FeeManager.studentFees(id);
    const payments=(db.payments||[]).filter(p=>p.studentId===id);
    const feeRows=fees.map(f=>{
      const d=FeeManager.feeDetail(f);
      return `<tr><td>${Utils.escapeHtml(f.month||'-')}</td><td>${f.category}</td><td>${Utils.money(d.gross)}</td><td>${Utils.money(d.discount)}</td><td>${Utils.money(d.paid)}</td><td>${Utils.money(d.remaining)}</td><td><span class="${statusClass(FeeManager.statusForFee(f))}">${FeeManager.statusForFee(f)}</span></td><td><button class="btn btn-secondary btn-small" data-edit-fee="${f.id}">Edit</button><button class="btn btn-danger btn-small" data-cancel-fee="${f.id}">Cancel</button></td></tr>`;
    }).join('');
    Utils.openModal(`Student: ${student.name}`,`<div class="details-grid"><div><div class="detail-label">Student ID</div><div class="detail-value">${student.id}</div></div><div><div class="detail-label">Admission Date</div><div class="detail-value">${Utils.dateLabel(student.admissionDate)}</div></div><div><div class="detail-label">Parent</div><div class="detail-value">${Utils.escapeHtml(parent.name||'-')}</div></div><div><div class="detail-label">Parent Mobile</div><div class="detail-value">${Utils.escapeHtml(parent.phone||'-')}</div></div></div>
    <div class="cards" style="grid-template-columns:repeat(4,1fr);margin-top:18px"><div class="card"><div class="detail-label">Tuition Due</div><div class="detail-value">${Utils.money(totals.tuition)}</div></div><div class="card"><div class="detail-label">Late Fee Due</div><div class="detail-value">${Utils.money(totals.late)}</div></div><div class="card"><div class="detail-label">Exam Fee Due</div><div class="detail-value">${Utils.money(totals.exam)}</div></div><div class="card"><div class="detail-label">Total Pending</div><div class="detail-value">${Utils.money(totals.due)}</div></div></div>
    <div class="panel-header"><h2>Siblings</h2></div><p>${siblings.map(s=>Utils.escapeHtml(s.name)).join(', ')||'No siblings'}</p>
    <div class="panel-header"><h2>Month-wise Fee History</h2></div><div class="table-wrap"><table><thead><tr><th>Month</th><th>Category</th><th>Gross</th><th>Discount</th><th>Paid</th><th>Remaining</th><th>Status</th><th>Action</th></tr></thead><tbody>${feeRows||'<tr><td colspan="8">No fee records</td></tr>'}</tbody></table></div>
    <div class="panel-header" style="margin-top:18px"><h2>Payment History</h2></div><div class="table-wrap"><table><thead><tr><th>Payment ID</th><th>Date & Time</th><th>Mode</th><th>Amount Paid</th><th>Transaction Reference</th></tr></thead><tbody>${payments.map(p=>`<tr><td>${Utils.escapeHtml(p.id)}</td><td>${Utils.dateTimeLabel(p.date,p.time)||Utils.dateLabel(p.date)}</td><td>${Utils.escapeHtml(p.mode||'-')}</td><td>${Utils.money(p.amount)}</td><td>${Utils.escapeHtml(p.reference||'—')}</td></tr>`).join('')||'<tr><td colspan="5">No payments</td></tr>'}</tbody></table></div>`);
    const modal=document.getElementById('modalRoot');
    modal.onclick=async event=>{
      if(event.target.dataset.editFee)openEditFee(event.target.dataset.editFee);
      if(event.target.dataset.cancelFee){
        if(confirm('Cancel this fee record? It will remain in history but exclude pending balances.')){
          try{await FeeManager.cancelFee(event.target.dataset.cancelFee);db=await GitHubDB.get();Utils.closeModal();Utils.showToast('Fee cancelled');await openDetails(id);}
          catch(error){Utils.showToast(error.message,true);}
        }
      }
    };
  }
  function openEditFee(feeId){
    const fee=db.fees.find(f=>f.id===feeId);if(!fee)return;
    Utils.openModal('Edit Fee',`<form id="editFeeForm" class="form-grid">
      <label>Amount (₹)<input name="amount" type="number" min="1" value="${fee.amount}" required></label>
      <label>Due Date<input name="dueDate" type="date" value="${fee.dueDate||Utils.today()}"></label>
      ${fee.category!=='exam'?`<label>Month<input name="month" value="${fee.month||''}" readonly></label>`:`<label>Exam Name<input name="examName" value="${Utils.escapeHtml(fee.examName||'')}"></label>`}
      <div class="full"><button class="btn btn-primary">Save Fee Changes</button></div></form>`);
    document.getElementById('editFeeForm').onsubmit=async event=>{
      event.preventDefault();const changes=Object.fromEntries(new FormData(event.target).entries());
      try{await FeeManager.editFee(feeId,changes);db=await GitHubDB.get();Utils.closeModal();Utils.showToast('Fee updated');await openDetails(fee.studentId);}catch(error){Utils.showToast(error.message,true);}
    };
  }
  return { init,renderTable,openDetails,openFormWithParent };
})();
