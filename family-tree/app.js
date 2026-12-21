// Shared Shamloko Supabase project and authentication (same project as the main app).
const SUPABASE_URL='https://arfsggndgyezukwuvmad.supabase.co';
const SUPABASE_ANON_KEY='sb_publishable_Wso8pBQlyjISd5Qqv-FqyQ_J0fQSHor';
const authStorage={getItem:k=>{const store=localStorage.getItem('shamloko_remember')==='0'?sessionStorage:localStorage;return store.getItem(k)},setItem:(k,v)=>{const store=localStorage.getItem('shamloko_remember')==='0'?sessionStorage:localStorage;store.setItem(k,v)},removeItem:k=>{localStorage.removeItem(k);sessionStorage.removeItem(k)}};
const db=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{storage:authStorage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
let currentUser=null,networkId=null,readOnly=false,cloudReady=false,cloudStatus='Not connected',cloudSaveTimer=null,cloudChannel=null,cloudPollTimer=null,refreshInFlight=false,lastLocalChangeAt=0,applyingRemoteUpdate=false,saveInFlight=false,saveQueued=false,cloudWritePromise=Promise.resolve(true),inviteToken=new URLSearchParams(location.search).get('invite')||'',invitePersonId='';

const seed=[
{id:'me',name:'Meneka',role:'You',photo:'assets/meneka.jpg',birth:'',sex:'Female',order:1,group:'core',fatherId:'father',motherId:'mother',spouseId:'',childrenIds:[]},
{id:'older',name:'Older brother',role:'Older brother',photo:'assets/older-brother.jpg',birth:'',sex:'Male',order:2,group:'core',fatherId:'father',motherId:'mother',spouseId:'',childrenIds:[]},
{id:'sister',name:'Sister',role:'Sister',photo:'assets/sister.jpg',birth:'',sex:'Female',order:3,group:'core',fatherId:'father',motherId:'mother',spouseId:'',childrenIds:[]},
{id:'younger',name:'Younger brother',role:'Younger brother',photo:'assets/younger-brother.jpg',birth:'',sex:'Male',order:0,group:'core',fatherId:'father',motherId:'mother',spouseId:'',childrenIds:[]},
{id:'father',name:'Father',role:'Father',photo:'',birth:'',sex:'Male',group:'parents',fatherId:'',motherId:'',spouseId:'mother',childrenIds:['me','older','sister','younger']},
{id:'mother',name:'Mother',role:'Mother',photo:'',birth:'',sex:'Female',group:'parents',fatherId:'',motherId:'',spouseId:'father',childrenIds:['me','older','sister','younger']}
];
let people=loadPeople(),currentId=restoreCurrentId(),parentFocus='father',childFocus='',editorOpen=false;

function restoreCurrentId(){
  const savedId=localStorage.getItem('shamlokoFamilyCurrentId');
  if(savedId && people.some(p=>p.id===savedId)) return savedId;
  const ownProfile=people.find(p=>p.role==='You') || people.find(p=>String(p.id).startsWith('local-'));
  return ownProfile?.id || (people.some(p=>p.id==='me')?'me':(people[0]?.id||''));
}
function loadPeople(){
  let a;
  try{a=JSON.parse(localStorage.getItem('shamlokoFamilyCircular')||'null')}catch{}
  a=Array.isArray(a)&&a.length?a:seed.map(x=>({...x,childrenIds:[...x.childrenIds]}));
  for(const p of a){
    p.childrenIds=Array.isArray(p.childrenIds)?p.childrenIds:[];
    p.siblingIds=Array.isArray(p.siblingIds)?p.siblingIds:[];
    p.fatherId=p.fatherId||'';p.motherId=p.motherId||'';p.spouseId=p.spouseId||'';p.spouseIds=Array.isArray(p.spouseIds)&&p.spouseIds.length?p.spouseIds:(p.spouseId?[p.spouseId]:[]);
  }
  const byId=id=>a.find(x=>x.id===id);
  for(const p of a){
    for(const sid of [...p.siblingIds]){
      const sib=byId(sid);if(!sib||sib.id===p.id)continue;
      if(!sib.siblingIds.includes(p.id))sib.siblingIds.push(p.id);
      if(sib.fatherId===p.id||!sib.fatherId)sib.fatherId=p.fatherId||'';
      if(sib.motherId===p.id||!sib.motherId)sib.motherId=p.motherId||'';
      p.childrenIds=p.childrenIds.filter(id=>id!==sid);
    }
  }
  for(const parent of a){
    for(const cid of parent.childrenIds){
      const child=byId(cid);if(!child)continue;
      if(parent.sex==='Female'&&!child.motherId)child.motherId=parent.id;
      if(parent.sex==='Male'&&!child.fatherId)child.fatherId=parent.id;
      const spouseList=(parent.spouseIds||[parent.spouseId]).filter(Boolean).map(byId).filter(Boolean);
      for(const sp of spouseList){if(sp.sex==='Female'&&!child.motherId)child.motherId=sp.id;if(sp.sex==='Male'&&!child.fatherId)child.fatherId=sp.id;}
    }
  }
  return a;
}
const $=id=>document.getElementById(id),person=id=>people.find(p=>p.id===id),current=()=>person(currentId);
function persist(){
  if(!applyingRemoteUpdate)lastLocalChangeAt=Date.now();
  try{localStorage.setItem('shamlokoFamilyCircular',JSON.stringify(people));}catch(e){console.warn('Family cache is full; cloud remains the source of truth.',e)}
  if(currentId && people.some(p=>p.id===currentId)) localStorage.setItem('shamlokoFamilyCurrentId',currentId);
  if(cloudReady&&networkId&&!readOnly&&!applyingRemoteUpdate){
    clearTimeout(cloudSaveTimer);
    cloudSaveTimer=setTimeout(saveCloudNetwork,250);
  }
}
async function uploadEmbeddedFamilyPhotos(){
  if(!networkId)return;
  for(const p of people){
    if(!p.photo||!String(p.photo).startsWith('data:image/'))continue;
    const response=await fetch(p.photo);
    const blob=await response.blob();
    const path=`${networkId}/${encodeURIComponent(p.id)}-${Date.now()}.jpg`;
    const {error}=await db.storage.from('family-tree-photos').upload(path,blob,{contentType:'image/jpeg',upsert:true});
    if(error)throw new Error('Photo upload failed for '+(p.name||'family member')+': '+error.message);
    const {data}=db.storage.from('family-tree-photos').getPublicUrl(path);
    p.photo=data.publicUrl;
  }
}
async function saveCloudNetwork(){
  clearTimeout(cloudSaveTimer);cloudSaveTimer=null;
  if(!cloudReady||!networkId||readOnly||applyingRemoteUpdate)return false;
  if(saveInFlight){
    saveQueued=true;
    return cloudWritePromise.then(async ok=>{
      if(!ok)return false;
      if(saveQueued||cloudSaveTimer||JSON.stringify(people)!==lastCommittedSnapshot)return saveCloudNetwork();
      return true;
    });
  }
  saveInFlight=true;saveQueued=false;
  cloudWritePromise=(async()=>{
    let ok=true;
    try{
      // Drain every local change in order. A save is not reported as successful
      // until Supabase acknowledges the RPC; newer local edits are sent next.
      while(true){
        await uploadEmbeddedFamilyPhotos();
        const snapshot=JSON.stringify(people);
        const {error}=await db.rpc('ft_v2_save_network',{p_network_id:networkId,p_data:JSON.parse(snapshot)});
        if(error){ok=false;cloudStatus='Sync failed';console.error('Family Tree cloud save failed:',error);showToast('Could not save to family cloud: '+error.message);break;}
        lastCommittedSnapshot=snapshot;
        cloudStatus='Saved to family cloud';
        if(snapshot===JSON.stringify(people))break;
      }
    }catch(e){ok=false;cloudStatus='Sync failed';console.error('Family Tree cloud save exception:',e);showToast('Cloud save failed. Please retry.');}
    return ok;
  })();
  const ok=await cloudWritePromise;
  saveInFlight=false;
  if(ok){
    if(saveQueued||JSON.stringify(people)!==lastCommittedSnapshot){saveQueued=false;return saveCloudNetwork();}
    // Refresh after the write settles so a concurrent remote change is not hidden.
    setTimeout(()=>refreshCloudNetwork('after successful save'),150);
  }
  return ok;
}
let lastCommittedSnapshot='';
async function commitFamilyChange(){
  clearTimeout(cloudSaveTimer);cloudSaveTimer=null;
  if(!cloudReady||!networkId||readOnly){showToast('Family changes cannot be saved: cloud is not connected.');return false;}
  const ok=await saveCloudNetwork();
  if(!ok)showToast('Your change is not confirmed in the family cloud. Please retry.');
  return ok;
}
async function refreshCloudNetwork(reason='background refresh'){
  if(!cloudReady||!networkId||readOnly||refreshInFlight||saveInFlight||cloudSaveTimer)return;
  // Do not replace a just-edited local tree while its debounced save is pending.
  if(Date.now()-lastLocalChangeAt<300)return;
  const watchedId=networkId;refreshInFlight=true;
  try{
    const {data,error}=await db.from('ft_networks_v2').select('id,data').eq('id',watchedId).maybeSingle();
    if(error)throw error;
    if(networkId!==watchedId||!data||!Array.isArray(data.data))return;
    const incoming=data.data;
    if(JSON.stringify(incoming)===JSON.stringify(people))return;
    applyingRemoteUpdate=true;
    people=incoming;
    if(!people.some(x=>x.id===currentId))currentId=people[0]?.id||'';
    localStorage.setItem('shamlokoFamilyCircular',JSON.stringify(people));
    if(currentId)localStorage.setItem('shamlokoFamilyCurrentId',currentId);
    applyingRemoteUpdate=false;
    cloudStatus='Live — family tree updated';
    // Repaint the underlying family even if the editor is open; the editor remains visible.
    paint();
    showToast('Family tree updated');
  }catch(e){
    applyingRemoteUpdate=false;
    cloudStatus='Sync check failed';
    console.warn('Family Tree sync refresh failed ('+reason+'):',e?.message||e);
  }finally{refreshInFlight=false;}
}
function startRealtimeSync(){
  if(!networkId||readOnly)return;
  if(cloudChannel){db.removeChannel(cloudChannel);cloudChannel=null;}
  if(cloudPollTimer){clearInterval(cloudPollTimer);cloudPollTimer=null;}
  const watchedId=networkId;
  cloudChannel=db.channel('family-tree-'+watchedId)
    .on('postgres_changes',{event:'*',schema:'public',table:'ft_networks_v2',filter:'id=eq.'+watchedId},()=>{
      if(networkId===watchedId)refreshCloudNetwork('Realtime event');
    })
    .subscribe(status=>{
      if(status==='SUBSCRIBED'){
        cloudStatus='Live sync connected';
        // Close the gap between initial load and subscription becoming active.
        setTimeout(()=>{if(networkId===watchedId)refreshCloudNetwork('subscription connected')},500);
      }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){
        cloudStatus='Live sync reconnecting';
      }
    });
  // Realtime is the fast path; polling is the safety net if an event is missed or a
  // mobile browser temporarily suspends its socket.
  cloudPollTimer=setInterval(()=>{if(networkId===watchedId)refreshCloudNetwork('periodic fallback')},1000);
}
window.addEventListener('focus',()=>refreshCloudNetwork('window focus'));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshCloudNetwork('app resumed')});
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function initials(n){return (n||'Family').trim().split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase()}
function parentOf(p){return (p?.fatherId?person(p.fatherId):null)||(p?.motherId?person(p.motherId):null)}
function motherOf(p){return p?.motherId?person(p.motherId):null}
function spousesOf(p){return (p?.spouseIds?.length?p.spouseIds:(p?.spouseId?[p.spouseId]:[])).map(person).filter(Boolean)}
function spouseOf(p){const list=spousesOf(p);return list.find(x=>x.id===activeSpouseId)||list[0]||null}
let activeSpouseId='';const spouseSelections={};
function childrenOf(p){if(!p)return[];const ids=new Set([...(p.childrenIds||[]),...people.filter(x=>x.fatherId===p.id||x.motherId===p.id).map(x=>x.id)]);return [...ids].map(person).filter(Boolean)}
function nextGenerationOf(p){const list=[...childrenOf(p),...siblingsOf(p).flatMap(childrenOf)];return list.filter((x,i,a)=>a.findIndex(y=>y.id===x.id)===i)}
function parentsOf(p){return [p?.fatherId,p?.motherId].filter(Boolean).map(person).filter(Boolean)}
function isAncestorOf(ancestor,descendant){if(!ancestor||!descendant)return false;const seen=new Set(),stack=[descendant];while(stack.length){const node=stack.pop();if(!node||seen.has(node.id))continue;seen.add(node.id);for(const id of [node.fatherId,node.motherId].filter(Boolean)){if(id===ancestor.id)return true;const par=person(id);if(par)stack.push(par)}}return false}
function siblingsOf(p){if(!p)return[];return people.filter(x=>{if(x.id===p.id||isAncestorOf(x,p)||isAncestorOf(p,x))return false;const explicit=(p.siblingIds||[]).includes(x.id)||(x.siblingIds||[]).includes(p.id);const shared=(p.fatherId&&x.fatherId===p.fatherId)||(p.motherId&&x.motherId===p.motherId);const xParents=parentsOf(x);const isNibling=xParents.some(par=>siblingsOfRaw(p).some(sib=>sib.id===par.id));return Boolean((explicit||shared)&&!isNibling)}).sort((a,b)=>{if(a.birth&&b.birth)return b.birth.localeCompare(a.birth);if(a.birth)return -1;if(b.birth)return 1;return (a.order??999)-(b.order??999)})}
function siblingsOfRaw(p){if(!p)return[];return people.filter(x=>x.id!==p.id&&((p.fatherId&&x.fatherId===p.fatherId)||(p.motherId&&x.motherId===p.motherId)||(p.siblingIds||[]).includes(x.id)||(x.siblingIds||[]).includes(p.id)))}
function relationshipTo(anchor,candidate){if(!anchor||!candidate)return 'Family member';if(anchor.id===candidate.id)return anchor.role==='You'?'You':'Self';const sex=candidate.sex,gender=(male,female,neutral='Relative')=>sex==='Male'?male:sex==='Female'?female:neutral;const parents=parentsOf(anchor),kids=childrenOf(anchor),siblings=siblingsOf(anchor);if(parents.some(x=>x.id===candidate.id))return candidate.id===anchor.fatherId?'Father':candidate.id===anchor.motherId?'Mother':'Parent';if(kids.some(x=>x.id===candidate.id))return gender('Son','Daughter','Child');if(siblings.some(x=>x.id===candidate.id))return gender('Brother','Sister','Sibling');if(spousesOf(anchor).some(x=>x.id===candidate.id))return 'Spouse';
 for(const par of parents){if(parentsOf(par).some(x=>x.id===candidate.id))return gender('Grandfather','Grandmother','Grandparent')}
 for(const par of parents){if(siblingsOf(par).some(x=>x.id===candidate.id))return gender(par.id===anchor.fatherId?'Paternal uncle':'Maternal uncle',par.id===anchor.fatherId?'Paternal aunt':'Maternal aunt','Aunt / uncle')}
 for(const sib of siblings){if(childrenOf(sib).some(x=>x.id===candidate.id)||candidate.fatherId===sib.id||candidate.motherId===sib.id)return gender('Nephew','Niece','Nibling')}
 for(const par of parents){for(const auntUncle of siblingsOf(par)){if(childrenOf(auntUncle).some(x=>x.id===candidate.id)||candidate.fatherId===auntUncle.id||candidate.motherId===auntUncle.id)return 'Cousin'}}
 return candidate.role||'Family member'}
