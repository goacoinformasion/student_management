window.GitHubDB = (() => {
  const files = ['students','parents','fees','payments','discounts','settings'];
  const storageKey = 'sfm-demo-data';
  const syncKey = 'sfm-last-github-sync';
  let data = null;
  let lastSyncAt = localStorage.getItem(syncKey);

  const normalise = source => {
    const value=source?.data||source;
    if(!value||!Array.isArray(value.students)||!Array.isArray(value.parents)||!Array.isArray(value.fees)
      ||!Array.isArray(value.payments)||!Array.isArray(value.discounts)||!value.settings||typeof value.settings!=='object'){
      throw new Error('The data source returned an invalid student-fee database');
    }
    return value;
  };
  const repositoryQuery = config => new URLSearchParams({
    owner:config.owner||'',repo:config.repo||'',branch:config.branch||'main',path:config.basePath||'data'
  });
  async function remoteRequest(action, payload) {
    const config=data?.settings?.github||{};
    if(!config.proxyUrl)throw new Error('GitHub sync needs a secure serverless API URL in data/settings.json');
    if(!config.owner||!config.repo)throw new Error('GitHub sync needs repository owner and repository name in data/settings.json');
    const query=repositoryQuery(config);
    if(action==='read')query.set('meta',payload?.meta?'1':'0');
    const url=`${config.proxyUrl}${config.proxyUrl.includes('?')?'&':'?'}${query.toString()}`;
    let response;
    try{
      response=await fetch(url,{
        method:action==='write'?'POST':'GET',
        headers:{'Accept':'application/json',...(action==='write'?{'Content-Type':'application/json'}:{})},
        credentials:'include',
        ...(action==='write'?{body:JSON.stringify({owner:config.owner,repo:config.repo,branch:config.branch||'main',basePath:config.basePath||'data',data:payload})}:{cache:'no-store'})
      });
    }catch(error){throw new Error(`GitHub sync request failed: ${error.message}`);}
    const text=await response.text();
    if(response.status===409)throw new Error('GitHub data changed elsewhere. Reload the latest data before saving again.');
    if(!response.ok)throw new Error(`GitHub sync failed (${response.status}): ${text||response.statusText}`);
    if(!text)return {};
    try{return JSON.parse(text);}catch{throw new Error('GitHub sync endpoint returned invalid JSON');}
  }
  async function load() {
    let saved=null;
    const savedText=localStorage.getItem(storageKey);
    if(savedText){
      try{saved=normalise(JSON.parse(savedText));}
      catch(error){throw new Error(`Saved browser data is invalid: ${error.message}`);}
    }
    let staticSettings;
    try{
      const response=await fetch('data/settings.json',{cache:'no-store'});
      if(!response.ok)throw new Error(`Unable to load settings.json (${response.status})`);
      staticSettings=(await response.json()).settings||{};
    }catch(error){
      if(!saved)throw error;
      staticSettings=saved.settings||{};
    }
    const savedSettings=saved?.settings||{};
    const github={...(savedSettings.github||{}),...(staticSettings.github||{})};
    const settings={...savedSettings,...staticSettings,github};
    data=saved?{...saved,settings}:null;

    if(github.demoMode===false){
      if(!data)data={students:[],parents:[],fees:[],payments:[],discounts:[],settings};
      const remote=normalise(await remoteRequest('read'));
      data={...remote,settings:{...settings,...remote.settings,github:{...(remote.settings.github||{}),...github}}};
      localStorage.setItem(storageKey,JSON.stringify(data));
      return data;
    }
    if(data)return data;

    const loaded={};
    await Promise.all(files.filter(name=>name!=='settings').map(async name=>{
      const response=await fetch(`data/${name}.json`);
      if(!response.ok)throw new Error(`Unable to load ${name}.json`);
      loaded[name]=await response.json();
    }));
    data={
      students:loaded.students.students||[],parents:loaded.parents.parents||[],fees:loaded.fees.fees||[],
      payments:loaded.payments.payments||[],discounts:loaded.discounts.discounts||[],settings
    };
    localStorage.setItem(storageKey,JSON.stringify(data));
    return data;
  }
  const save = async () => {
    if(!data)await load();
    const config=data.settings.github||{};
    if(config.demoMode===false){
      await remoteRequest('write',data);
      lastSyncAt=new Date().toISOString();
      localStorage.setItem(syncKey,lastSyncAt);
    }
    localStorage.setItem(storageKey,JSON.stringify(data));
    window.dispatchEvent(new Event('sfm:sync'));
    return data;
  };
  const get = async () => {if(!data)await load();return data;};
  const set = async (key,value) => {if(!data)await load();data[key]=value;return save();};
  const backupData = () => {
    const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);
    link.download=`student-fee-backup-${Utils.today()}.json`;
    link.click();URL.revokeObjectURL(link.href);
  };
  const restoreData = async obj => {
    const value=normalise(obj);
    data=value;
    await save();
  };
  const fetchStudents=async()=> (await get()).students;
  const fetchParents=async()=> (await get()).parents;
  const fetchFees=async()=> (await get()).fees;
  const fetchPayments=async()=> (await get()).payments;
  const fetchDiscounts=async()=> (await get()).discounts;
  const checkSync=async()=>{
    if(!data)await load();
    const config=data.settings.github||{};
    if(config.demoMode!==false)return {mode:'demo',ok:true};
    const result=await remoteRequest('read',{meta:true});
    lastSyncAt=new Date().toISOString();
    localStorage.setItem(syncKey,lastSyncAt);
    return {mode:'github',ok:true,sha:result.sha||''};
  };
  const syncStatus=async()=>{
    if(!data)await load();
    const config=data.settings.github||{};
    return {mode:config.demoMode===false?'github':'demo',owner:config.owner||'',repo:config.repo||'',lastSyncAt};
  };
  const getGitHubFileSHA=async()=> (await checkSync()).sha||null;
  const resetDemo=async()=>{localStorage.removeItem(storageKey);data=null;return load();};
  return {load,get,set,save,backupData,restoreData,fetchStudents,fetchParents,fetchFees,fetchPayments,fetchDiscounts,
    updateGitHubFile:save,getGitHubFileSHA,checkSync,syncStatus,resetDemo};
})();
