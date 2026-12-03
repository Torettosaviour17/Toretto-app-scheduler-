(()=>{const root=document.querySelector('[data-connection-settings]');if(!root)return;
const el=name=>root.querySelector('[data-ui="'+name+'"]');let state,loading=false;
async function api(body){const response=await fetch('/api/chatgpt',{...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});const data=await response.json();if(!response.ok)throw Error(data.error||'Connection unavailable');return data;}
function showError(error){el('error').textContent=error.message;el('error').hidden=false;}
function render(data){
 state=data;
 const labels={connected:'Connected',authorized:'Authorized',not_authorized:'Not connected',plan_required:'Pro required',sign_in_required:'Sign in required'};
 el('status').textContent=labels[data.status]||'Not verified';el('status').dataset.state=data.status;
 el('verified').textContent=data.lastVerifiedAt?'Last verified '+new Intl.DateTimeFormat('en-NG',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Lagos'}).format(new Date(data.lastVerifiedAt))+' WAT':'';
 el('authorize').disabled=false;el('authorize').textContent=!data.entitled?'View Pro plans':data.enabled?'Manage access':'Connect ChatGPT';
 el('permissions').hidden=!data.entitled;el('open').hidden=!data.entitled||!data.enabled||!data.scopes.length;
 el('disconnect').hidden=!data.enabled||!data.entitled;el('publishing-note').hidden=data.ownerAccess;
 const list=el('scope-list');list.replaceChildren();
 for(const [scope,title] of Object.entries(data.scopeLabels||{})){
  const label=document.createElement('label');label.className='connect-scope';
  const input=document.createElement('input');input.type='checkbox';input.name='scope';input.value=scope;input.checked=data.scopes.includes(scope);
  const text=document.createElement('span');text.textContent=title;
  if(!data.ownerAccess&&['schedule','delete'].includes(scope)){const note=document.createElement('small');note.textContent='Page publishing opens later';text.append(note);}
  label.append(input,text);list.append(label);
 }
 el('platform-panel').hidden=!data.ownerAccess;
 const platforms=el('platform-list');platforms.replaceChildren();
 for(const p of data.platformConnections||[]){
  const row=document.createElement('a');row.className='connect-platform-row';row.href=p.settingsUrl;row.target='_top';
  const img=document.createElement('img');img.src='/brand/'+p.id+'.svg';img.alt='';
  const info=document.createElement('span');info.className='connect-platform-copy';
  const name=document.createElement('strong');name.className='connect-platform-name';name.textContent=p.name;
  const account=document.createElement('small');account.className='connect-platform-account';account.textContent=p.account||p.detail;
  info.append(name,account);const status=document.createElement('span');status.className='connect-status';status.dataset.state=p.status==='connected'?'connected':'pending';status.textContent=p.status==='connected'?'Active':p.status==='setup'?'Setup':'Reconnect';
  row.append(img,info,status);platforms.append(row);
 }
}
async function load(){if(loading||root.closest('[hidden]'))return;loading=true;el('refresh').disabled=true;el('error').hidden=true;if(!state)el('status').textContent='Checking…';try{render(await api());}catch(error){el('status').textContent='Check unavailable';el('status').dataset.state='unavailable';showError(error);}finally{loading=false;el('refresh').disabled=false;}}
el('refresh').onclick=load;
el('authorize').onclick=()=>{if(!state?.entitled){el('upgrade').showModal();return;}el('permissions').open=true;el('permissions').scrollIntoView({block:'nearest',behavior:'smooth'});};
el('close-upgrade').onclick=()=>el('upgrade').close();
el('form').onsubmit=async event=>{event.preventDefault();el('save').disabled=true;el('error').hidden=true;try{render(await api({action:'authorize',scopes:[...root.querySelectorAll('input[name=scope]:checked')].map(input=>input.value)}));el('permissions').open=false;}catch(error){showError(error);}finally{el('save').disabled=false;}};
el('disconnect').onclick=async()=>{if(!await window.afterDarkDialog.confirm('Revoke ChatGPT access to After Dark?'))return;el('disconnect').disabled=true;try{render(await api({action:'disconnect'}));el('permissions').open=false;}catch(error){showError(error);}finally{el('disconnect').disabled=false;}};
load();window.addEventListener('hashchange',load);document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});})();
