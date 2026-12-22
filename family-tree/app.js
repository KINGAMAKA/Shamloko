// Shared Shamloko Supabase project and authentication (same project as the main app).
const SUPABASE_URL='https://arfsggndgyezukwuvmad.supabase.co';
const SUPABASE_ANON_KEY='sb_publishable_Wso8pBQlyjISd5Qqv-FqyQ_J0fQSHor';
const authStorage={getItem:k=>{const store=localStorage.getItem('shamloko_remember')==='0'?sessionStorage:localStorage;return store.getItem(k)},setItem:(k,v)=>{const store=localStorage.getItem('shamloko_remember')==='0'?sessionStorage:localStorage;store.setItem(k,v)},removeItem:k=>{localStorage.removeItem(k);sessionStorage.removeItem(k)}};
const db=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{storage:authStorage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
let currentUser=null,networkId=null,networkOwnerId=null,isNetworkOwner=false,readOnly=false,cloudReady=false,cloudStatus='Not connected',cloudSaveTimer=null,cloudChannel=null,cloudPollTimer=null,refreshInFlight=false,lastLocalChangeAt=0,applyingRemoteUpdate=false,saveInFlight=false,saveQueued=false,cloudWritePromise=Promise.resolve(true),inviteToken=new URLSearchParams(location.search).get('invite')||'',invitePersonId='';

// No demo/seed family. A family exists only when loaded from the signed-in user's cloud network or created by that user.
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
  a=Array.isArray(a)?a:[];
  for(const p of a){
    p.childrenIds=Array.isArray(p.childrenIds)?p.childrenIds:[];
    p.parentIds=Array.isArray(p.parentIds)?p.parentIds:[];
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
  // Reconcile both sides of every parent/child link. Keep parentIds even when
  // a parent's sex is unknown, so siblings can still be grouped correctly.
  for(const parent of a){
    for(const cid of [...parent.childrenIds]){
      const child=byId(cid);if(!child)continue;
      child.parentIds=[...new Set([...(child.parentIds||[]),parent.id])];
      if(parent.sex==='Female'&&!child.motherId)child.motherId=parent.id;
      if(parent.sex==='Male'&&!child.fatherId)child.fatherId=parent.id;
    }
  }
  for(const child of a){
    const linkedIds=new Set([child.fatherId,child.motherId,...(child.parentIds||[])].filter(Boolean));
    for(const parentId of linkedIds){
      const parent=byId(parentId);if(!parent)continue;
      if(!parent.childrenIds.includes(child.id))parent.childrenIds.push(child.id);
      child.parentIds=[...new Set([...(child.parentIds||[]),parent.id])];
    }
  }
  // Preserve legacy spouse-based parent inference where it was already used.
  for(const parent of a){
    for(const cid of parent.childrenIds){
      const child=byId(cid);if(!child)continue;
      const spouseList=(parent.spouseIds||[parent.spouseId]).filter(Boolean).map(byId).filter(Boolean);
      for(const sp of spouseList){
        if(sp.sex==='Female'&&!child.motherId)child.motherId=sp.id;
        if(sp.sex==='Male'&&!child.fatherId)child.fatherId=sp.id;
        if(!child.parentIds.includes(sp.id))child.parentIds.push(sp.id);
        if(!sp.childrenIds.includes(child.id))sp.childrenIds.push(child.id);
      }
    }
  }
  return a;
}
function reconcileFamilyGraph(){
  const byId=new Map(people.filter(Boolean).map(p=>[p.id,p]));
  const clean=(ids,self)=>[...new Set((Array.isArray(ids)?ids:[]).filter(id=>id&&id!==self&&byId.has(id)))];
  for(const p of people){
    p.parentIds=clean(p.parentIds,p.id);p.siblingIds=clean(p.siblingIds,p.id);p.childrenIds=clean(p.childrenIds,p.id);p.spouseIds=clean(p.spouseIds,p.id);
    p.fatherId=byId.has(p.fatherId)&&p.fatherId!==p.id?p.fatherId:'';p.motherId=byId.has(p.motherId)&&p.motherId!==p.id?p.motherId:'';p.spouseId=byId.has(p.spouseId)&&p.spouseId!==p.id?p.spouseId:'';
    if(p.fatherId&&!p.parentIds.includes(p.fatherId))p.parentIds.push(p.fatherId);if(p.motherId&&!p.parentIds.includes(p.motherId))p.parentIds.push(p.motherId);if(p.spouseId&&!p.spouseIds.includes(p.spouseId))p.spouseIds.push(p.spouseId);
  }
  for(const child of people){
    for(const parentId of [...new Set([...(child.parentIds||[]),child.fatherId,child.motherId].filter(Boolean))]){const parent=byId.get(parentId);if(!parent)continue;if(!child.parentIds.includes(parent.id))child.parentIds.push(parent.id);if(!parent.childrenIds.includes(child.id))parent.childrenIds.push(child.id);if(parent.sex==='Male'&&!child.fatherId)child.fatherId=parent.id;if(parent.sex==='Female'&&!child.motherId)child.motherId=parent.id;}
  }
  for(const p of people){
    for(const sid of [...p.siblingIds]){const sib=byId.get(sid);if(sib&&!sib.siblingIds.includes(p.id))sib.siblingIds.push(p.id);}
    const parentIds=new Set(p.parentIds||[]);for(const other of people){if(other.id===p.id)continue;const shared=parentsOf(other).some(par=>parentIds.has(par.id));if(shared&&!p.siblingIds.includes(other.id)){p.siblingIds.push(other.id);if(!other.siblingIds.includes(p.id))other.siblingIds.push(p.id);}}
  }
  for(const p of people){for(const sid of [...p.spouseIds]){const sp=byId.get(sid);if(sp){if(!sp.spouseIds.includes(p.id))sp.spouseIds.push(p.id);if(!sp.spouseId)sp.spouseId=p.id;}}}
  for(const p of people){p.parentIds=clean(p.parentIds,p.id);p.siblingIds=clean(p.siblingIds,p.id);p.childrenIds=clean(p.childrenIds,p.id);p.spouseIds=clean(p.spouseIds,p.id);}
}
function profileSignature(p){return [p.name||'',p.birth||'',p.sex||'',p.role||'',p.photo||''].join('|').trim().toLowerCase();}
function uniquePeople(list){const ids=new Set(),sigs=new Set();return list.filter(x=>{if(!x||!x.id||ids.has(x.id))return false;const sig=profileSignature(x);if(sig&&sigs.has(sig))return false;ids.add(x.id);if(sig)sigs.add(sig);return true;});}
const $=id=>document.getElementById(id),person=id=>people.find(p=>p.id===id),current=()=>person(currentId);
function persist(){
  if(!applyingRemoteUpdate)reconcileFamilyGraph();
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
function canonicalJson(value){
  if(Array.isArray(value))return '['+value.map(canonicalJson).join(',')+']';
  if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonicalJson(value[k])).join(',')+'}';
  return JSON.stringify(value);
}
async function verifyCloudSnapshot(snapshot,attempts=3){
  const expected=canonicalJson(JSON.parse(snapshot));
  for(let attempt=0;attempt<attempts;attempt++){
    const {data,error}=await db.from('ft_networks_v2').select('data').eq('id',networkId).maybeSingle();
    if(!error&&data&&canonicalJson(Array.isArray(data.data)?data.data:[])===expected)return true;
    if(attempt<attempts-1)await new Promise(r=>setTimeout(r,350*(attempt+1)));
  }
  return false;
}
async function saveCloudNetwork(){
  clearTimeout(cloudSaveTimer);cloudSaveTimer=null;
  if(!cloudReady||!networkId||readOnly||applyingRemoteUpdate)return false;
  if(saveInFlight){
    saveQueued=true;
    return cloudWritePromise.then(async ok=>{
      if(!ok)return false;
      if(saveQueued||cloudSaveTimer||canonicalJson(people)!==canonicalJson(JSON.parse(lastCommittedSnapshot||'null')))return saveCloudNetwork();
      return true;
    });
  }
  saveInFlight=true;saveQueued=false;
  cloudWritePromise=(async()=>{
    let ok=true;
    try{
      // A relationship change is only considered successful after Supabase has
      // accepted the write AND a fresh read confirms the exact family snapshot.
      // This prevents the UI from saying “Added” when a mobile connection drops
      // between the write and the read/repaint cycle.
      while(true){
        reconcileFamilyGraph();
        await uploadEmbeddedFamilyPhotos();
        const snapshot=JSON.stringify(people);
        let confirmed=false,lastError=null;
        for(let attempt=0;attempt<3&&!confirmed;attempt++){
          const {error}=await db.rpc('ft_v2_save_network',{p_network_id:networkId,p_data:JSON.parse(snapshot)});
          if(error){lastError=error;await new Promise(r=>setTimeout(r,300*(attempt+1)));continue}
          confirmed=await verifyCloudSnapshot(snapshot,3);
        }
        if(!confirmed){
          ok=false;cloudStatus='Sync failed';
          const message=lastError?.message||'Supabase did not confirm the family change';
          console.error('Family Tree cloud save was not confirmed:',message);
          showToast('The family change was not confirmed. Please try again.');
          break;
        }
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
    if(saveQueued||canonicalJson(people)!==canonicalJson(JSON.parse(lastCommittedSnapshot||'null'))){saveQueued=false;return saveCloudNetwork();}
    // The confirmed read is the source of truth. Do not immediately replace the
    // freshly-painted tree with a possibly stale realtime/poll response.
    setTimeout(()=>refreshCloudNetwork('after confirmed save'),700);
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
function parentOf(p){return parentsOf(p)[0]||null}
function motherOf(p){return p?.motherId?person(p.motherId):null}
function spousesOf(p){return (p?.spouseIds?.length?p.spouseIds:(p?.spouseId?[p.spouseId]:[])).map(person).filter(Boolean)}
function spouseOf(p){const list=spousesOf(p);return list.find(x=>x.id===spouseSelections[p?.id])||list[0]||null}
let activeSpouseId='';const spouseSelections={};
function childrenOf(p){
 if(!p)return[];
 const ids=new Set([
  ...(p.childrenIds||[]),
  ...people.filter(x=>x.fatherId===p.id||x.motherId===p.id||(Array.isArray(x.parentIds)&&x.parentIds.includes(p.id))).map(x=>x.id)
 ]);
 return [...ids].map(person).filter(Boolean);
}
function nextGenerationOf(p){return childrenOf(p)}
function parentsOf(p){
 if(!p)return[];
 const ids=new Set([p.fatherId,p.motherId,...(Array.isArray(p.parentIds)?p.parentIds:[])].filter(Boolean));
 // Recover relationships already recorded from the parent side. This is essential
 // for older records where parent.childrenIds exists but child.fatherId/motherId is blank.
 for(const candidate of people){
  if(candidate.id!==p.id&&Array.isArray(candidate.childrenIds)&&candidate.childrenIds.includes(p.id))ids.add(candidate.id);
 }
 return [...ids].map(person).filter(Boolean);
}
function ancestorsForView(p){const direct=parentsOf(p),grandparents=direct.flatMap(parent=>parentsOf(parent));const seen=new Set();return [...direct,...grandparents].filter(x=>{if(seen.has(x.id))return false;seen.add(x.id);return true})}
function isAncestorOf(ancestor,descendant){if(!ancestor||!descendant)return false;const seen=new Set(),stack=[descendant];while(stack.length){const node=stack.pop();if(!node||seen.has(node.id))continue;seen.add(node.id);for(const par of parentsOf(node)){if(par.id===ancestor.id)return true;stack.push(par)}}return false}
function siblingsOfRaw(p){
 if(!p)return[];
 const parentIds=new Set(parentsOf(p).map(x=>x.id));
 return people.filter(x=>{
  if(x.id===p.id)return false;
  const sharedParent=parentsOf(x).some(parent=>parentIds.has(parent.id));
  const explicit=(p.siblingIds||[]).includes(x.id)||(x.siblingIds||[]).includes(p.id);
  return sharedParent||explicit;
 });
}
function siblingsOf(p){
 if(!p)return[];
 const raw=siblingsOfRaw(p);
 return raw.filter(x=>{
  if(isAncestorOf(x,p)||isAncestorOf(p,x))return false;
  const xParents=parentsOf(x);
  const isNibling=xParents.some(par=>raw.some(sib=>sib.id===par.id));
  return !isNibling;
 }).sort((a,b)=>{
  if(a.birth&&b.birth)return b.birth.localeCompare(a.birth);
  if(a.birth)return -1;
  if(b.birth)return 1;
  return (a.order??999)-(b.order??999);
 });
}
function relationshipTo(anchor,candidate){if(!anchor||!candidate)return 'Family member';if(anchor.id===candidate.id){const me=people.find(x=>x.role==='You');if(me&&me.id!==candidate.id)return relationshipTo(me,candidate);return candidate.role==='You'?'You':(candidate.role||'Family member');}const sex=candidate.sex,gender=(male,female,neutral='Relative')=>sex==='Male'?male:sex==='Female'?female:neutral;const parents=parentsOf(anchor),kids=childrenOf(anchor),siblings=siblingsOf(anchor);if(parents.some(x=>x.id===candidate.id))return candidate.id===anchor.fatherId?'Father':candidate.id===anchor.motherId?'Mother':'Parent';if(kids.some(x=>x.id===candidate.id))return gender('Son','Daughter','Child');if(siblings.some(x=>x.id===candidate.id))return gender('Brother','Sister','Sibling');if(spousesOf(anchor).some(x=>x.id===candidate.id))return 'Spouse';
 for(const par of parents){if(parentsOf(par).some(x=>x.id===candidate.id))return gender('Grandfather','Grandmother','Grandparent')}
 for(const par of parents){if(siblingsOf(par).some(x=>x.id===candidate.id))return gender(par.id===anchor.fatherId?'Paternal uncle':'Maternal uncle',par.id===anchor.fatherId?'Paternal aunt':'Maternal aunt','Aunt / uncle')}
 for(const sib of siblings){if(childrenOf(sib).some(x=>x.id===candidate.id)||candidate.fatherId===sib.id||candidate.motherId===sib.id)return gender('Nephew','Niece','Nibling')}
 for(const par of parents){for(const auntUncle of siblingsOf(par)){if(childrenOf(auntUncle).some(x=>x.id===candidate.id)||candidate.fatherId===auntUncle.id||candidate.motherId===auntUncle.id)return 'Cousin'}}
 return candidate.role||'Family member'}
function sortedFamily(p){return uniquePeople([p,...siblingsOf(p)]).sort((a,b)=>{if(a.birth&&b.birth)return b.birth.localeCompare(a.birth);if(a.birth)return -1;if(b.birth)return 1;return (a.order??999)-(b.order??999)})}
function windowThree(list,focus){
 const unique=uniquePeople(list);
 if(!unique.length)return[];
 if(unique.length===1)return [unique[0]];
 let i=unique.findIndex(x=>x.id===focus);if(i<0)i=0;
 if(unique.length===2)return [unique[i===0?1:0],unique[i]];
 return [unique[(i-1+unique.length)%unique.length],unique[i],unique[(i+1)%unique.length]];
}
function renderBandCards(track,shown,focus,band){
 const currentPerson=current();
 track.innerHTML=shown.map((p,idx)=>{
   const active=band!=='parents'&&p.id===focus,src=p.photo||'';
   const slot=band==='siblings'?(shown.length===1?'center':(active?'center':(idx===0?'side-left':'side-right'))):'';
   return `<article class="person-card ${active?'selected':''} ${slot}" data-person="${esc(p.id)}">${src?`<img src="${esc(src)}" alt="${esc(p.name)}" loading="lazy" decoding="async" data-photo="${esc(p.id)}">`:`<div class="placeholder">${esc(initials(p.name))}</div>`}${band==='siblings'&&active?`<button class="person-delete" data-delete="${esc(p.id)}" data-role="${esc(p.role||'family member')}" aria-label="Delete ${esc(p.name)}">×</button>`:""}<div class="card-caption"><div class="person-name">${esc(p.name)}</div><div class="person-role">${esc(relationshipTo(currentPerson,p))}${p.birth?' · '+esc(p.birth.slice(0,4)):''}</div></div><button class="person-edit" data-edit="${esc(p.id)}" aria-label="Edit ${esc(p.name)}">✎</button></article>`;
 }).join('');
 track.querySelectorAll('[data-photo]').forEach(img=>img.addEventListener('click',e=>{e.stopPropagation();const card=img.closest('[data-person]');if(band==='siblings'&&card?.classList.contains('selected'))showPersonDetails(img.dataset.photo);else card?.click()}));
 track.querySelectorAll('[data-person]').forEach(card=>card.addEventListener('click',e=>{if(e.target.closest('[data-edit],[data-delete]'))return;const id=card.dataset.person;if(band==='siblings'&&card.classList.contains('selected')){showPersonDetails(id);return}if(band==='siblings'||band==='parents'||band==='children'){currentId=id;persist();paint()}}));
 track.querySelectorAll('[data-edit]').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();openEditor(btn.dataset.edit)}));
 track.querySelectorAll('[data-delete]').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();confirmDeletePerson(btn.dataset.delete,btn.dataset.role)}));
}
function addBand(track,list,focus,band){
 if(!list.length){track.innerHTML=`<div class="person-card selected"><div class="placeholder">＋</div><div class="card-caption"><div class="person-name">${band==='children'?'No children yet':band==='parents'?'No parents recorded':'Add family member'}</div><div class="person-role">Edit a profile to add</div></div></div>`;return}
 const cleanList=uniquePeople(list);const shown=band==='siblings'?windowThree(cleanList,focus):cleanList;
 renderBandCards(track,shown,focus,band);
 if(band==='siblings'){
   track.style.width='100%';track.style.transform='none';track.style.gap='8px';
 }else{
   track.style.overflowX='auto';track.style.overflowY='hidden';track.style.justifyContent=shown.length>3?'flex-start':'center';track.style.gap='8px';
 }
}
function paintSpouseOverlays(p){
 const wrap=$('spouseOverlays');if(!wrap)return;
 const spouses=spousesOf(p);
 // Keep every spouse portrait inside the fixed center card. Arrange them in a compact
 // row from the card's upper-right corner; if there are many, wrap to a second row.
 wrap.innerHTML=spouses.map((sp,idx)=>{
   const col=idx%3,row=Math.floor(idx/3);
   return `<button type="button" class="spouse-overlay" data-spouse-id="${esc(sp.id)}" aria-label="Open ${esc(sp.name)}'s family tree" title="${esc(sp.name)}" style="--spouse-col:${col};--spouse-row:${row};"><span>${sp.photo?`<img src="${esc(sp.photo)}" alt="${esc(sp.name)}" loading="lazy" decoding="async">`:esc(initials(sp.name))}</span></button>`
 }).join('');
 wrap.querySelectorAll('[data-spouse-id]').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();const id=btn.dataset.spouseId;if(!person(id))return;currentId=id;persist();paint()}));
}
function paint(){
 const p=current();if(!p){if(cloudReady&&!readOnly)showNoFamilyNotice();return;}
 const siblingList=sortedFamily(p),parentList=parentsOf(p),kids=nextGenerationOf(p);
 addBand($('siblingTrack'),siblingList,p.id,'siblings');
 const parentTrack=$('parentTrack');parentTrack.style.justifyContent='center';parentTrack.style.overflowX='hidden';parentTrack.style.overflowY='hidden';addBand(parentTrack,parentList,'','parents');
 addBand($('childrenTrack'),kids,kids[0]?.id,'children');
 paintSpouseOverlays(p);
 if(readOnly)document.querySelectorAll('.person-edit,.person-delete').forEach(x=>x.style.display='none');
 $('parentBand').style.opacity=parentList.length?'0.95':'.28';$('childrenBand').style.opacity=kids.length?'0.95':'.28';
}
function showPersonDetails(personId){const p=person(personId);if(!p)return;const modal=$('personDetails');const years=p.birth?Math.max(0,Math.floor((Date.now()-new Date(p.birth+'T00:00:00').getTime())/31557600000)):null;const spouseNames=spousesOf(p).map(x=>x.name);const childCount=childrenOf(p).length;const fields=[['Relationship',relationshipTo(current(),p)],['Date of birth',p.birth||'Not provided'],['Age',years===null?'Not provided':`${years} years`],['Sex',p.sex||'Not provided'],['Spouses',spouseNames.length?spouseNames.join(', '):'Not recorded'],['Children',String(childCount)]];$('personDetailsTitle').textContent=p.name;$('personDetailsBody').innerHTML=fields.map(([k,v])=>`<div class="detail-row"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('');modal.classList.add('open')}
function showPersonDetails(personId){const p=person(personId);if(!p)return;const modal=$('personDetails');const years=p.birth?Math.max(0,Math.floor((Date.now()-new Date(p.birth+'T00:00:00').getTime())/31557600000)):null;const spouseNames=spousesOf(p).map(x=>x.name);const childCount=childrenOf(p).length;const fields=[['Relationship',relationshipTo(current(),p)],['Date of birth',p.birth||'Not provided'],['Age',years===null?'Not provided':`${years} years`],['Sex',p.sex||'Not provided'],['Spouses',spouseNames.length?spouseNames.join(', '):'Not recorded'],['Children',String(childCount)]];$('personDetailsTitle').textContent=p.name;$('personDetailsBody').innerHTML=fields.map(([k,v])=>`<div class="detail-row"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('');modal.classList.add('open')}
$('closePersonDetails').onclick=()=>$('personDetails').classList.remove('open');$('personDetails').addEventListener('click',e=>{if(e.target===$('personDetails'))$('personDetails').classList.remove('open')});
function showToast(s){const t=$('toast');t.textContent=s;t.classList.add('show');clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>t.classList.remove('show'),1700)}
function horizontal(dir){const list=sortedFamily(current());if(!list.length)return;let i=list.findIndex(x=>x.id===currentId);currentId=list[(i+dir+list.length)%list.length].id;paint()}
function vertical(dir){const p=current();if(dir>0){const par=parentOf(p);if(par){currentId=par.id;persist();paint()}else showToast('No parent profile linked yet')}else{const kids=childrenOf(p);if(kids.length){currentId=kids[0].id;persist();paint()}else showToast('No children recorded for '+p.name)}}
let sx=0,sy=0,gesture=false;const stage=$('stage');stage.addEventListener('touchstart',e=>{if(e.target.closest('#parentTrack')){gesture=false;return}const t=e.changedTouches[0];sx=t.clientX;sy=t.clientY;gesture=true},{passive:true});stage.addEventListener('touchend',e=>{if(!gesture)return;gesture=false;const t=e.changedTouches[0],dx=t.clientX-sx,dy=t.clientY-sy;if(Math.max(Math.abs(dx),Math.abs(dy))<32)return;if(Math.abs(dx)>Math.abs(dy))horizontal(dx<0?1:-1);else vertical(dy<0?-1:1)},{passive:true});
let mouseDown=false;stage.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'){sx=e.clientX;sy=e.clientY;mouseDown=true}});stage.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse'||!mouseDown)return;mouseDown=false;const dx=e.clientX-sx,dy=e.clientY-sy;if(Math.max(Math.abs(dx),Math.abs(dy))<32)return;if(Math.abs(dx)>Math.abs(dy))horizontal(dx<0?1:-1);else vertical(dy<0?-1:1)});
let editingId='';
function openEditor(focusId){if(readOnly){showToast('Sign in to contribute to this family tree');return}editingId=focusId;renderEditor(focusId);document.body.classList.add('editor-open');$('editor').classList.add('open')}
function closeEditorPanel(){$('editor').classList.remove('open');document.body.classList.remove('editor-open')}
function renderEditor(focusId){const p=person(focusId);if(!p)return;$('editorTitle').textContent='Edit '+p.name;$('profileList').innerHTML=`<section class="person-edit-card" data-id="${esc(p.id)}"><h3>${esc(p.role||'Family member')} · ${esc(p.name)}</h3><label>Full name</label><input data-f="name" value="${esc(p.name)}"><div class="two"><div><label>Date of birth</label><input data-f="birth" type="date" value="${esc(p.birth)}"></div><div><label>Sex</label><select data-f="sex"><option value="">Select</option><option value="Female" ${p.sex==='Female'?'selected':''}>Female</option><option value="Male" ${p.sex==='Male'?'selected':''}>Male</option></select></div></div><label>Relationship / profile label</label><input data-f="role" value="${esc(p.role||'Family member')}"><label>Portrait</label><input data-f="photo" type="file" accept="image/*"><div class="note">Use the buttons below to add or link this person's parents, spouse, siblings and children.</div></section>`;$('addParent').textContent='＋ Add parent';$('addSibling').textContent='＋ Add sibling ('+siblingsOf(p).length+')';$('addSpouse').textContent='＋ Add spouse';$('addChild').textContent='＋ Add child ('+childrenOf(p).length+')';$('addGrandparent').textContent='＋ Add grandparent';$('addGreatGrandparent').textContent='＋ Add great-grandparent';$('addGrandchild').textContent='＋ Add grandchild';$('addGreatGrandchild').textContent='＋ Add great-grandchild'}
function familyPersonOptions(selectedId){return people.map(x=>`<option value="${esc(x.id)}" ${x.id===selectedId?'selected':''}>${esc(x.name||'Unnamed')} · ${esc(relationshipTo(current(),x))}</option>`).join('')}
function openQuick(kind){
 const p=person(editingId);if(!p)return;const existing=null;
 $('quickTitle').textContent=kind==='spouse'?'Add spouse':kind==='sibling'?'Add a sibling':kind==='parent'?'Add a parent':kind==='grandparent'?'Add a grandparent':kind==='greatgrandparent'?'Add a great-grandparent':kind==='grandchild'?'Add a grandchild':kind==='greatgrandchild'?'Add a great-grandchild':'Add a child';
 const targetSelector=(id,label,selected)=>`<label>${label}</label><select id="${id}" required>${familyPersonOptions(selected)}</select>`;
 $('quickFields').innerHTML=`${kind==='child'?targetSelector('qChildParent','Whose child are you adding?',p.id)+`<label>Second parent (optional)</label><select id="qChildOtherParent"><option value="">Not recorded</option>${people.filter(x=>x.id!==p.id).map(x=>`<option value="${esc(x.id)}">${esc(x.name||'Unnamed')} · ${esc(x.role||'Family member')}</option>`).join('')}</select>`:''}${kind==='spouse'?targetSelector('qSpouseOf','Whose spouse are you adding?',p.id):''}${['parent','grandparent','greatgrandparent'].includes(kind)?'<label>Parent type</label><select id="qParentType"><option value="father">Father / grandfather</option><option value="mother">Mother / grandmother</option></select>':''}${['grandparent','greatgrandparent'].includes(kind)?'<label>Connect through</label><select id="qThrough"></select>':''}${['grandchild','greatgrandchild'].includes(kind)?'<label>Connect through</label><select id="qThrough"></select>':''}<label>Full name</label><input id="qName" placeholder="Enter full name" value="${esc(existing?.name||'')}"><div class="two"><div><label>Date of birth</label><input id="qBirth" type="date" value="${esc(existing?.birth||'')}"></div><div><label>Sex</label><select id="qSex"><option value="">Select</option><option value="Female">Female</option><option value="Male">Male</option></select></div></div><label>Photo</label><input id="qPhoto" type="file" accept="image/*"><div class="note">${kind==='spouse'?'Select the family member whose spouse you are adding.':kind==='child'?'Select the exact parent. The child will be linked under that person, not automatically under your own profile.':kind==='sibling'?'This person will appear beside '+esc(p.name)+' in the same generation.':kind==='parent'?'This person will be linked as a parent of '+esc(p.name)+'.':kind==='grandparent'?'This person will be linked as a parent of the selected parent.':kind==='greatgrandparent'?'This person will be linked as a parent of the selected grandparent.':kind==='grandchild'?'This person will be linked as a child of the selected child.':kind==='greatgrandchild'?'This person will be linked as a child of the selected grandchild.':'Add a family member.'}</div>`;
 if(kind==='child'){const applySuggestedSecondParent=()=>{const selectedTarget=person($('qChildParent').value);const spouse=spouseOf(selectedTarget);$('qChildOtherParent').value=spouse&&spouse.id!==selectedTarget.id&&((selectedTarget.sex==='Male'&&spouse.sex==='Female')||(selectedTarget.sex==='Female'&&spouse.sex==='Male'))?spouse.id:''};applySuggestedSecondParent();$('qChildParent').addEventListener('change',applySuggestedSecondParent)}
 if(['grandparent','greatgrandparent'].includes(kind)){
  const direct=parentsOf(p);const options=kind==='grandparent'?direct:direct.flatMap(par=>parentsOf(par));
  $('qThrough').innerHTML=options.map(x=>`<option value="${esc(x.id)}">${esc(x.name)} (${esc(x.role||'parent')})</option>`).join('');
  if(!options.length){showToast(kind==='grandparent'?'Add a parent first':'Add a grandparent first');return}
 }
 if(['grandchild','greatgrandchild'].includes(kind)){
  const first=childrenOf(p),options=kind==='grandchild'?first:first.flatMap(x=>childrenOf(x));
  $('qThrough').innerHTML=options.map(x=>`<option value="${esc(x.id)}">${esc(x.name)} (${esc(x.role||'family member')})</option>`).join('');
  if(!options.length){showToast(kind==='grandchild'?'Add a child first':'Add a grandchild first');return}
 }
 $('quickModal').dataset.kind=kind;let quickX=$('quickModal').querySelector('.ft-quick-x');if(!quickX){quickX=document.createElement('button');quickX.type='button';quickX.className='ft-quick-x';quickX.textContent='×';quickX.setAttribute('aria-label','Close');quickX.style.cssText='position:sticky;top:0;float:right;width:40px;height:40px;border-radius:50%;border:1px solid #d9bd83;background:#10251a;color:#f5e7c7;font-size:27px;z-index:5';quickX.onclick=()=>$('quickModal').classList.remove('open');$('quickModal').prepend(quickX)}$('quickModal').classList.add('open')
}
$('addParent').onclick=()=>openQuick('parent');$('addSibling').onclick=()=>openQuick('sibling');$('addSpouse').onclick=()=>openQuick('spouse');$('addChild').onclick=()=>openQuick('child');$('addGrandparent').onclick=()=>openQuick('grandparent');$('addGreatGrandparent').onclick=()=>openQuick('greatgrandparent');$('addGrandchild').onclick=()=>openQuick('grandchild');$('addGreatGrandchild').onclick=()=>openQuick('greatgrandchild');$('quickCancel').onclick=()=>$('quickModal').classList.remove('open');
$('quickSave').onclick=async()=>{
 const p=person(editingId),name=$('qName').value.trim(),kind=$('quickModal').dataset.kind;
 if(!p||!name){showToast('Please enter a name');return}
 const labels={parent:'parent',sibling:'sibling',spouse:'spouse',child:'child',grandparent:'grandparent',greatgrandparent:'great-grandparent',grandchild:'grandchild',greatgrandchild:'great-grandchild'};
 if(!window.confirm(`Are you sure you want to add ${name} as ${labels[kind]||'a family member'}?`))return;
 const btn=$('quickSave'),before=JSON.stringify(people);btn.disabled=true;btn.textContent='Saving…';
 try{
  const file=$('qPhoto').files[0],photo=file?await imageData(file):'',birth=$('qBirth').value,sex=$('qSex').value;
  let createdPerson=null;
  const makePerson=(role,extra={})=>({id:'person-'+Date.now()+'-'+Math.random().toString(36).slice(2,7),name,role,photo,birth,sex,order:people.length,fatherId:'',motherId:'',parentIds:[],spouseId:'',spouseIds:[],childrenIds:[],siblingIds:[],...extra});
  if(kind==='sibling'){
    const existingParents=parentsOf(p),parentIds=existingParents.map(x=>x.id);
    const sib=makePerson('Sibling',{fatherId:p.fatherId||'',motherId:p.motherId||'',parentIds,siblingIds:[p.id],order:(Number.isFinite(Number(p.order))?Number(p.order)+0.5:people.length)});
    people.push(sib);createdPerson=sib;
    // Keep the sibling relationship symmetric and connect the new sibling to
    // every existing sibling, not only the profile that opened the editor.
    for(const member of people){
      if(member.id===sib.id)continue;
      const shared=existingParents.length>0 && parentsOf(member).some(par=>parentIds.includes(par.id));
      if(member.id===p.id||shared){
        member.siblingIds=[...new Set([...(member.siblingIds||[]),sib.id])];
        sib.siblingIds=[...new Set([...(sib.siblingIds||[]),member.id])];
      }
    }
    for(const parent of existingParents)parent.childrenIds=[...new Set([...(parent.childrenIds||[]),sib.id])];
  }else if(kind==='spouse'){
    const target=person($('qSpouseOf')?.value);if(!target)throw new Error('Select whose spouse you are adding');
    const sp=makePerson('Spouse',{spouseId:target.id,spouseIds:[target.id]});people.push(sp);
    target.spouseIds=[...new Set([...(target.spouseIds||(target.spouseId?[target.spouseId]:[])),sp.id])];
    if(!target.spouseId)target.spouseId=sp.id;
    spouseSelections[target.id]=sp.id;activeSpouseId=sp.id;createdPerson=sp;
  }else if(['parent','grandparent','greatgrandparent'].includes(kind)){
    const parentType=$('qParentType').value,isMother=parentType==='mother';let child=p;
    if(kind!=='parent')child=person($('qThrough').value);if(!child)throw new Error('Choose a valid family member');
    const key=isMother?'motherId':'fatherId';if(child[key]&&person(child[key]))throw new Error('That parent is already linked. Edit the existing profile.');
    const role=kind==='parent'?(isMother?'Mother':'Father'):kind==='grandparent'?(isMother?'Grandmother':'Grandfather'):(isMother?'Great-grandmother':'Great-grandfather');
    const ancestor=makePerson(role,{childrenIds:[child.id]});people.push(ancestor);child[key]=ancestor.id;child.parentIds=[...new Set([...(child.parentIds||[]),ancestor.id])];createdPerson=ancestor;
    const other=person(isMother?child.fatherId:child.motherId);if(other){ancestor.spouseId=other.id;ancestor.spouseIds=[other.id];other.spouseId=ancestor.id;other.spouseIds=[...new Set([...(other.spouseIds||[]),ancestor.id])];other.childrenIds=[...new Set([...(other.childrenIds||[]),child.id])]}
  }else if(kind==='child'){
    const target=person($('qChildParent')?.value);if(!target)throw new Error('Select whose child you are adding');
    const otherId=$('qChildOtherParent')?.value||'',other=otherId?person(otherId):null;
    if(other&&other.id===target.id)throw new Error('The second parent must be a different profile');
    if(other&&['Male','Female'].includes(target.sex)&&['Male','Female'].includes(other.sex)&&other.sex===target.sex)
      throw new Error('The two recorded parents cannot both have the same parent sex. Check their profiles.');
    const parentIds=[target.id,...(other?[other.id]:[])];
    const fatherId=target.sex==='Male'?target.id:(other?.sex==='Male'?other.id:'');
    const motherId=target.sex==='Female'?target.id:(other?.sex==='Female'?other.id:'');
    const child=makePerson('Child',{fatherId,motherId,parentIds,childrenIds:[]});people.push(child);createdPerson=child;
    target.childrenIds=[...new Set([...(target.childrenIds||[]),child.id])];
    if(other)other.childrenIds=[...new Set([...(other.childrenIds||[]),child.id])];
  }else if(kind==='grandchild'||kind==='greatgrandchild'){
    const parent=person($('qThrough').value);if(!parent)throw new Error('Choose a valid family member');
    const child=makePerson(kind==='grandchild'?'Grandchild':'Great-grandchild',{fatherId:parent.sex==='Male'?parent.id:'',motherId:parent.sex==='Female'?parent.id:'',parentIds:[parent.id]});people.push(child);createdPerson=child;parent.childrenIds=[...new Set([...(parent.childrenIds||[]),child.id])];
    for(const member of people){if(member.id!==child.id&&member.id!==parent.id&&parentsOf(member).some(par=>par.id===parent.id)){member.siblingIds=[...new Set([...(member.siblingIds||[]),child.id])];child.siblingIds=[...new Set([...(child.siblingIds||[]),member.id])];}}
  }else throw new Error('Unknown family relationship action');
  persist();const committed=await commitFamilyChange();
  if(!committed){people=JSON.parse(before);persist();return}
  $('quickModal').classList.remove('open');
  if(kind==='spouse'){const target=person($('qSpouseOf')?.value);currentId=target?.id||p.id}else currentId=p.id;
  editingId='';closeEditorPanel();$('ftEmptyNetwork')?.style.setProperty('display','none');hideAuth();$('stage').style.display='';$('ftControls').style.display='grid';paint();
  showToast(kind==='spouse'?'Spouse added':kind==='sibling'?'Sibling added':kind.includes('grand')?'Family generation added':kind==='parent'?'Parent added':'Child added');
 }catch(e){people=JSON.parse(before);persist();showToast(e?.message||'Could not add this family member. Please retry.');console.error('Family relationship save failed:',e)}
 finally{btn.disabled=false;btn.textContent='Add'}
};
async function confirmDeletePerson(personId,relationshipLabel){
  const target=person(personId);if(!target){showToast('This family member could not be found');return}
  if(!cloudReady||!networkId||readOnly){showToast('Deletion is unavailable until the family cloud is connected.');return}
  const label=relationshipTo(current(),target)||target.role||relationshipLabel||'family member';
  const targetIsOwner=String(target.linked_user_id||'')===String(networkOwnerId||'') || (target.role==='You'&&String(currentUser?.id||'')===String(networkOwnerId||''));
  if(targetIsOwner&&people.length>1){showToast('The family network creator must be the last profile deleted. Delete the other family profiles first.');return}
  const action=isNetworkOwner?'permanently delete':'request deletion of';
  if(!window.confirm(`${action} ${target.name} (${label}) from this family network? ${isNetworkOwner?'This removes the family profile and its family links.':'The network creator must approve this deletion first.'} Their Shamloko account will not be deleted.`))return;
  try{
    const {data,error}=await db.rpc('ft_v2_request_person_deletion',{p_network_id:networkId,p_person_local_id:target.id,p_person_name:target.name,p_requester_name:currentUser?.user_metadata?.full_name||currentUser?.email?.split('@')[0]||'Family member'});
    if(error)throw error;
    if(data?.status==='deleted'){
      await reloadNetworkAfterDeletion(`${target.name} deleted from the family tree`);
    }else if(data?.status==='pending'){
      showToast(`Deletion request sent to the family network creator`);
    }else throw new Error(data?.message||'The deletion request was not accepted.');
  }catch(e){showToast('Could not process deletion: '+(e?.message||String(e)));console.error('Family Tree deletion failed:',e)}
}
async function reloadNetworkAfterDeletion(message){
  const {data,error}=await db.from('ft_networks_v2').select('id,data,owner_id,name').eq('id',networkId).maybeSingle();
  if(error)throw error;if(!data)throw new Error('The family network could not be reloaded after deletion.');
  people=Array.isArray(data.data)?data.data:[];networkOwnerId=data.owner_id;isNetworkOwner=String(networkOwnerId)===String(currentUser?.id);
  if(!people.some(x=>x.id===currentId))currentId=people.find(x=>String(x.linked_user_id||'')===String(currentUser?.id))?.id||people[0]?.id||'';
  persist();if(people.length)paint();else showNoFamilyNotice();showToast(message);
}
$('save').onclick=async()=>{
  const p=person(editingId),card=$('profileList').querySelector('.person-edit-card');
  if(!p||!card)return;
  const value=key=>card.querySelector(`[data-f="${key}"]`)?.value??'';
  const name=value('name').trim();if(!name){showToast('Please enter a name');return}
  if(!window.confirm(`Save the changes to ${name}'s profile?`))return;
  const before=JSON.stringify(people),btn=$('save');btn.disabled=true;btn.textContent='Saving…';
  try{
    p.name=name;p.birth=value('birth');p.sex=value('sex');p.role=value('role').trim()||p.role||'Family member';
    const photoFile=card.querySelector('[data-f="photo"]')?.files?.[0];if(photoFile)p.photo=await imageData(photoFile);
    persist();const committed=await commitFamilyChange();
    if(!committed){people=JSON.parse(before);persist();return}
    currentId=p.id;editingId='';closeEditorPanel();paint();showToast('Changes saved to the family network');
  }catch(e){people=JSON.parse(before);persist();showToast('Could not save profile: '+(e?.message||String(e)));console.error('Family profile save failed:',e)}
  finally{btn.disabled=false;btn.textContent='Save changes'}
};
$('closeEditor').onclick=closeEditorPanel;
function imageData(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>{const img=new Image();img.onload=()=>{const c=document.createElement('canvas'),scale=Math.min(1,1100/Math.max(img.width,img.height));c.width=img.width*scale;c.height=img.height*scale;c.getContext('2d').drawImage(img,0,0,c.width,c.height);resolve(c.toDataURL('image/jpeg',.82))};img.onerror=reject;img.src=r.result};r.onerror=reject;r.readAsDataURL(file)})}
$('closeEditor').onclick=closeEditorPanel;

