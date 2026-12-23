(() => {
  const launch = action => Promise.resolve().then(action).catch(error=>Utils.showToast(error.message,true));
  const start = () => {
    if (document.getElementById('parentLoginForm')) Auth.initIndex();
    if (document.getElementById('appContent')) launch(()=>AdminApp.start());
    if (document.getElementById('parentContent')) launch(()=>ParentManager.renderPortal());
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once:true });
  else start();
})();