function sortedFamily(p){return [p,...siblingsOf(p)].sort((a,b)=>{if(a.birth&&b.birth)return b.birth.localeCompare(a.birth);if(a.birth)return -1;if(b.birth)return 1;return (a.order??999)-(b.order??999)})}
function windowThree(list,focus){if(!list.length)return[];if(list.length<=3)return list;let i=list.findIndex(x=>x.id===focus);if(i<0)i=0;return [list[(i-1+list.length)%list.length],list[i],list[(i+1)%list.length]]}
function addBand(track,list,focus,band){const shown=windowThree(list,focus);if(!shown.length){track.innerHTML=`<div class="person-card selected"><div class="placeholder">＋</div><div class="card-caption"><div class="person-name">${band==='children'?'No children yet':'Add family member'}</div><div class="person-role">Edit a profile to add</div></div></div>`;return}
 track.innerHTML=shown.map(p=>{const active=p.id===focus,src=p.photo||'';return `<article class="person-card ${active?'selected':''}" data-person="${esc(p.id)}">${src?`<img src="${esc(src)}" alt="${esc(p.name)}" loading="lazy" decoding="async" data-photo="${esc(p.id)}">`:`<div class="placeholder">${esc(initials(p.name))}</div>`}${band==='siblings'&&active?`<button class="person-delete" data-delete="${esc(p.id)}" data-role="${esc(p.role||'family member')}" aria-label="Delete ${esc(p.name)}">×</button>`:""}<div class="card-caption"><div class="person-name">${esc(p.name)}</div><div class="person-role">${esc(band==='siblings'?relationshipTo(current(),p):band==='parents'?relationshipTo(current(),p):relationshipTo(current(),p))}${p.birth?' · '+esc(p.birth.slice(0,4)):''}</div></div><button class="person-edit" data-edit="${esc(p.id)}" aria-label="Edit ${esc(p.name)}">✎</button></article>`}).join('');
 track.querySelectorAll('[data-photo]').forEach(img=>{img.style.pointerEvents='auto';img.addEventListener('click',e=>{e.stopPropagation();const card=img.closest('[data-person]');const isCentral=band==='siblings'&&card?.classList.contains('selected');if(isCentral)showPersonDetails(img.dataset.photo);else card?.click()})});
 track.querySelectorAll('[data-person]').forEach(card=>card.addEventListener('click',e=>{if(e.target.closest('[data-edit],[data-delete],[data-spouse]'))return;const id=card.dataset.person;if(band==='siblings'&&card.classList.contains('selected')){showPersonDetails(id);return}if(band==='siblings'||band==='parents'||band==='children'){currentId=id;persist();paint()}}));track.querySelectorAll('[data-edit]').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();openEditor(btn.dataset.edit)}));track.querySelectorAll('[data-delete]').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();confirmDeletePerson(btn.dataset.delete,btn.dataset.role)}));track.querySelectorAll('[data-sibling-add]').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();editingId=btn.dataset.siblingAdd;openQuick('sibling')}))}