// Simple four-button bottom navigation; keeps the Version 7 family stage intact.
const controls=document.createElement('nav');controls.id='ftControls';controls.innerHTML='<button id="ftAboutBtn"><span>ⓘ</span><small>About</small></button><button id="ftProfileBtn"><span>♙</span><small>Profile</small></button><button id="ftInviteBtnNav"><span>↗</span><small>Invite</small></button><button id="ftSignOutBtn"><span>⇥</span><small>Log out</small></button>';
document.body.appendChild(controls);
const profilePanel=document.createElement('div');profilePanel.id='ftProfilePanel';profilePanel.innerHTML='<div class="ft-profile-page"><button type="button" id="ftProfileX" class="ft-screen-x" aria-label="Close">×</button><header class="ft-profile-header"><button id="ftProfileClose" class="ft-profile-back" aria-label="Back">‹</button><div><small>SHAMLOKO · FAMILY TREE</small><h2>Profile &amp; family controls</h2></div></header><main id="ftProfileInfo" class="ft-profile-content"></main></div>';
document.body.appendChild(profilePanel);
$('ftProfileX').onclick=()=>$('ftProfilePanel').classList.remove('open');
const aboutPanel=document.createElement('div');aboutPanel.id='ftAboutPanel';aboutPanel.innerHTML='<div class="ft-panel-card"><button id="ftAboutClose" class="ft-close">×</button><h2>About Family Tree</h2><p>Family Tree by Shamloko helps families build, view and contribute to a shared family network.</p><p>Family members can view an invitation link without an account. To edit or contribute, they must sign in with a Shamloko account.</p><p class="ft-muted">Only basic profile information is displayed. Never add NRC numbers, passwords or other sensitive identity details to family profiles.</p></div>';
document.body.appendChild(aboutPanel);
const authPanel=document.createElement('div');authPanel.id='ftAuthPanel';document.body.appendChild(authPanel);
function showAuth(message=''){authPanel.innerHTML=`<button type="button" id="ftAuthClose" class="ft-screen-x" aria-label="Close">×</button><div class="ft-auth-card"><div class="ft-brand">Family Tree <span>· Shamloko</span></div><h2 id="ftAuthTitle">Continue with Shamloko</h2><p class="ft-muted">Use the same account you use on iShamloco. You do not need a separate Family Tree account.</p><div id="ftInviteNotice"></div><div id="ftFullNameWrap"><label>Full name</label><input id="ftFullName" autocomplete="name" placeholder="Your full name"></div><label>Email address</label><input id="ftEmail" type="email" autocomplete="email" placeholder="you@example.com"><label>Password</label><input id="ftPassword" type="password" autocomplete="current-password" placeholder="At least 6 characters"><label class="ft-remember"><input id="ftRemember" type="checkbox" checked> Keep me signed in</label><button id="ftLogin">Sign in with Shamloko</button><button id="ftSignup" class="ft-secondary">Create Shamloko account</button><div id="ftAuthMessage" class="ft-muted">${esc(message)}</div></div>`;
 authPanel.querySelector('#ftAuthClose').onclick=()=>{if(history.length>1){history.back();return}location.href='https://kingamaka.github.io/Shamloko/index.html'};
 const nameWrap=authPanel.querySelector('#ftFullNameWrap');nameWrap.style.display='none';
 authPanel.querySelector('#ftSignup').onclick=async()=>{const name=authPanel.querySelector('#ftFullName').value.trim(),email=authPanel.querySelector('#ftEmail').value.trim(),password=authPanel.querySelector('#ftPassword').value;const msg=authPanel.querySelector('#ftAuthMessage');if(!name||!email||password.length<6){msg.textContent='Enter your full name, email and a password of at least 6 characters.';return}localStorage.setItem('shamloko_remember',authPanel.querySelector('#ftRemember').checked?'1':'0');localStorage.setItem('ft_new_signup_pending','1');const {data,error}=await db.auth.signUp({email,password,options:{data:{full_name:name,name}}});if(error){localStorage.removeItem('ft_new_signup_pending');const duplicate=/already (been )?registered|already exists|user already/i.test(error.message||'');msg.textContent=duplicate?'This email already has a Shamloko account. Your family invitation is still saved. Use “Sign in with Shamloko” below with this email and its existing password; after sign-in, we will return you to the invited family.':error.message;authPanel.querySelector('#ftLogin').textContent='Sign in and open invited family';return}if(!data.session){msg.textContent='Account created. If email confirmation is required, confirm it, then reopen this same invitation link and sign in. Your invitation link has not been changed.';return}currentUser=data.user;await enterFamily(name)};
 authPanel.querySelector('#ftLogin').onclick=async()=>{const email=authPanel.querySelector('#ftEmail').value.trim(),password=authPanel.querySelector('#ftPassword').value,msg=authPanel.querySelector('#ftAuthMessage');if(!email||!password){msg.textContent='Enter your email and password.';return}localStorage.setItem('shamloko_remember',authPanel.querySelector('#ftRemember').checked?'1':'0');const {data,error}=await db.auth.signInWithPassword({email,password});if(error){msg.textContent=error.message;return}currentUser=data.user;const typedName=authPanel.querySelector('#ftFullName').value.trim();const fullName=typedName||data.user.user_metadata?.full_name||data.user.user_metadata?.name||email.split('@')[0];if(typedName){await db.auth.updateUser({data:{full_name:typedName,name:typedName}})}await enterFamily(fullName)};
 authPanel.querySelector('#ftFullNameWrap').style.display='block';
 if(inviteToken){authPanel.querySelector('#ftInviteNotice').innerHTML='<div class="ft-invite-note">You have been invited to view a family tree. Sign in or create an account to contribute.</div>';}
 authPanel.style.display='flex';}
