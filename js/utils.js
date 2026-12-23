window.Utils = (() => {
  const money = value => new Intl.NumberFormat('en-IN', { style:'currency', currency:'INR', maximumFractionDigits:0 }).format(Number(value) || 0);
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":"&#39;"}[char]));
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Kolkata', year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date()).replace(/\//g,'-');
  const monthKey = date => String(date || today()).slice(0,7);
  const monthLabel = key => {
    if (!key) return '';
    const [year, month] = String(key).split('-').map(Number);
    return new Intl.DateTimeFormat('en-IN', { month:'long', year:'numeric', timeZone:'Asia/Kolkata' }).format(new Date(year, month - 1, 1));
  };
  const dateLabel = value => value ? new Intl.DateTimeFormat('en-IN', { day:'2-digit', month:'long', year:'numeric', timeZone:'Asia/Kolkata' }).format(new Date(`${value}T12:00:00`)) : '';
  const dateTimeLocalNow = () => {
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(part=>[part.type,part.value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  };
  const timeLabel = value => {
    if(!value)return '';
    const [hour,minute]=String(value).split(':').map(Number);
    if(!Number.isFinite(hour)||!Number.isFinite(minute))return '';
    return `${hour%12||12}:${String(minute).padStart(2,'0')} ${hour>=12?'PM':'AM'}`;
  };
  const dateTimeLabel = (date,time) => [dateLabel(date),timeLabel(time)].filter(Boolean).join(' · ');
  const currentDateLabel = () => new Intl.DateTimeFormat('en-IN', { day:'2-digit', month:'long', year:'numeric', timeZone:'Asia/Kolkata' }).format(new Date());
  const id = (prefix, existing) => {
    let max = 0;
    (existing || []).forEach(item => {
      const match = String(item.id || '').match(/\d+$/);
      if (match) max = Math.max(max, Number(match[0]));
    });
    return prefix + String(max + 1).padStart(3,'0');
  };
  const showToast = (message, error=false) => {
    const root = document.getElementById('toastRoot');
    if (!root) return;
    const toast = document.createElement('div');
    toast.className = `toast${error ? ' error' : ''}`;
    toast.textContent = message;
    root.appendChild(toast);
    setTimeout(() => toast.remove(), 3200);
  };
  const openModal = (title, body, size='') => {
    const root = document.getElementById('modalRoot');
    if (!root) return;
    root.innerHTML = `<div class="modal-backdrop"><section class="modal ${size}"><header class="modal-header"><h2>${escapeHtml(title)}</h2><button class="icon-button" data-close-modal>×</button></header>${body}</section></div>`;
    root.querySelector('[data-close-modal]').onclick = closeModal;
  };
  const closeModal = () => { const root=document.getElementById('modalRoot'); if(root) root.innerHTML=''; };
  return { money, escapeHtml, today, monthKey, monthLabel, dateLabel, dateTimeLocalNow, timeLabel, dateTimeLabel, currentDateLabel, id, showToast, openModal, closeModal };
})();