function paint(){const p=current();if(!p)return;const siblingList=sortedFamily(p);const parentList=parentsOf(p).flatMap(par=>[par,...siblingsOf(par)]).filter((x,i,a)=>a.findIndex(y=>y.id===x.id)===i).sort((a,b)=>{const rank=x=>x.id===p.fatherId?0:x.id===p.motherId?1:2;return rank(a)-rank(b)});const parent=parentsOf(p)[0]||null;const kids=nextGenerationOf(p);const childList=kids;
 addBand($('siblingTrack'),siblingList,p.id,'siblings');addBand($('parentTrack'),parentList,parent?.id,'parents');addBand($('childrenTrack'),kids,kids[0]?.id,'children');if(readOnly)document.querySelectorAll('.person-edit,.person-delete').forEach(x=>x.style.display='none');
 const spouseList=spousesOf(p);activeSpouseId=spouseList.some(x=>x.id===spouseSelections[p.id])?spouseSelections[p.id]:(spouseList[0]?.id||'');const sp=spouseList.find(x=>x.id===activeSpouseId)||spouseList[0],sb=$('spouseButton');sb.classList.toggle('empty',!sp);sb.style.display=sp?'grid':'none';sb.innerHTML=sp?(sp.photo?`<img src="${esc(sp.photo)}" alt="${esc(sp.name)}" loading="lazy" decoding="async">`:esc(initials(sp.name))):'';sb.dataset.count=String(spouseList.length);sb.title=spouseList.length>1?`${sp.name} · ${spouseList.indexOf(sp)+1} of ${spouseList.length} spouses`:(sp?.name||'');sb.onclick=()=>{if(sp){currentId=sp.id;persist();paint()}};const nextSpouse=$('spouseNext');nextSpouse.style.display=spouseList.length>1?'grid':'none';nextSpouse.onclick=()=>{if(spouseList.length>1){const i=spouseList.findIndex(x=>x.id===sp.id),next=spouseList[(i+1)%spouseList.length];spouseSelections[p.id]=next.id;activeSpouseId=next.id;paint();showToast(`Spouse ${spouseList.indexOf(next)+1} of ${spouseList.length}: ${next.name}`)}};
 $('parentBand').style.opacity=parent?'0.95':'.28';$('childrenBand').style.opacity=kids.length?'0.95':'.28';}
