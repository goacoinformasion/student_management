window.ParentManager = (() => {
  let db;
  async function init(){db=await GitHubDB.get();await FeeManager.init();await PaymentManager.init();return db;}
  async function renderTable(containerId='appContent'){
    await init();
    const container=document.getElementById(containerId);
    container.innerHTML=`<section class="panel"><div class="panel-header"><h2>Parent Management</h2><button class="btn btn-primary" id="addParentBtn">Add Parent</button></div>
      <div class="toolbar"><div class="search-box"><input id="parentSearch" placeholder="Search parent name, ID or mobile"></div></div>
      <div class="table-wrap"><table><thead><tr><th>Parent ID</th><th>Parent Name</th><th>Mobile Number</th><th>Total Children</th><th>Total Fee</th><th>Total Paid</th><th>Total Due</th><th>Action</th></tr></thead><tbody id="parentRows"></tbody></table></div></section>`;
    const draw=()=>{
      const term=document.getElementById('parentSearch').value.toLowerCase();
      document.getElementById('parentRows').innerHTML=db.parents.filter(p=>`${p.id} ${p.name} ${p.phone}`.toLowerCase().includes(term)).map(p=>{
        const children=db.students.filter(s=>s.parentId===p.id), t=FeeManager.parentTotals(p.id);
        return `<tr><td>${p.id}</td><td><strong>${Utils.escapeHtml(p.name)}</strong></td><td>${Utils.escapeHtml(p.phone)}</td><td>${children.length}</td><td>${Utils.money(t.gross-t.discount)}</td><td>${Utils.money(t.paid)}</td><td>${Utils.money(t.due)}</td><td><button class="btn btn-secondary btn-small" data-view-parent="${p.id}">View Details</button></td></tr>`;
      }).join('')||'<tr><td colspan="8">No parents found</td></tr>';
    };
    document.getElementById('parentSearch').oninput=draw;
    document.getElementById('addParentBtn').onclick=openAdd;
    container.onclick=e=>{if(e.target.dataset.viewParent)openDetails(e.target.dataset.viewParent);};
    draw();
  }
  function openAdd(){
    Utils.openModal('Add Parent',`<form id="parentForm" class="form-grid">
      <label>Parent Name<input name="name" required></label><label>Parent ID<input name="id" value="${Utils.id('P',db.parents)}" readonly></label>
      <label>Mobile Number<input name="phone" inputmode="numeric" maxlength="10" pattern="[0-9]{10}" required></label><label>Address (optional)<input name="address"></label>
      <div class="full"><button class="btn btn-primary">Save Parent</button></div></form>`);
    document.getElementById('parentForm').onsubmit=async e=>{
      e.preventDefault();const f=new FormData(e.target);
      if(db.parents.some(p=>p.phone===f.get('phone'))){Utils.showToast('This mobile number is already registered',true);return;}
      db.parents.push({id:f.get('id'),name:f.get('name').trim(),phone:f.get('phone').trim(),address:f.get('address').trim()});
      try{await GitHubDB.save();Utils.closeModal();Utils.showToast('Parent added');renderTable();}
      catch(error){Utils.showToast(error.message,true);}
    };
  }
  function openDetails(id){
    const p=db.parents.find(x=>x.id===id);if(!p)return;
    const children=db.students.filter(s=>s.parentId===id),t=FeeManager.parentTotals(id);
    const payments=PaymentManager.familyPaymentHistory(id);
    const childRows=children.map(s=>{
      const st=FeeManager.studentTotals(s.id);
      return `<tr><td>${Utils.escapeHtml(s.name)}</td><td>${s.id}</td><td>${Utils.money(st.tuition)}</td><td>${Utils.money(st.late)}</td><td>${Utils.money(st.exam)}</td><td>${Utils.money(st.due)}</td><td><button class="btn btn-secondary btn-small" data-child="${s.id}">View Details</button></td></tr>`;
    }).join('');
    const paymentRows=payments.map(payment=>{
      const date=Utils.dateTimeLabel(payment.date,payment.time)||(Utils.dateLabel(payment.date)||'-');
      return `<tr><td>${Utils.escapeHtml(date)}</td><td>${Utils.escapeHtml(payment.studentNames)}</td><td>${Utils.escapeHtml(payment.paymentId)}</td><td>${Utils.escapeHtml(payment.mode||'-')}</td><td>${Utils.money(payment.amount)}</td><td>${Utils.escapeHtml(payment.reference||'—')}</td></tr>`;
    }).join('');
    Utils.openModal(`Parent: ${p.name}`,`<div class="details-grid"><div><div class="detail-label">Parent ID</div><div class="detail-value">${p.id}</div></div><div><div class="detail-label">Mobile</div><div class="detail-value">${Utils.escapeHtml(p.phone)}</div></div><div><div class="detail-label">Address</div><div class="detail-value">${Utils.escapeHtml(p.address||'-')}</div></div></div>
      <div class="cards" style="grid-template-columns:repeat(6,1fr);margin-top:18px"><div class="card"><div class="detail-label">Tuition</div><div class="detail-value">${Utils.money(t.tuition)}</div></div><div class="card"><div class="detail-label">Late</div><div class="detail-value">${Utils.money(t.late)}</div></div><div class="card"><div class="detail-label">Exam</div><div class="detail-value">${Utils.money(t.exam)}</div></div><div class="card"><div class="detail-label">Discount</div><div class="detail-value">${Utils.money(t.discount)}</div></div><div class="card"><div class="detail-label">Paid</div><div class="detail-value">${Utils.money(t.paid)}</div></div><div class="card"><div class="detail-label">Pending</div><div class="detail-value">${Utils.money(t.due)}</div></div></div>
      <div class="panel-header"><h2>Children</h2></div><div class="table-wrap"><table><thead><tr><th>Name</th><th>ID</th><th>Tuition</th><th>Late</th><th>Exam</th><th>Pending</th><th>Action</th></tr></thead><tbody>${childRows||'<tr><td colspan="7">No children</td></tr>'}</tbody></table></div>
      <div class="panel-header" style="margin-top:20px"><h2>Payment History</h2></div><div class="table-wrap"><table><thead><tr><th>Date & Time</th><th>Student(s)</th><th>Payment ID</th><th>Mode</th><th>Amount Paid</th><th>Transaction Reference</th></tr></thead><tbody>${paymentRows||'<tr><td colspan="6">No payment history</td></tr>'}</tbody></table></div>
      <button class="btn btn-primary" style="margin-top:14px" id="addChildToParent">Add Child</button>`);
    document.queryId=undefined;
    document.getElementById('addChildToParent').onclick=()=>addChildToParent(id);
    const modal=document.getElementById('modalRoot');
    modal.onclick=e=>{if(e.target.dataset.child)StudentManager.openDetails(e.target.dataset.child).catch(error=>Utils.showToast(error.message,true));};
  }
  function addChildToParent(parentId){
    Utils.closeModal();
    StudentManager.openFormWithParent(parentId);
  }
  async function renderPortal(containerId='parentContent'){
    await init();
    Auth.requireParent();
    const parentId=sessionStorage.getItem('sfm-parent');
    const parent=db.parents.find(p=>p.id===parentId);
    if(!parent){location.href='index.html';return;}
    const children=db.students.filter(s=>s.parentId===parentId),t=FeeManager.parentTotals(parentId);
    const paymentRows=PaymentManager.familyPaymentHistory(parentId).map(payment=>`<tr><td>${Utils.escapeHtml(Utils.dateTimeLabel(payment.date,payment.time)||Utils.dateLabel(payment.date)||'-')}</td><td>${Utils.escapeHtml(payment.studentNames)}</td><td>${Utils.escapeHtml(payment.paymentId)}</td><td>${Utils.escapeHtml(payment.mode||'-')}</td><td>${Utils.money(payment.amount)}</td><td>${Utils.escapeHtml(payment.reference||'—')}</td></tr>`).join('');
    const container=document.getElementById(containerId);
    container.innerHTML=`<div class="topbar"><div><p class="eyebrow">Family Account</p><h1>${Utils.escapeHtml(parent.name)}</h1><p class="muted">${Utils.escapeHtml(parent.phone)} · ${Utils.currentDateLabel()}</p></div></div>
      <div class="info-grid"><div class="card"><div class="detail-label">Parent ID</div><div class="detail-value">${parent.id}</div></div><div class="card"><div class="detail-label">Registered Mobile</div><div class="detail-value">${Utils.escapeHtml(parent.phone)}</div></div><div class="card"><div class="detail-label">Children</div><div class="detail-value">${children.length}</div></div></div>
      <div class="cards"><div class="card summary-card"><div class="label">Total Fee</div><div class="value">${Utils.money(t.gross-t.discount)}</div></div><div class="card summary-card accent"><div class="label">Total Paid</div><div class="value">${Utils.money(t.paid)}</div></div><div class="card summary-card"><div class="label">Total Due</div><div class="value">${Utils.money(t.due)}</div></div><div class="card summary-card"><div class="label">Total Discount</div><div class="value">${Utils.money(t.discount)}</div></div></div>
      <section class="panel"><div class="panel-header"><h2>My Children</h2></div><div class="table-wrap"><table><thead><tr><th>Student Name</th><th>Student ID</th><th>Tuition Fee</th><th>Late Fee</th><th>Exam Fee</th><th>Total Due</th><th>Action</th></tr></thead><tbody>${children.map(s=>{
        const st=FeeManager.studentTotals(s.id);return `<tr><td><strong>${Utils.escapeHtml(s.name)}</strong></td><td>${s.id}</td><td>${Utils.money(st.tuition)}</td><td>${Utils.money(st.late)}</td><td>${Utils.money(st.exam)}</td><td>${Utils.money(st.due)}</td><td><button class="btn btn-secondary btn-small" data-parent-child="${s.id}">View Details</button></td></tr>`;
      }).join('')||'<tr><td colspan="7">No linked students</td></tr>'}</tbody></table></div></section>
      <section class="panel"><div class="panel-header"><h2>Payment History</h2></div><div class="table-wrap"><table><thead><tr><th>Date & Time</th><th>Student(s)</th><th>Payment ID</th><th>Mode</th><th>Amount Paid</th><th>Transaction Reference</th></tr></thead><tbody>${paymentRows||'<tr><td colspan="6">No payment history</td></tr>'}</tbody></table></div></section>`;
    document.getElementById('parentLogout').onclick=()=>{sessionStorage.removeItem('sfm-parent');location.href='index.html';};
    container.onclick=e=>{if(e.target.dataset.parentChild)renderChildHistory(e.target.dataset.parentChild,parentId);};
  }
  function renderChildHistory(studentId,parentId){
    const s=db.students.find(x=>x.id===studentId&&x.parentId===parentId);if(!s)return;
    const totals=FeeManager.studentTotals(studentId);
    const feeRows=FeeManager.studentFees(studentId).map(f=>{
      const d=FeeManager.feeDetail(f),payments=(db.payments||[]).filter(p=>p.feeId===f.id);
      return `<tr><td>${f.month?Utils.monthLabel(f.month):Utils.escapeHtml(f.category)}</td><td>${f.category==='tuition'?Utils.money(d.gross):'-'}</td><td>${f.category==='late'?Utils.money(d.gross):'-'}</td><td>${f.category==='exam'?Utils.money(d.gross):'-'}</td><td>${Utils.money(d.discount)}</td><td>${Utils.money(d.net)}</td><td>${Utils.money(d.paid)}</td><td>${Utils.money(d.remaining)}</td><td>${FeeManager.statusForFee(f)}</td><td>${payments.map(p=>`${Utils.dateTimeLabel(p.date,p.time)||Utils.dateLabel(p.date)} (${Utils.escapeHtml(p.mode||'-')}) · Ref: ${Utils.escapeHtml(p.reference||'—')}`).join('<br>')||'-'}</td></tr>`;
    }).join('');
    Utils.openModal(`${s.name} - Fee History`,`<div class="cards" style="grid-template-columns:repeat(3,1fr)"><div class="card"><div class="detail-label">Total Paid</div><div class="detail-value">${Utils.money(totals.paid)}</div></div><div class="card"><div class="detail-label">Total Due</div><div class="detail-value">${Utils.money(totals.due)}</div></div><div class="card"><div class="detail-label">Discount</div><div class="detail-value">${Utils.money(totals.discount)}</div></div></div>
      <div class="table-wrap"><table><thead><tr><th>Month / Fee</th><th>Tuition Fee</th><th>Late Fee</th><th>Exam Fee</th><th>Discount</th><th>Total Fee</th><th>Paid Amount</th><th>Remaining</th><th>Status</th><th>Payment Date/Time, Mode & Reference</th></tr></thead><tbody>${feeRows||'<tr><td colspan="10">No fee history</td></tr>'}</tbody></table></div>`);
  }
  return { init,renderTable,renderPortal,openDetails };
})();