function hideAuth(){authPanel.style.display='none'}
function showReadOnlyBanner(){authPanel.style.display='none';controls.innerHTML='<button id="ftAboutBtn"><span>ⓘ</span><small>About</small></button><button id="ftJoinBtn"><span>＋</span><small>Join</small></button>';document.getElementById('ftAboutBtn').onclick=()=>aboutPanel.classList.add('open');document.getElementById('ftJoinBtn').onclick=()=>showAuth();const bar=document.createElement('div');bar.id='ftReadOnlyBar';bar.innerHTML=`<span>Viewing a shared family tree · ${esc(person(invitePersonId)?.name||'You have been invited')} has been invited to claim this profile</span><button id="ftJoinFromView">Sign in to claim profile</button>`;document.body.appendChild(bar);$('ftJoinFromView').onclick=()=>showAuth()}
async function showProfile(){
  profilePanel.classList.add('open');
  const info=$('ftProfileInfo');info.innerHTML='<div class="ft-profile-loading">Loading account and family controls…</div>';
  try{
    if(networkId){const {data:n,error}=await db.from('ft_networks_v2').select('owner_id,name').eq('id',networkId).maybeSingle();if(error)throw error;if(n){networkOwnerId=n.owner_id;isNetworkOwner=String(n.owner_id)===String(currentUser?.id)}}
    const p=people.find(x=>String(x.linked_user_id||'')===String(currentUser?.id))||people.find(x=>x.role==='You')||current();
    let requests=[];
    if(isNetworkOwner&&networkId){const {data,error}=await db.rpc('ft_v2_list_delete_requests',{p_network_id:networkId});if(error)throw error;requests=Array.isArray(data)?data:(Array.isArray(data?.requests)?data.requests:[])}
    const detail=p?`<section class="ft-profile-card"><div class="ft-profile-section-title">MY FAMILY PROFILE</div><div class="ft-profile-person">${p.photo?`<img src="${esc(p.photo)}" alt="">`:`<span>${esc(initials(p.name))}</span>`}<div><strong>${esc(p.name||'Unnamed')}</strong><small>${esc(p.role||'Family member')}</small></div></div><div class="ft-profile-detail-grid"><div><small>Date of birth</small><b>${esc(p.birth||'Not provided')}</b></div><div><small>Sex</small><b>${esc(p.sex||'Not provided')}</b></div><div><small>Profile ID</small><b>${esc(p.id)}</b></div></div><button class="ft-profile-action" id="ftEditMyProfile">Edit my family profile</button></section>`:'<section class="ft-profile-card"><div class="ft-profile-section-title">MY FAMILY PROFILE</div><p>No family profile exists yet. Create a family network to get started.</p></section>';
    const account=`<section class="ft-profile-card"><div class="ft-profile-section-title">SHAMLOKO ACCOUNT</div><h3>${esc(currentUser?.user_metadata?.full_name||currentUser?.user_metadata?.name||currentUser?.email?.split('@')[0]||'Shamloko account')}</h3><p>${esc(currentUser?.email||'Email unavailable')}</p><p class="ft-profile-muted">Cloud: <b>${esc(cloudReady&&networkId?cloudStatus:'Not confirmed')}</b></p><p class="ft-profile-muted">Network role: <b>${isNetworkOwner?'Creator / owner':'Family editor'}</b></p><p class="ft-profile-muted">Network ID: ${esc(networkId||'Not loaded')}</p></section>`;
    let approvals='';
    if(isNetworkOwner){approvals=`<section class="ft-profile-card"><div class="ft-profile-section-title">DELETION APPROVALS</div><p class="ft-profile-muted">Only profile deletions require your approval. Names, dates of birth and other ordinary edits do not.</p><div id="ftDeletionRequests">${requests.length?requests.map(r=>`<article class="ft-delete-request"><div><strong>${esc(r.person_name||'Family profile')}</strong><small>Requested by ${esc(r.requester_name||'Family member')} · ${esc(r.created_at?new Date(r.created_at).toLocaleString(): 'Recently')}</small></div><div class="ft-request-actions"><button data-approve-delete="${esc(r.id)}">Approve</button><button class="ft-request-reject" data-reject-delete="${esc(r.id)}">Decline</button></div></article>`).join(''):'<div class="ft-no-requests">No deletion requests are waiting for your approval.</div>'}</div></section>`}
    info.innerHTML=account+detail+approvals+`<section class="ft-profile-card"><div class="ft-profile-section-title">FAMILY NETWORK</div><p>${esc(people.length)} profile${people.length===1?'':'s'} in this network.</p><button id="ftProfileInviteBtn" class="ft-profile-action">Invite a family member</button><button id="ftProfileLogout" class="ft-profile-secondary">Log out</button></section>`;
    $('ftEditMyProfile')?.addEventListener('click',()=>{profilePanel.classList.remove('open');if(p)openEditor(p.id)});
    $('ftProfileInviteBtn')?.addEventListener('click',()=>createFamilyInvite());
    $('ftProfileLogout').onclick=async()=>{if(cloudChannel)await db.removeChannel(cloudChannel);if(cloudPollTimer)clearInterval(cloudPollTimer);await db.auth.signOut();localStorage.removeItem('shamlokoFamilyCurrentId');location.href=location.pathname};
    info.querySelectorAll('[data-approve-delete]').forEach(b=>b.onclick=()=>reviewDeletion(b.dataset.approveDelete,true));
    info.querySelectorAll('[data-reject-delete]').forEach(b=>b.onclick=()=>reviewDeletion(b.dataset.rejectDelete,false));
  }catch(e){info.innerHTML=`<section class="ft-profile-card"><h3>Could not load profile controls</h3><p>${esc(e?.message||String(e))}</p><button id="ftProfileRetry">Retry</button></section>`;$('ftProfileRetry').onclick=showProfile}
}
async function reviewDeletion(requestId,approve){
  const action=approve?'approve':'decline';if(!window.confirm(`${approve?'Approve':'Decline'} this profile deletion request?`))return;
  try{const {data,error}=await db.rpc('ft_v2_review_delete_request',{p_request_id:requestId,p_approve:approve});if(error)throw error;if(approve){await reloadNetworkAfterDeletion('Deletion approved and profile removed.')}else{showToast('Deletion request declined.');}await showProfile();}
  catch(e){showToast('Could not '+action+' deletion: '+(e?.message||String(e)))}
}
function showNoFamilyNotice(){
  // Cloud is authoritative. Never resurrect deleted profiles from localStorage.
  const panel=$('ftEmptyNetwork');
  if(!Array.isArray(people)||!people.length){
    try{localStorage.removeItem('shamlokoFamilyCircular');localStorage.removeItem('shamlokoFamilyCurrentId')}catch{}
    currentId='';
    if(cloudReady||networkId||isNetworkOwner){showLanding();return}
    if(panel)panel.style.display='none';
    $('stage').style.display='';
    $('ftControls').style.display='grid';
    showToast('No family profiles are currently available to display.');
    return;
  }
  if(panel)panel.style.display='none';
  $('stage').style.display='';
  $('ftControls').style.display='grid';
  const savedId=localStorage.getItem('shamlokoFamilyCurrentId');
  currentId=(savedId&&people.some(x=>x.id===savedId))?savedId:(people.find(x=>String(x.linked_user_id||'')===String(currentUser?.id||''))?.id||people.find(x=>x.role==='You')?.id||people[0].id);
  paint();
}