function showPersonDetails(personId){const p=person(personId);if(!p)return;const modal=$('personDetails');const years=p.birth?Math.max(0,Math.floor((Date.now()-new Date(p.birth+'T00:00:00').getTime())/31557600000)):null;const spouseNames=spousesOf(p).map(x=>x.name);const childCount=childrenOf(p).length;const fields=[['Relationship',relationshipTo(current(),p)],['Date of birth',p.birth||'Not provided'],['Age',years===null?'Not provided':`${years} years`],['Sex',p.sex||'Not provided'],['Spouses',spouseNames.length?spouseNames.join(', '):'Not recorded'],['Children',String(childCount)]];$('personDetailsTitle').textContent=p.name;$('personDetailsBody').innerHTML=fields.map(([k,v])=>`<div class="detail-row"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('');modal.classList.add('open')}
$('closePersonDetails').onclick=()=>$('personDetails').classList.remove('open');$('personDetails').addEventListener('click',e=>{if(e.target===$('personDetails'))$('personDetails').classList.remove('open')});
function showToast(s){const t=$('toast');t.textContent=s;t.classList.add('show');clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>t.classList.remove('show'),1700)}
function horizontal(dir){const list=sortedFamily(current());if(!list.length)return;let i=list.findIndex(x=>x.id===currentId);currentId=list[(i+dir+list.length)%list.length].id;paint()}
function vertical(dir){const p=current();if(dir>0){const par=parentOf(p);if(par){currentId=par.id;persist();paint()}else showToast('No parent profile linked yet')}else{const kids=childrenOf(p);if(kids.length){currentId=kids[0].id;persist();paint()}else showToast('No children recorded for '+p.name)}}
let sx=0,sy=0,gesture=false;const stage=$('stage');stage.addEventListener('touchstart',e=>{const t=e.changedTouches[0];sx=t.clientX;sy=t.clientY;gesture=true},{passive:true});stage.addEventListener('touchend',e=>{if(!gesture)return;gesture=false;const t=e.changedTouches[0],dx=t.clientX-sx,dy=t.clientY-sy;if(Math.max(Math.abs(dx),Math.abs(dy))<32)return;if(Math.abs(dx)>Math.abs(dy))horizontal(dx<0?1:-1);else vertical(dy<0?-1:1)},{passive:true});
let mouseDown=false;stage.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'){sx=e.clientX;sy=e.clientY;mouseDown=true}});stage.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse'||!mouseDown)return;mouseDown=false;const dx=e.clientX-sx,dy=e.clientY-sy;if(Math.max(Math.abs(dx),Math.abs(dy))<32)return;if(Math.abs(dx)>Math.abs(dy))horizontal(dx<0?1:-1);else vertical(dy<0?-1:1)});
let editingId='';
function openEditor(focusId){if(readOnly){showToast('Sign in to contribute to this family tree');return}editingId=focusId;renderEditor(focusId);document.body.classList.add('editor-open');$('editor').classList.add('open')}
function closeEditorPanel(){$('editor').classList.remove('open');document.body.classList.remove('editor-open')}
function renderEditor(focusId){const p=person(focusId);if(!p)return;$('editorTitle').textContent='Edit '+p.name;$('profileList').innerHTML=`<section class="person-edit-card" data-id="${esc(p.id)}"><h3>${esc(p.role||'Family member')} · ${esc(p.name)}</h3><label>Full name</label><input data-f="name" value="${esc(p.name)}"><div class="two"><div><label>Date of birth</label><input data-f="birth" type="date" value="${esc(p.birth)}"></div><div><label>Sex</label><select data-f="sex"><option value="">Select</option><option value="Female" ${p.sex==='Female'?'selected':''}>Female</option><option value="Male" ${p.sex==='Male'?'selected':''}>Male</option></select></div></div><label>Relationship / profile label</label><input data-f="role" value="${esc(p.role||'Family member')}"><label>Portrait</label><input data-f="photo" type="file" accept="image/*"><div class="note">Use the buttons below to add or link this person's parents, spouse, siblings and children.</div></section>`;$('addParent').textContent='＋ Add parent';$('addSibling').textContent='＋ Add sibling ('+siblingsOf(p).length+')';$('addSpouse').textContent='＋ Add spouse';$('addChild').textContent='＋ Add child ('+childrenOf(p).length+')';$('addGrandparent').textContent='＋ Add grandparent';$('addGreatGrandparent').textContent='＋ Add great-grandparent';$('addGrandchild').textContent='＋ Add grandchild';$('addGreatGrandchild').textContent='＋ Add great-grandchild'}
function openQuick(kind){const p=person(editingId);if(!p)return;const existing=null;$('quickTitle').textContent=kind==='spouse'?(existing?'Edit spouse':'Add spouse'):kind==='sibling'?'Add a sibling':kind==='parent'?'Add a parent':kind==='grandparent'?'Add a grandparent':kind==='greatgrandparent'?'Add a great-grandparent':kind==='grandchild'?'Add a grandchild':kind==='greatgrandchild'?'Add a great-grandchild':'Add a child';$('quickFields').innerHTML=`${['parent','grandparent','greatgrandparent'].includes(kind)?'<label>Parent type</label><select id="qParentType"><option value="father">Father / grandfather</option><option value="mother">Mother / grandmother</option></select>':''}${['grandparent','greatgrandparent'].includes(kind)?'<label>Connect through</label><select id="qThrough"></select>':''}${['grandchild','greatgrandchild'].includes(kind)?'<label>Connect through</label><select id="qThrough"></select>':''}<label>Full name</label><input id="qName" placeholder="Enter full name" value="${esc(existing?.name||'')}"><div class="two"><div><label>Date of birth</label><input id="qBirth" type="date" value="${esc(existing?.birth||'')}"></div><div><label>Sex</label><select id="qSex"><option value="">Select</option><option value="Female" ${existing?.sex==='Female'?'selected':''}>Female</option><option value="Male" ${existing?.sex==='Male'?'selected':''}>Male</option></select></div></div><label>Photo</label><input id="qPhoto" type="file" accept="image/*"><div class="note">${kind==='spouse'?'This person will be linked as the spouse of '+esc(p.name)+'.':kind==='sibling'?'This person will appear beside '+esc(p.name)+' in the same generation.':kind==='parent'?'This person will be linked as a parent of '+esc(p.name)+'.':kind==='grandparent'?'This person will be linked as a parent of the selected parent.':kind==='greatgrandparent'?'This person will be linked as a parent of the selected grandparent.':kind==='grandchild'?'This person will be linked as a child of the selected child.':kind==='greatgrandchild'?'This person will be linked as a child of the selected grandchild.':'This child will be added to '+esc(p.name)+"'s family profile."}</div>`;if(['grandparent','greatgrandparent'].includes(kind)){
  const options=kind==='grandparent'?[p.fatherId,p.motherId].filter(Boolean).map(id=>person(id)).filter(Boolean):[p.fatherId,p.motherId].filter(Boolean).flatMap(id=>{const par=person(id);return par?[par.fatherId,par.motherId].filter(Boolean).map(pid=>person(pid)).filter(Boolean):[]});
  $('qThrough').innerHTML=options.map(x=>`<option value="${esc(x.id)}">${esc(x.name)} (${esc(x.role||'parent')})</option>`).join('');
  if(!options.length){showToast(kind==='grandparent'?'Add a parent first':'Add a grandparent first');return}
}
if(['grandchild','greatgrandchild'].includes(kind)){
  const first=childrenOf(p);
  const options=kind==='grandchild'?first:first.flatMap(x=>childrenOf(x));
  $('qThrough').innerHTML=options.map(x=>`<option value="${esc(x.id)}">${esc(x.name)} (${esc(x.role||'family member')})</option>`).join('');
  if(!options.length){showToast(kind==='grandchild'?'Add a child first':'Add a grandchild first');return}
}
$('quickModal').dataset.kind=kind;$('quickModal').classList.add('open')}
$('addParent').onclick=()=>openQuick('parent');$('addSibling').onclick=()=>openQuick('sibling');$('addSpouse').onclick=()=>openQuick('spouse');$('addChild').onclick=()=>openQuick('child');$('addGrandparent').onclick=()=>openQuick('grandparent');$('addGreatGrandparent').onclick=()=>openQuick('greatgrandparent');$('addGrandchild').onclick=()=>openQuick('grandchild');$('addGreatGrandchild').onclick=()=>openQuick('greatgrandchild');$('quickCancel').onclick=()=>$('quickModal').classList.remove('open');
$('quickSave').onclick=async()=>{let createdPerson=null;const p=person(editingId),name=$('qName').value.trim();if(!p||!name){showToast('Please enter a name');return}const kind=$('quickModal').dataset.kind,file=$('qPhoto').files[0],photo=file?await imageData(file):'',birth=$('qBirth').value,sex=$('qSex').value;
 const makePerson=(role,extra={})=>({id:'person-'+Date.now()+'-'+Math.random().toString(36).slice(2,7),name,role,photo,birth,sex,order:people.length,fatherId:'',motherId:'',spouseId:'',spouseIds:[],childrenIds:[],siblingIds:[],...extra});
 if(kind==='sibling'){
   const sib=makePerson('Sibling',{fatherId:p.fatherId||'',motherId:p.motherId||'',siblingIds:[p.id]});
   p.siblingIds=[...(p.siblingIds||[]),sib.id];people.push(sib);createdPerson=sib;
   for(const parentId of [p.fatherId,p.motherId]){const parent=person(parentId);if(parent&&!parent.childrenIds.includes(sib.id))parent.childrenIds=[...(parent.childrenIds||[]),sib.id]}
 } else if(kind==='spouse'){
   const sp=makePerson('Spouse',{spouseId:p.id,spouseIds:[p.id]});people.push(sp);p.spouseIds=[...(p.spouseIds|| (p.spouseId?[p.spouseId]:[])),sp.id];if(!p.spouseId)p.spouseId=sp.id;activeSpouseId=sp.id;spouseSelections[p.id]=sp.id;createdPerson=sp;
 } else if(['parent','grandparent','greatgrandparent'].includes(kind)){
   const parentType=$('qParentType').value,isMother=parentType==='mother';
   let child=p;
   if(kind!=='parent')child=person($('qThrough').value);
   if(!child){showToast('Choose a valid family member');return}
   const key=isMother?'motherId':'fatherId';if(child[key]&&person(child[key])){showToast('That parent is already linked. Edit the existing profile.');return}
   const role=kind==='parent'?(isMother?'Mother':'Father'):kind==='grandparent'?(isMother?'Grandmother':'Grandfather'):(isMother?'Great-grandmother':'Great-grandfather');
   const ancestor=makePerson(role,{childrenIds:[child.id]});people.push(ancestor);child[key]=ancestor.id;createdPerson=ancestor;
   const other=person(isMother?child.fatherId:child.motherId);if(other){ancestor.spouseId=other.id;other.spouseId=ancestor.id;if(!other.childrenIds.includes(child.id))other.childrenIds=[...(other.childrenIds||[]),child.id]}
 } else if(kind==='child'){
   const other=spouseOf(p);const child=makePerson('Child',{fatherId:p.sex==='Male'?p.id:(other?.sex==='Male'?other.id:''),motherId:p.sex==='Female'?p.id:(other?.sex==='Female'?other.id:'')});
   people.push(child);createdPerson=child;p.childrenIds=[...(p.childrenIds||[]),child.id];if(other&&!other.childrenIds.includes(child.id))other.childrenIds=[...(other.childrenIds||[]),child.id];
 } else if(kind==='grandchild'||kind==='greatgrandchild'){
   const parent=person($('qThrough').value);if(!parent){showToast('Choose a valid family member');return}
   const child=makePerson(kind==='grandchild'?'Grandchild':'Great-grandchild',{fatherId:parent.sex==='Male'?parent.id:'',motherId:parent.sex==='Female'?parent.id:''});
   people.push(child);createdPerson=child;parent.childrenIds=[...(parent.childrenIds||[]),child.id];
 }
 persist();const committed=await commitFamilyChange();if(!committed)return;$('quickModal').classList.remove('open');if(createdPerson)currentId=createdPerson.id;editingId='';closeEditorPanel();paint();showToast(kind==='spouse'?'Spouse added':kind==='sibling'?'Sibling added':kind.includes('grand')?'Family generation added':kind==='parent'?'Parent added':'Child added')};
async function confirmDeletePerson(personId,relationshipLabel){
  const target=person(personId);if(!target){showToast('This family member could not be found');return}
  if(!cloudReady||!networkId||readOnly){showToast('Deletion is unavailable because this family tree is not connected to the cloud. Reopen the signed-in family tree and try again.');return}
  const label=relationshipTo(current(),target)||target.role||relationshipLabel||'family member';
  if(!window.confirm(`Delete ${target.name} (${label}) from this family tree? This removes the family profile and its links, but does not delete their Shamloko account.`))return;
  const before=JSON.stringify(people),beforeCurrent=currentId,deletedId=target.id;
  try{
    const fallbackId=[target.spouseId,target.fatherId,target.motherId,...(target.siblingIds||[]),...(target.childrenIds||[])].find(id=>id&&id!==deletedId&&person(id))||people.find(x=>x.role==='You'&&x.id!==deletedId)?.id||people.find(x=>x.id!==deletedId)?.id||'';
    people=people.filter(x=>x.id!==deletedId);
    for(const relative of people){relative.childrenIds=(relative.childrenIds||[]).filter(id=>id!==deletedId);relative.siblingIds=(relative.siblingIds||[]).filter(id=>id!==deletedId);if(relative.fatherId===deletedId)relative.fatherId='';if(relative.motherId===deletedId)relative.motherId='';if(relative.spouseId===deletedId)relative.spouseId='';relative.spouseIds=(relative.spouseIds||[]).filter(id=>id!==deletedId)}
    if(currentId===deletedId)currentId=fallbackId;if(editingId===deletedId){editingId='';closeEditorPanel()}
    persist();const committed=await commitFamilyChange();if(!committed)throw new Error('Supabase did not confirm the deletion. The original family data has been restored on this screen.');
    if(currentId&&person(currentId))paint();else showLanding();showToast(`${target.name} deleted from the family tree`);
  }catch(e){people=JSON.parse(before);currentId=beforeCurrent;persist();paint();showToast('Could not delete '+target.name+': '+(e?.message||String(e)));console.error('Family Tree deletion failed:',e)}
}
$('save').onclick=async()=>{
  const p=person(editingId),card=$('profileList').querySelector('.person-edit-card');
  if(!p||!card)return;
  const value=key=>card.querySelector(`[data-f="${key}"]`)?.value??'';
  const name=value('name').trim();
  if(!name){showToast('Please enter a name');return}
  p.name=name;
  p.birth=value('birth');
  p.sex=value('sex');
  p.role=value('role').trim()||p.role||'Family member';
  const photoFile=card.querySelector('[data-f="photo"]')?.files?.[0];
  if(photoFile){try{p.photo=await imageData(photoFile)}catch{showToast('Could not load that photo');return}}
  persist();
  const committed=await commitFamilyChange();
  if(!committed)return;
  currentId=p.id;
  editingId='';
  closeEditorPanel();
  paint();
  showToast('Changes saved to the family network');
};
$('closeEditor').onclick=closeEditorPanel;
function imageData(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>{const img=new Image();img.onload=()=>{const c=document.createElement('canvas'),scale=Math.min(1,1100/Math.max(img.width,img.height));c.width=img.width*scale;c.height=img.height*scale;c.getContext('2d').drawImage(img,0,0,c.width,c.height);resolve(c.toDataURL('image/jpeg',.82))};img.onerror=reject;img.src=r.result};r.onerror=reject;r.readAsDataURL(file)})}
$('closeEditor').onclick=closeEditorPanel;

