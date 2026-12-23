window.Auth = (() => {
  const requireAdmin = () => {
    if (!sessionStorage.getItem('sfm-admin') && !location.pathname.endsWith('index.html') && location.pathname.split('/').pop() === 'admin.html') {
      location.href='index.html';
    }
  };
  const requireParent = () => {
    if (!sessionStorage.getItem('sfm-parent') && location.pathname.split('/').pop() === 'parent.html') location.href='index.html';
  };
  const initIndex = () => {
    document.getElementById('showParentLogin')?.addEventListener('click', () => {
      document.getElementById('adminLoginView').classList.add('hidden');
      document.getElementById('parentLoginView').classList.remove('hidden');
    });
    document.getElementById('showAdminLogin')?.addEventListener('click', () => {
      document.getElementById('parentLoginView').classList.add('hidden');
      document.getElementById('adminLoginView').classList.remove('hidden');
    });
    document.getElementById('adminLoginForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      try{
        await GitHubDB.load();
        const db=await GitHubDB.get();
        const username=document.getElementById('adminUsername').value.trim();
        const password=document.getElementById('adminPassword').value;
        const admin=db.settings.admin || {username:'admin',password:'admin123'};
        if (username===admin.username && password===admin.password) {
          sessionStorage.setItem('sfm-admin','true');
          location.href='admin.html';
        } else Utils.showToast('Invalid admin credentials',true);
      }catch(error){Utils.showToast(error.message,true);}
    });
    document.getElementById('parentLoginForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      try{
        await GitHubDB.load();
        const parents=await GitHubDB.fetchParents();
        const phone=document.getElementById('parentMobile').value.trim();
        const parentId=document.getElementById('parentId').value.trim().toUpperCase();
        const parent=parents.find(item=>String(item.phone)===phone&&String(item.id).toUpperCase()===parentId);
        if (parent) {
          sessionStorage.setItem('sfm-parent',parent.id);
          location.href='parent.html';
        } else Utils.showToast('Mobile number and Parent ID do not match',true);
      }catch(error){Utils.showToast(error.message,true);}
    });
  };
  return { requireAdmin,requireParent,initIndex };
})();