function showLanding(){
  $('stage').style.display='none';$('editor').classList.remove('open');$('landing').style.display='none';
  let panel=$('ftEmptyNetwork');if(!panel){panel=document.createElement('section');panel.id='ftEmptyNetwork';panel.innerHTML='<button type="button" id="ftEmptyClose" class="ft-screen-x" aria-label="Close">×</button><div class="ft-empty-card"><div class="ft-empty-emblem">✧</div><p class="ft-empty-kicker">YOUR FAMILY · YOUR STORY</p><h1>Create a family network</h1><p class="ft-empty-copy">Your family tree is ready for a fresh beginning. Create the first profile to start building your family network.</p><label for="ftNewNetworkName">Your full name</label><input id="ftNewNetworkName" autocomplete="name" placeholder="Enter your name"><label for="ftNewNetworkBirth">Date of birth</label><input id="ftNewNetworkBirth" type="date"><label for="ftNewNetworkSex">Sex</label><select id="ftNewNetworkSex"><option value="">Select</option><option>Female</option><option>Male</option></select><button id="ftCreateNetworkNow">Create family network</button><p id="ftEmptyMessage" class="ft-empty-message"></p></div>';document.body.appendChild(panel)}
  panel.style.display='grid';$('ftControls').style.display='none';$('ftEmptyClose').onclick=()=>{
    // Closing this recovery/creation panel must never sign the user out or destroy
    // the existing session. Restore any known family data immediately.
    let cached=[];try{cached=JSON.parse(localStorage.getItem('shamlokoFamilyCircular')||'[]')}catch{}
    if((Array.isArray(people)&&people.length)||(Array.isArray(cached)&&cached.length)){
      if(!people.length)people=cached;
      panel.style.display='none';$('stage').style.display='';$('ftControls').style.display='grid';
      currentId=currentId&&person(currentId)?currentId:(people.find(x=>String(x.linked_user_id||'')===String(currentUser?.id||''))?.id||people.find(x=>x.role==='You')?.id||people[0]?.id||'');
      paint();return;
    }
    panel.style.display='none';$('stage').style.display='';$('ftControls').style.display='grid';
    showToast('No family profiles are currently available to display.');
  };
  $('ftCreateNetworkNow').onclick=async()=>{
    if(!isNetworkOwner){$('ftEmptyMessage').textContent='Only the family network creator can start this network again.';return}
    const name=$('ftNewNetworkName').value.trim();if(!name){$('ftEmptyMessage').textContent='Please enter your full name.';return}
    const profile={id:'person-'+currentUser.id+'-'+Date.now(),name,role:'You',photo:'',birth:$('ftNewNetworkBirth').value,sex:$('ftNewNetworkSex').value,order:0,fatherId:'',motherId:'',spouseId:'',spouseIds:[],childrenIds:[],siblingIds:[],linked_user_id:currentUser.id};
    const btn=$('ftCreateNetworkNow');btn.disabled=true;btn.textContent='Creating…';
    try{
      if(!networkId){
        const {data:newId,error}=await db.rpc('ft_v2_create_network',{p_name:name+"'s Family",p_data:[profile]});if(error)throw error;
        networkId=newId;networkOwnerId=currentUser.id;isNetworkOwner=true;people=[profile];
        const {data:verified,error:verifyError}=await db.from('ft_networks_v2').select('id,owner_id,data').eq('id',networkId).maybeSingle();if(verifyError||!verified)throw new Error(verifyError?.message||'The new family network could not be verified.');
        people=Array.isArray(verified.data)?verified.data:[profile];cloudReady=true;cloudStatus='Connected and verified — saved to Supabase';lastCommittedSnapshot=JSON.stringify(people);startRealtimeSync();
      }else{
        people=[profile];currentId=profile.id;const ok=await commitFamilyChange();if(!ok)throw new Error('Supabase did not confirm the new family profile.');
      }
      currentId=people[0]?.id||profile.id;panel.style.display='none';$('stage').style.display='';$('ftControls').style.display='grid';persist();paint();showToast('Your family network has been created.');
    }catch(e){people=[];currentId='';$('ftEmptyMessage').textContent=e?.message||String(e);btn.disabled=false;btn.textContent='Create family network'}
  };
  if(!isNetworkOwner){$('ftNewNetworkName').disabled=true;$('ftNewNetworkBirth').disabled=true;$('ftNewNetworkSex').disabled=true;$('ftCreateNetworkNow').style.display='none';$('ftEmptyMessage').textContent='The family network is empty. Only its creator can start it again.'}
}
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
$('ftAboutBtn').onclick=()=>aboutPanel.classList.add('open');$('ftAboutClose').onclick=()=>aboutPanel.classList.remove('open');$('ftProfileBtn').onclick=showProfile;$('ftProfileClose').onclick=()=>profilePanel.classList.remove('open');$('ftInviteBtnNav').onclick=createFamilyInvite;$('ftSignOutBtn').onclick=async()=>{if(cloudChannel){await db.removeChannel(cloudChannel);cloudChannel=null;}if(cloudPollTimer){clearInterval(cloudPollTimer);cloudPollTimer=null;}await db.auth.signOut();localStorage.removeItem('shamlokoFamilyCurrentId');location.href=location.pathname};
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
    // Keep looking: older network owners may have no backfilled membership row.
    resolverError=resolverError||e;
  }
  try{
    const {data,error}=await db.from('ft_networks_v2')
      .select('id').eq('owner_id',currentUser.id).limit(1).maybeSingle();
    if(error)throw error;
    if(data?.id)return data.id;
  }catch(e){
    resolverError=resolverError||e;
  }
  if(resolverError)throw new Error('Could not resolve your family network. Existing owner and membership records were checked. '+(resolverError.message||String(resolverError)));
  return null;
}
async function enterFamily(fullName,options={}){
  const pendingSignup=localStorage.getItem('ft_new_signup_pending')==='1';
  const isNewSignup=options.isNewSignup===true||pendingSignup;
  if(isNewSignup)localStorage.removeItem('ft_new_signup_pending');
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
    const {data:invitedNetwork,error:networkMetaError}=await db.from('ft_networks_v2').select('owner_id').eq('id',networkId).maybeSingle();
    if(networkMetaError||!invitedNetwork){showAuth('Your invitation was accepted, but the family creator details could not be loaded. '+(networkMetaError?.message||''));return}
    networkOwnerId=invitedNetwork.owner_id;isNetworkOwner=String(networkOwnerId)===String(currentUser.id);
    currentId=inviteData.person_local_id||people.find(x=>String(x.linked_user_id||'')===String(currentUser.id))?.id||inviteData.landing_person_local_id||people.find(x=>x.role==='You')?.id||people[0]?.id||'';
    history.replaceState({},'',location.pathname);
    inviteToken='';
    cloudReady=true;cloudStatus='Connected — syncing';startRealtimeSync();persist();if(people.length)paint();else showNoFamilyNotice();return;
  }
  let q;
  if(!networkId){
    try{networkId=await resolveMyNetworkId();}
    catch(e){showAuth('Cloud connection could not be established: '+e.message);return}
  }
  if(networkId){
    q=await db.from('ft_networks_v2').select('id,data,owner_id,name').eq('id',networkId).maybeSingle();
    if(q.error){showAuth('Your family network was found, but Supabase would not load it: '+q.error.message);return}
    if(!q.data){showAuth('Your Shamloko account is listed as a family member, but the family network is not readable. No new tree was created, to protect your existing family data. Run the cloud repair SQL and sign in again.');return}
    people=Array.isArray(q.data.data)?q.data.data:[];networkOwnerId=q.data.owner_id;isNetworkOwner=String(networkOwnerId)===String(currentUser.id);
    if(!people.length){try{localStorage.removeItem('shamlokoFamilyCircular');localStorage.removeItem('shamlokoFamilyCurrentId')}catch{}}
  }else{
    // First cloud connection: import existing local data if present. A genuinely
    // new account is shown the Create a family network screen instead of an empty tree.
    let local=[];try{local=JSON.parse(localStorage.getItem('shamlokoFamilyCircular')||'[]')}catch{}
    const usable=Array.isArray(local)&&local.length>0;
    if(!usable){
      people=[];networkId=null;networkOwnerId=currentUser.id;isNetworkOwner=true;cloudReady=false;
      if(isNewSignup)showLanding();
      else showNoFamilyNotice();
      return;
    }
    people=local;
    const owner=people.find(x=>String(x.linked_user_id||'')===String(currentUser.id))||people.find(x=>x.role==='You')||people[0];
    if(owner){owner.linked_user_id=currentUser.id;owner.role='You';}
    const {data:newNetwork,error}=await db.rpc('ft_v2_create_network',{p_name:(fullName||'My')+"'s Family",p_data:people});
    if(error){showAuth('Could not move this device family tree into Supabase: '+error.message);return}
    networkId=newNetwork;
    const {data:created,error:verifyError}=await db.from('ft_networks_v2').select('id,data,owner_id,name').eq('id',networkId).maybeSingle();
    if(verifyError||!created){showAuth('Supabase created a family network, but the app could not verify it. Your local data has been kept. '+(verifyError?.message||''));return}
    people=Array.isArray(created.data)?created.data:people;networkOwnerId=created.owner_id;isNetworkOwner=String(networkOwnerId)===String(currentUser.id);
  }
  // Verify the signed-in account can actually write before enabling delete/edit.
  const {error:writeCheckError}=await db.rpc('ft_v2_save_network',{p_network_id:networkId,p_data:people});
  if(writeCheckError){showAuth('Your family tree loaded, but cloud editing is not enabled for this account: '+writeCheckError.message+'. Local-only editing is blocked.');return}
  const myProfile=people.find(x=>String(x.linked_user_id||'')===String(currentUser.id))||people.find(x=>x.role==='You')||people[0]||null;
  cloudReady=true;cloudStatus='Connected and verified — saved to Supabase';
  startRealtimeSync();
  currentId=myProfile?.id||people[0]?.id||'';
  persist();if(people.length){$('ftEmptyNetwork')?.style.setProperty('display','none');$('ftControls').style.display='grid';$('stage').style.display='';paint()}else showNoFamilyNotice();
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