// Simple four-button bottom navigation; keeps the Version 7 family stage intact.
const controls=document.createElement('nav');controls.id='ftControls';controls.innerHTML='<button id="ftAboutBtn"><span>ⓘ</span><small>About</small></button><button id="ftProfileBtn"><span>♙</span><small>Profile</small></button><button id="ftInviteBtnNav"><span>↗</span><small>Invite</small></button><button id="ftSignOutBtn"><span>⇥</span><small>Log out</small></button>';
document.body.appendChild(controls);
const profilePanel=document.createElement('div');profilePanel.id='ftProfilePanel';profilePanel.innerHTML='<div class="ft-panel-card"><button id="ftProfileClose" class="ft-close">×</button><h2>My Profile</h2><div id="ftProfileInfo"></div><button id="ftProfileInviteBtn">Invite a family member</button><button id="ftProfileLogout" class="ft-secondary">Log out</button></div>';
document.body.appendChild(profilePanel);
const aboutPanel=document.createElement('div');aboutPanel.id='ftAboutPanel';aboutPanel.innerHTML='<div class="ft-panel-card"><button id="ftAboutClose" class="ft-close">×</button><h2>About Family Tree</h2><p>Family Tree by Shamloko helps families build, view and contribute to a shared family network.</p><p>Family members can view an invitation link without an account. To edit or contribute, they must sign in with a Shamloko account.</p><p class="ft-muted">Only basic profile information is displayed. Never add NRC numbers, passwords or other sensitive identity details to family profiles.</p></div>';
document.body.appendChild(aboutPanel);
const authPanel=document.createElement('div');authPanel.id='ftAuthPanel';document.body.appendChild(authPanel);
function showAuth(message=''){authPanel.innerHTML=`<div class="ft-auth-card"><div class="ft-brand">Family Tree <span>· Shamloko</span></div><h2 id="ftAuthTitle">Continue with Shamloko</h2><p class="ft-muted">Use the same account you use on iShamloco. You do not need a separate Family Tree account.</p><div id="ftInviteNotice"></div><div id="ftFullNameWrap"><label>Full name</label><input id="ftFullName" autocomplete="name" placeholder="Your full name"></div><label>Email address</label><input id="ftEmail" type="email" autocomplete="email" placeholder="you@example.com"><label>Password</label><input id="ftPassword" type="password" autocomplete="current-password" placeholder="At least 6 characters"><label class="ft-remember"><input id="ftRemember" type="checkbox" checked> Keep me signed in</label><button id="ftLogin">Sign in with Shamloko</button><button id="ftSignup" class="ft-secondary">Create Shamloko account</button><div id="ftAuthMessage" class="ft-muted">${esc(message)}</div></div>`;
 const nameWrap=authPanel.querySelector('#ftFullNameWrap');nameWrap.style.display='none';
 authPanel.querySelector('#ftSignup').onclick=async()=>{const name=authPanel.querySelector('#ftFullName').value.trim(),email=authPanel.querySelector('#ftEmail').value.trim(),password=authPanel.querySelector('#ftPassword').value;const msg=authPanel.querySelector('#ftAuthMessage');if(!name||!email||password.length<6){msg.textContent='Enter your full name, email and a password of at least 6 characters.';return}localStorage.setItem('shamloko_remember',authPanel.querySelector('#ftRemember').checked?'1':'0');const {data,error}=await db.auth.signUp({email,password,options:{data:{full_name:name,name}}});if(error){const duplicate=/already (been )?registered|already exists|user already/i.test(error.message||'');msg.textContent=duplicate?'This email already has a Shamloko account. Your family invitation is still saved. Use “Sign in with Shamloko” below with this email and its existing password; after sign-in, we will return you to the invited family.':error.message;authPanel.querySelector('#ftLogin').textContent='Sign in and open invited family';return}if(!data.session){msg.textContent='Account created. If email confirmation is required, confirm it, then reopen this same invitation link and sign in. Your invitation link has not been changed.';return}currentUser=data.user;await enterFamily(name)};
 authPanel.querySelector('#ftLogin').onclick=async()=>{const email=authPanel.querySelector('#ftEmail').value.trim(),password=authPanel.querySelector('#ftPassword').value,msg=authPanel.querySelector('#ftAuthMessage');if(!email||!password){msg.textContent='Enter your email and password.';return}localStorage.setItem('shamloko_remember',authPanel.querySelector('#ftRemember').checked?'1':'0');const {data,error}=await db.auth.signInWithPassword({email,password});if(error){msg.textContent=error.message;return}currentUser=data.user;const typedName=authPanel.querySelector('#ftFullName').value.trim();const fullName=typedName||data.user.user_metadata?.full_name||data.user.user_metadata?.name||email.split('@')[0];if(typedName){await db.auth.updateUser({data:{full_name:typedName,name:typedName}})}await enterFamily(fullName)};
 authPanel.querySelector('#ftFullNameWrap').style.display='block';
 if(inviteToken){authPanel.querySelector('#ftInviteNotice').innerHTML='<div class="ft-invite-note">You have been invited to view a family tree. Sign in or create an account to contribute.</div>';}
 authPanel.style.display='flex';}
function hideAuth(){authPanel.style.display='none'}
function showReadOnlyBanner(){authPanel.style.display='none';controls.innerHTML='<button id="ftAboutBtn"><span>ⓘ</span><small>About</small></button><button id="ftJoinBtn"><span>＋</span><small>Join</small></button>';document.getElementById('ftAboutBtn').onclick=()=>aboutPanel.classList.add('open');document.getElementById('ftJoinBtn').onclick=()=>showAuth();const bar=document.createElement('div');bar.id='ftReadOnlyBar';bar.innerHTML=`<span>Viewing a shared family tree · ${esc(person(invitePersonId)?.name||'You have been invited')} has been invited to claim this profile</span><button id="ftJoinFromView">Sign in to claim profile</button>`;document.body.appendChild(bar);$('ftJoinFromView').onclick=()=>showAuth()}
function showProfile(){const p=current();$('ftProfileInfo').innerHTML=`<div class="ft-account-name">${esc(currentUser?.user_metadata?.full_name||currentUser?.user_metadata?.name||currentUser?.email?.split('@')[0]||'Shamloko account')}</div><p><b>Shamloko account</b><br>${esc(currentUser?.email||'Email unavailable')}</p><p><b>Account ID</b><br><span class="ft-id">${esc(currentUser?.id||'Not signed in')}</span></p><p><b>Cloud status</b><br><span class="ft-cloud-status">${esc(cloudReady&&networkId?cloudStatus:'Not confirmed')}</span></p><p class="ft-muted">Family network: ${esc(networkId||'Not loaded')}</p>`;profilePanel.classList.add('open')}
async function createFamilyInvite(){
  if(readOnly){showToast('Sign in to invite family members');return}
  profilePanel.classList.add('open');
  const available=people.filter(x=>!x.linked_user_id);const inviterProfile=people.find(x=>String(x.linked_user_id||'')===String(currentUser?.id||''))||people.find(x=>x.role==='You')||current();
  $('ftProfileInfo').innerHTML=`<div class="ft-account-name">Invite a family member</div><p class="ft-muted">Choose the exact profile you already created for the person. They will see the family tree first, then claim this profile after signing in.</p><div id="ftInviteResult" class="ft-invite-result"><div class="ft-picker-search"><span>⌕</span><input id="ftInviteSearch" type="search" placeholder="Search family members"></div><div id="ftInviteChoices" class="ft-invite-choices"></div><div class="ft-selected-summary" id="ftSelectedSummary">Select a family profile to continue.</div><button id="ftCreateSelectedInvite" disabled>Create invitation link</button><p class="ft-muted">Profiles already claimed by a Shamloko account cannot be invited for a second claim.</p></div>`;
  if(!available.length){$('ftInviteChoices').innerHTML='<div class="ft-empty-choice">No unclaimed profiles are available. Add the person to your family tree first.</div>';return}
  let selectedId='';
  const renderChoices=()=>{const q=$('ftInviteSearch').value.trim().toLowerCase();const matches=available.filter(x=>(x.name||'').toLowerCase().includes(q)||relationshipTo(inviterProfile,x).toLowerCase().includes(q));$('ftInviteChoices').innerHTML=matches.map(x=>`<button type="button" class="ft-person-choice ${selectedId===x.id?'selected':''}" data-choice="${esc(x.id)}"><span class="ft-choice-avatar">${x.photo?`<img src="${esc(x.photo)}" alt="">`:`${esc(initials(x.name))}`}</span><span class="ft-choice-copy"><strong>${esc(x.name||'Unnamed profile')}</strong><small>${esc(relationshipTo(inviterProfile,x))}</small></span><span class="ft-choice-check">${selectedId===x.id?'✓':'○'}</span></button>`).join('')||'<div class="ft-empty-choice">No matching family members.</div>';
    $('ftInviteChoices').querySelectorAll('[data-choice]').forEach(b=>b.onclick=()=>{selectedId=b.dataset.choice;const chosen=available.find(x=>x.id===selectedId);$('ftSelectedSummary').textContent=chosen?`Selected: ${chosen.name} · ${relationshipTo(inviterProfile,chosen)}`:'Select a family profile to continue.';$('ftCreateSelectedInvite').disabled=!chosen;renderChoices()});};
  $('ftInviteSearch').oninput=renderChoices;renderChoices();
  $('ftCreateSelectedInvite').onclick=async()=>{
    const target=available.find(x=>x.id===selectedId&&!x.linked_user_id);if(!target){showToast('Please select an available family profile');return}
    const button=$('ftCreateSelectedInvite');button.disabled=true;button.textContent='Creating link…';
    try{const {data:sessionData,error:sessionError}=await db.auth.getSession();if(sessionError)throw sessionError;if(!sessionData.session)throw new Error('Your Shamloko session has expired. Sign in again.');currentUser=sessionData.session.user;if(!networkId){const {data:owned,error}=await db.rpc('ft_v2_get_my_network');if(error)throw error;networkId=owned}if(!networkId)throw new Error('No family network is connected to this account yet.');const {data,error}=await db.rpc('ft_v2_create_invite',{p_network_id:networkId,p_person_local_id:target.id});if(error)throw error;const url=location.origin+location.pathname+'?invite='+encodeURIComponent(data);
      $('ftInviteResult').innerHTML=`<p><b>Invitation created for ${esc(target.name)}.</b></p><p>This link is tied to ${esc(target.name)}'s existing profile. They can view the tree before signing in and claim this exact profile afterwards.</p><input id="ftInviteUrl" readonly value="${esc(url)}"><button id="ftCopyInvite">Copy invitation link</button><button id="ftShareInvite" class="ft-secondary">Share invitation</button>`;
      $('ftCopyInvite').onclick=async()=>{try{await navigator.clipboard.writeText(url);$('ftCopyInvite').textContent='Copied'}catch{$('ftInviteUrl').select();document.execCommand('copy');$('ftCopyInvite').textContent='Copied'}};$('ftShareInvite').onclick=async()=>{if(navigator.share)await navigator.share({title:'Family Tree invitation for '+target.name,text:'View and claim your family profile',url});else{$('ftInviteUrl').select();document.execCommand('copy')}};
    }catch(e){button.disabled=false;button.textContent='Create invitation link';showToast('Could not create invitation: '+(e?.message||String(e))) }
  };
}
$('ftAboutBtn').onclick=()=>aboutPanel.classList.add('open');$('ftAboutClose').onclick=()=>aboutPanel.classList.remove('open');$('ftProfileBtn').onclick=showProfile;$('ftProfileClose').onclick=()=>profilePanel.classList.remove('open');$('ftInviteBtnNav').onclick=createFamilyInvite;$('ftProfileInviteBtn').onclick=createFamilyInvite;$('ftProfileLogout').onclick=$('ftSignOutBtn').onclick=async()=>{if(cloudChannel){await db.removeChannel(cloudChannel);cloudChannel=null;}if(cloudPollTimer){clearInterval(cloudPollTimer);cloudPollTimer=null;}await db.auth.signOut();localStorage.removeItem('shamlokoFamilyCurrentId');location.href=location.pathname};
async function resolveMyNetworkId(){
  // Resolve the existing cloud network, including older owner records whose
  // membership row may not have been backfilled yet.
  let resolverError=null;
  try{
    const {data,error}=await db.rpc('ft_v2_get_my_network');
    if(error)resolverError=error;
    else if(data)return data;
  }catch(e){resolverError=e}
  try{
    const {data,error}=await db.from('ft_members_v2').select('network_id,role,joined_at')
      .eq('user_id',currentUser.id).order('joined_at',{ascending:true}).limit(1).maybeSingle();
    if(error)throw error;
    if(data?.network_id)return data.network_id;
  }catch(e){
    throw new Error('Could not resolve your family network. Run the Family Tree cloud repair SQL, then sign in again. '+(e?.message||String(e))+(resolverError?' (Resolver: '+resolverError.message+')':''));
  }
  return null;
}
async function enterFamily(fullName){
  hideAuth();readOnly=false;
  // If this session came from an invitation, accept that exact family first and load that network by ID.
  if(inviteToken){
    const {data:acceptedNetwork,error}=await db.rpc('ft_v2_accept_invite',{p_token:inviteToken,p_full_name:fullName});
    if(error){showAuth('Your account is signed in, but this invitation could not be linked: '+error.message);return}
    networkId=acceptedNetwork;
    // Load the invited network through the invitation SECURITY DEFINER RPC.
    // This avoids a fragile direct table .single() read immediately after membership is created.
    const {data:inviteData,error:inviteLoadError}=await db.rpc('ft_v2_get_invite_tree',{p_token:inviteToken});
    if(inviteLoadError){showAuth('Your account is linked, but the invited family could not be loaded: '+inviteLoadError.message);return}
    if(!inviteData||!Array.isArray(inviteData.data)){showAuth('Your account is linked, but this invitation no longer returns a family tree. Ask the owner for a fresh invitation.');return}
    networkId=inviteData.network_id;
    people=inviteData.data;
    currentId=inviteData.person_local_id||people.find(x=>String(x.linked_user_id||'')===String(currentUser.id))?.id||inviteData.landing_person_local_id||people.find(x=>x.role==='You')?.id||people[0]?.id||'';
    history.replaceState({},'',location.pathname);
    inviteToken='';
    cloudReady=true;cloudStatus='Connected — syncing';startRealtimeSync();persist();paint();return;
  }
  let q;
  if(!networkId){
    try{networkId=await resolveMyNetworkId();}
    catch(e){showAuth('Cloud connection could not be established: '+e.message);return}
  }
  if(networkId){
    q=await db.from('ft_networks_v2').select('id,data').eq('id',networkId).maybeSingle();
    if(q.error){showAuth('Your family network was found, but Supabase would not load it: '+q.error.message);return}
    if(!q.data){showAuth('Your Shamloko account is listed as a family member, but the family network is not readable. No new tree was created, to protect your existing family data. Run the cloud repair SQL and sign in again.');return}
    people=Array.isArray(q.data.data)?q.data.data:[];
  }else{
    // First cloud connection: move this device's existing tree into Supabase.
    let local=[];try{local=JSON.parse(localStorage.getItem('shamlokoFamilyCircular')||'[]')}catch{}
    const usable=Array.isArray(local)&&local.length>0;
    people=usable?local:[{id:'person-'+currentUser.id,name:fullName||'My profile',role:'You',photo:'',birth:'',sex:'',order:0,fatherId:'',motherId:'',spouseId:'',spouseIds:[],childrenIds:[],siblingIds:[],linked_user_id:currentUser.id}];
    const owner=people.find(x=>String(x.linked_user_id||'')===String(currentUser.id))||people.find(x=>x.role==='You')||people[0];
    if(owner){owner.linked_user_id=currentUser.id;owner.role='You';}
    const {data:newNetwork,error}=await db.rpc('ft_v2_create_network',{p_name:(fullName||'My')+"'s Family",p_data:people});
    if(error){showAuth('Could not move this device family tree into Supabase: '+error.message);return}
    networkId=newNetwork;
    const {data:created,error:verifyError}=await db.from('ft_networks_v2').select('id,data').eq('id',networkId).maybeSingle();
    if(verifyError||!created){showAuth('Supabase created a family network, but the app could not verify it. Your local data has been kept. '+(verifyError?.message||''));return}
    people=Array.isArray(created.data)?created.data:people;
  }
  // Verify the signed-in account can actually write before enabling delete/edit.
  const {error:writeCheckError}=await db.rpc('ft_v2_save_network',{p_network_id:networkId,p_data:people});
  if(writeCheckError){showAuth('Your family tree loaded, but cloud editing is not enabled for this account: '+writeCheckError.message+'. Local-only editing is blocked.');return}
  const myProfile=people.find(x=>String(x.linked_user_id||'')===String(currentUser.id))||people.find(x=>x.role==='You');
  cloudReady=true;cloudStatus='Connected and verified — saved to Supabase';
  startRealtimeSync();
  currentId=myProfile?.id||people[0]?.id||'';
  persist();paint();
}
async function startFamilyTree(){
  const {data,error}=await db.auth.getSession();if(error){showAuth(error.message);return}const session=data.session;
  // Public invitation preview always runs before showing authentication. Visitors must see
  // the invited family's tree immediately; authentication is only needed to contribute.
  if(inviteToken&&!session){
    const {data:preview,error:previewError}=await db.rpc('ft_v2_get_invite_tree',{p_token:inviteToken});
    if(!previewError&&preview){people=Array.isArray(preview.data)?preview.data:[];networkId=preview.network_id;invitePersonId=preview.person_local_id||'';currentId=invitePersonId||preview.landing_person_local_id||people.find(x=>String(x.linked_user_id||'')===String(preview.owner_user_id||''))?.id||people.find(x=>x.role==='You')?.id||people[0]?.id||'';readOnly=true;paint();showReadOnlyBanner();return}
    showAuth('We could not load this invitation. The link may have expired, or public viewing may not yet be enabled. Please ask the family owner to create a fresh link.');return;
  }
  if(!session){showAuth();return}
  currentUser=session.user;
  const fullName=currentUser.user_metadata?.full_name||currentUser.user_metadata?.name||currentUser.email?.split('@')[0]||'Family member';
  await enterFamily(fullName);
}
// Paint the locally cached family immediately while authentication and cloud data load.
try{if(localStorage.getItem('shamlokoFamilyRegistered')||localStorage.getItem('shamlokoFamilyCircular'))paint()}catch{}
startFamilyTree();