// Full-page profile and network-empty states; retain the approved Version 7 family stage.
const ftProfileStyle=document.createElement('style');ftProfileStyle.textContent=`
/* Spouse portraits belong only to the centered sibling card. The overlay is clipped to that frame. */
.spouse-overlays{left:30%;right:auto;top:3%;width:40%;height:94%;inset-inline-end:auto;overflow:hidden;border-radius:13px;pointer-events:none;}
.spouse-overlay{right:8px!important;left:auto!important;top:8px!important;transform:none!important;pointer-events:auto;}
.spouse-overlay:nth-child(2){right:calc(8px + clamp(44px,12vw,62px) + 5px)!important;top:8px!important;}
.spouse-overlay:nth-child(3){right:calc(8px + 2 * (clamp(44px,12vw,62px) + 5px))!important;top:8px!important;}
@media(min-width:700px){.spouse-overlays{left:34%;width:32%;}.spouse-overlay{width:70px;height:70px;}.spouse-overlay:nth-child(2){right:83px!important;}.spouse-overlay:nth-child(3){right:159px!important;}}
.ft-screen-x{position:fixed;top:calc(env(safe-area-inset-top) + 12px);right:14px;z-index:220;width:42px;height:42px;border-radius:50%;border:1px solid #d9bd83;background:#10251a;color:#f5e7c7;font-size:28px;line-height:1;display:grid;place-items:center;box-shadow:0 4px 16px #0005}#ftProfilePanel{position:fixed;z-index:150;inset:0;background:#07140d;display:none;overflow:auto;padding:0!important;align-items:stretch!important;justify-content:stretch!important}#ftProfilePanel.open{display:block!important}.ft-profile-page{min-height:100dvh;color:#f5edda;background:radial-gradient(ellipse at 50% 0%,#254832 0%,#0a1a11 55%,#06100b 100%);padding:env(safe-area-inset-top) 0 calc(24px + env(safe-area-inset-bottom));}.ft-profile-header{position:sticky;top:0;z-index:3;display:flex;align-items:center;gap:14px;padding:14px 18px;background:#07140df2;border-bottom:1px solid #d9bd8350}.ft-profile-back{width:42px;height:42px;border-radius:50%;border:1px solid #d9bd8377;background:#193522;color:#f1dfba;font-size:30px;line-height:1}.ft-profile-header small,.ft-profile-section-title{font-size:10px;letter-spacing:.17em;color:#d9bd83}.ft-profile-header h2{margin:3px 0 0;font:22px Georgia;color:#f5e7c7}.ft-profile-content{max-width:680px;margin:0 auto;padding:16px;display:grid;gap:14px}.ft-profile-card{background:linear-gradient(145deg,#183624,#0c1b12);border:1px solid #d9bd8355;border-radius:17px;padding:17px;box-shadow:0 12px 30px #0003}.ft-profile-card h3{font:20px Georgia;color:#f3e2bc;margin:10px 0 4px}.ft-profile-card p{font-size:13px;line-height:1.5;color:#e3ddcf;overflow-wrap:anywhere}.ft-profile-muted{font-size:11px!important;color:#bfc8bb!important}.ft-profile-person{display:flex;align-items:center;gap:13px;margin:14px 0}.ft-profile-person img,.ft-profile-person>span{width:64px;height:64px;object-fit:cover;border-radius:50%;border:1px solid #d9bd83;display:grid;place-items:center;background:#304a35;color:#f1dfba;font:20px Georgia}.ft-profile-person div{display:flex;flex-direction:column;gap:5px}.ft-profile-person strong{font:21px Georgia;color:#f3e2bc}.ft-profile-person small{font-size:11px;color:#d9bd83;text-transform:uppercase;letter-spacing:.1em}.ft-profile-detail-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:14px 0}.ft-profile-detail-grid div{display:flex;flex-direction:column;gap:4px;padding:10px;border-radius:10px;background:#06140c80}.ft-profile-detail-grid small{font-size:10px;color:#b9c4b5}.ft-profile-detail-grid b{font-size:12px;color:#f5edda;overflow-wrap:anywhere}.ft-profile-action,.ft-profile-secondary{width:100%;margin-top:9px;padding:12px;border-radius:11px;border:1px solid #d9bd83;background:#d9bd83;color:#10251a;font-weight:700}.ft-profile-secondary{background:transparent;color:#f1dfba}.ft-delete-request{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 0;border-bottom:1px solid #d9bd8330}.ft-delete-request>div:first-child{display:flex;flex-direction:column;gap:5px;min-width:0}.ft-delete-request strong{font:17px Georgia;color:#f4e6c7}.ft-delete-request small{font-size:10px;color:#c2c9bf}.ft-request-actions{display:flex;gap:6px;flex-shrink:0}.ft-request-actions button{border:1px solid #d9bd83;border-radius:8px;padding:8px 10px;background:#d9bd83;color:#10251a;font-size:11px;font-weight:700}.ft-request-actions .ft-request-reject{background:transparent;color:#f1dfba}.ft-no-requests,.ft-profile-loading{padding:16px 4px;color:#c2c9bf;font-size:12px}#ftEmptyNetwork{position:fixed;z-index:130;inset:0;display:none;place-items:center;overflow:auto;padding:24px;background:radial-gradient(ellipse at 50% 15%,#294d35,#0a1a11 60%,#06100b);color:#f5edda}#ftEmptyNetwork .ft-screen-x{position:fixed;top:calc(env(safe-area-inset-top) + 12px);right:14px;width:42px;height:42px;margin:0;padding:0;border-radius:50%;border:1px solid #d9bd83;background:#10251a;color:#f5e7c7;font-size:28px;line-height:1;z-index:230}#ftEmptyNetwork .ft-empty-card{width:min(100%,430px);padding:28px 22px;border:1px solid #d9bd8377;border-radius:22px;background:#07150ee8;box-shadow:0 22px 55px #0007}#ftEmptyNetwork .ft-empty-emblem{text-align:center;color:#e3c98f;font:44px Georgia}#ftEmptyNetwork .ft-empty-kicker{text-align:center;color:#d9bd83;font-size:10px;letter-spacing:.2em}#ftEmptyNetwork h1{text-align:center;font:30px Georgia;color:#f4e6c7;margin:10px 0}#ftEmptyNetwork .ft-empty-copy{text-align:center;color:#c8d0c4;font-size:13px;line-height:1.55;margin-bottom:22px}#ftEmptyNetwork label{display:block;margin:12px 0 6px;color:#e8d8b4;font-size:11px}#ftEmptyNetwork input,#ftEmptyNetwork select{width:100%;box-sizing:border-box;padding:13px;border:1px solid #d9bd8366;border-radius:10px;background:#10251a;color:#fff;font-size:14px}#ftEmptyNetwork button{width:100%;margin-top:18px;padding:14px;border:1px solid #e3c98f;border-radius:11px;background:#d9bd83;color:#10251a;font-weight:800}#ftEmptyNetwork button:disabled{opacity:.5}#ftEmptyNetwork .ft-empty-message{color:#f1dfba;font-size:12px;line-height:1.4}
`;document.head.appendChild(ftProfileStyle);

// The cloud network is authoritative; do not paint stale local profiles before it loads.
startFamilyTree();