import { db } from './js/services/supabase.js';
import { getOrCreateNetwork, loadNetwork, savePerson, deletePerson, createInvite, previewInvite, joinInvite } from './js/services/data.js';
import { rel } from './js/core/relationships.js';
import { renderTree } from './js/ui/render.js';
const $ = id => document.getElementById(id);
let user=null, networkId=null, people=[], links=[], currentId=null, editingId=null, relationMode='parent', startupPromise=null, realtimeChannel=null, readOnly=false;
const inviteParams = new URLSearchParams(location.search);
const inviteToken = inviteParams.get('invite');
const invitePersonId = inviteParams.get('person');
const toast = m => { const t=$('toast'); t.textContent=m; t.classList.add('show'); setTimeout(()=>t.classList.remove('show'),2300); };
const open = id => $(id).classList.add('open'); const close = id => $(id).classList.remove('open');
function setReadOnly(value) {
  readOnly=value;
  ['addBtn','inviteBtn','manageBtn','profileBtn'].forEach(id=>{ if($(id)) $(id).hidden=value; });
  $('joinBtn').hidden=!value;
  $('readOnlyNotice').hidden=!value;
}
function showAuth() { $('authNameWrap').hidden=true; $('authMessage').textContent=inviteToken?'Sign in or create an account to join this family tree and contribute.':'Your family details are stored in your own cloud network.'; open('authOverlay'); }
async function refresh() {
  if(!networkId)return;
  const data=await loadNetwork(networkId); people=data.people; links=data.links;
  if(!currentId||!people.some(p=>p.id===currentId))currentId=people[0]?.id||null;
  paint();
}
function paint() { renderTree({people,links,currentId,onSelect:id=>{currentId=id;paint();}}); $('cloudStatus').textContent=readOnly?'Invitation preview':'Live cloud sync'; }
function stopRealtime(){ if(realtimeChannel){db.removeChannel(realtimeChannel);realtimeChannel=null;} }
function startRealtime(){
  stopRealtime(); if(!networkId||readOnly)return;
  let queued=false;
  const update=()=>{if(queued)return;queued=true;setTimeout(async()=>{queued=false;try{await refresh();}catch(e){console.error('Realtime refresh failed',e);}},180);};
  realtimeChannel=db.channel(`ft3-network-${networkId}`)
    .on('postgres_changes',{event:'*',schema:'public',table:'ft3_people',filter:`network_id=eq.${networkId}`},update)
    .on('postgres_changes',{event:'*',schema:'public',table:'ft3_relationships',filter:`network_id=eq.${networkId}`},update)
    .subscribe(status=>{if(status==='CHANNEL_ERROR')$('cloudStatus').textContent='Sync reconnecting…';});
}
function showDetails(p){
  $('detailsName').textContent=p.full_name;
  $('detailsBody').innerHTML=`<div class="detail-row"><span>Date of birth</span><strong>${p.birth_date||'Not added'}</strong></div><div class="detail-row"><span>Sex</span><strong>${p.sex||'Not specified'}</strong></div><div class="detail-row"><span>Status</span><strong>${p.deceased?'Deceased':'Living / not specified'}</strong></div><div class="detail-row"><span>Notes</span><strong>${(p.notes||'—').replace(/[<>]/g,'')}</strong></div>`;
  $('detailsEditBtn').hidden=readOnly; $('detailsDeleteBtn').hidden=readOnly;
  $('detailsEditBtn').onclick=()=>{close('detailsOverlay');openEditor(p,'edit');};
  $('detailsDeleteBtn').onclick=async()=>{if(!confirm(`Delete ${p.full_name} from this family tree?`))return;try{await deletePerson(networkId,p.id);close('detailsOverlay');if(currentId===p.id)currentId=null;await refresh();toast('Family record deleted');}catch(e){toast(e.message);}};
  open('detailsOverlay');
}
function field(label,id,type='text',value='',extra=''){return `<label>${label}<input id="f_${id}" type="${type}" value="${String(value||'').replace(/&/g,'&amp;').replace(/"/g,'&quot;')}" ${extra}></label>`;}
function openEditor(person=null,mode='parent'){
  if(readOnly)return;
  editingId=person?.id||null; relationMode=mode;
  $('editorTitle').textContent=person?'Edit family member':`Add ${mode==='parent'?'parent':mode==='child'?'child':mode==='sibling'?'sibling':'spouse / partner'}`;
  const options=people.filter(p=>p.id!==person?.id).map(p=>`<option value="${p.id}">${p.full_name.replace(/</g,'&lt;')}</option>`).join('');
  const relationLabel=mode==='root'?'First person in this family network':mode==='parent'?'Parent of selected person':mode==='child'?'Child of selected person':mode==='sibling'?'Sibling of selected person':'Spouse / partner of selected person';
  $('editorFields').innerHTML=`<div class="field-grid">${field('Full name','name','text',person?.full_name||'','required')}${field('Date of birth','birth','date',person?.birth_date||'')}<label>Sex<select id="f_sex"><option value="">Not specified</option><option ${person?.sex==='Female'?'selected':''}>Female</option><option ${person?.sex==='Male'?'selected':''}>Male</option><option ${person?.sex==='Other'?'selected':''}>Other</option></select></label><label>Relationship type<select id="f_relation"><option value="root" ${mode==='root'?'selected':''}>Start a family tree</option><option value="parent" ${mode==='parent'?'selected':''}>Parent</option><option value="child" ${mode==='child'?'selected':''}>Child</option><option value="sibling" ${mode==='sibling'?'selected':''}>Sibling</option><option value="spouse" ${mode==='spouse'?'selected':''}>Spouse / partner</option></select></label><label class="full">${relationLabel}<select id="f_related"><option value="">${person?'No relationship change':'Select a person'}</option>${options}</select></label><label class="full">Profile photo<input class="photo-input" id="f_photo" type="file" accept="image/*"></label><label class="full">Notes<textarea id="f_notes">${person?.notes||''}</textarea></label><label class="full"><input id="f_deceased" type="checkbox" ${person?.deceased?'checked':''} style="width:auto;display:inline-block"> Mark as deceased</label></div>`;
  $('savePersonBtn').onclick=saveEditor; open('editorOverlay');
}
async function saveEditor(){
  const name=$('f_name').value.trim(); if(!name){toast('Please enter a name');return;}
  try{
    let photo=people.find(p=>p.id===editingId)?.photo_url||null; const file=$('f_photo').files[0];
    if(file){if(file.size>5*1024*1024)throw new Error('Choose a photo under 5 MB');const path=`${networkId}/${crypto.randomUUID()}-${file.name.replace(/[^a-z0-9.]/gi,'_')}`;const {error}=await db.storage.from('ft3-photos').upload(path,file,{upsert:true,contentType:file.type});if(error)throw error;photo=db.storage.from('ft3-photos').getPublicUrl(path).data.publicUrl;}
    const relation=$('f_relation').value; let related=$('f_related').value;
    const record={id:editingId||undefined,full_name:name,birth_date:$('f_birth').value,sex:$('f_sex').value,photo_url:photo,notes:$('f_notes').value,deceased:$('f_deceased').checked};
    if(editingId){await savePerson(networkId,record);currentId=editingId;}
    else{
      if(!related)related=currentId; if(!related&&relation!=='root')throw new Error('Select an existing family member first.');
      const personId=await savePerson(networkId,record);
      const addLink=async(person_id,related_person_id,relationship_type)=>{const {error}=await db.from('ft3_relationships').upsert({network_id:networkId,person_id,related_person_id,relationship_type,created_by:user.id},{onConflict:'network_id,person_id,related_person_id,relationship_type'});if(error)throw error;};
      if(relation==='root')currentId=personId;
      else if(relation==='sibling'){
        const group=rel.siblingGroup(currentId,links,people); const commonParents=rel.parents(currentId,links,people);
        for(const parent of commonParents)await addLink(personId,parent.id,'parent');
        for(const member of group){await addLink(personId,member.id,'sibling');await addLink(member.id,personId,'sibling');}
        currentId=personId;
      }else if(relation==='spouse'){await addLink(personId,currentId,'spouse');}
      else if(relation==='parent'){
        const group=rel.siblingGroup(currentId,links,people);
        for(const member of group)await addLink(member.id,personId,'parent');
        currentId=personId;
      }else if(relation==='child'){await addLink(personId,currentId,'parent');currentId=personId;}
    }
    close('editorOverlay'); await refresh(); toast('Saved to your shared family network');
  }catch(e){toast(e.message||'Could not save record');console.error(e);}
}
async function loadInvitePreview(){
  try{const preview=await previewInvite(inviteToken);networkId=preview.network_id;people=preview.people||[];links=preview.links||[];currentId=people.some(p=>p.id===invitePersonId)?invitePersonId:(people[0]?.id||null);setReadOnly(true);paint();close('authOverlay');$('cloudStatus').textContent='Read-only invitation';}
  catch(e){$('authMessage').textContent=e.message;showAuth();}
}
async function startApp(sessionUser){
  if(startupPromise)return startupPromise;
  startupPromise=(async()=>{
    user=sessionUser;
    try{
      if(inviteToken){networkId=await joinInvite(inviteToken);}
      else networkId=await getOrCreateNetwork(user);
      setReadOnly(false);await refresh();startRealtime();close('authOverlay');
    }catch(e){$('authMessage').textContent=e.message;open('authOverlay');if(inviteToken&&people.length){setReadOnly(true);paint();}}
  })().finally(()=>{startupPromise=null;});
  return startupPromise;
}
$('signInBtn').onclick=async()=>{const {data,error}=await db.auth.signInWithPassword({email:$('authEmail').value.trim(),password:$('authPassword').value});if(error){$('authMessage').textContent=error.message;return;}await startApp(data.user);};
$('signUpBtn').onclick=async()=>{
  const name=$('authName').value.trim();if(!$('authNameWrap').hidden&&!name){$('authMessage').textContent='Enter your name.';return;}
  if($('authNameWrap').hidden){$('authNameWrap').hidden=false;$('authMessage').textContent='Enter your name, then press Create account again.';return;}
  const {data,error}=await db.auth.signUp({email:$('authEmail').value.trim(),password:$('authPassword').value,options:{data:{full_name:name}}});
  if(error){$('authMessage').textContent=error.message;return;}
  if(data.session)await startApp(data.user);else $('authMessage').textContent='Check your email to confirm your account, then sign in using this same invitation link.';
};
$('addBtn').onclick=()=>openEditor(null,people.length?'child':'root');$('manageBtn').onclick=()=>open('manageOverlay');$('inviteBtn').onclick=()=>open('inviteOverlay');$('profileBtn').onclick=()=>open('manageOverlay');$('joinBtn').onclick=showAuth;
$('editCurrentBtn').onclick=()=>{close('manageOverlay');const p=people.find(x=>x.id===currentId);if(p)openEditor(p,'edit');};
$('addParentBtn').onclick=()=>{close('manageOverlay');openEditor(null,'parent');};$('addSiblingBtn').onclick=()=>{close('manageOverlay');openEditor(null,'sibling');};$('addChildBtn').onclick=()=>{close('manageOverlay');openEditor(null,'child');};$('addSpouseBtn').onclick=()=>{close('manageOverlay');openEditor(null,'spouse');};$('reviewRequestsBtn').onclick=async()=>{close('manageOverlay');await showRequests();};
async function showRequests(){open('requestsOverlay');$('requestsList').innerHTML='<p class="fine">Loading requests…</p>';try{const {data,error}=await db.from('ft3_access_requests').select('id,user_id,requested_role,status,created_at').eq('network_id',networkId).eq('status','pending').order('created_at');if(error)throw error;if(!data.length){$('requestsList').innerHTML='<p class="fine">There are no pending requests.</p>';return;}$('requestsList').innerHTML=data.map(r=>`<div class="request-row"><div><strong>${r.user_id.slice(0,8)}…</strong><p class="fine">Requested ${new Date(r.created_at).toLocaleDateString()}</p></div><div class="request-actions"><button data-approve="${r.id}">Approve</button><button class="danger" data-reject="${r.id}">Decline</button></div></div>`).join('');document.querySelectorAll('[data-approve]').forEach(b=>b.onclick=()=>reviewRequest(b.dataset.approve,true));document.querySelectorAll('[data-reject]').forEach(b=>b.onclick=()=>reviewRequest(b.dataset.reject,false));}catch(e){$('requestsList').innerHTML=`<p class="fine">${e.message}</p>`;}}
async function reviewRequest(id,approve){try{const {error}=await db.rpc('ft3_review_access',{p_request_id:id,p_approve:approve,p_role:'editor'});if(error)throw error;toast(approve?'Access approved':'Request declined');await showRequests();}catch(e){toast(e.message);}}
$('signOutBtn').onclick=async()=>{stopRealtime();await db.auth.signOut();user=null;networkId=null;people=[];links=[];currentId=null;setReadOnly(false);close('manageOverlay');showAuth();};
$('createInviteBtn').onclick=async()=>{try{const token=await createInvite(networkId);const url=`${location.origin}${location.pathname}?invite=${token}&person=${encodeURIComponent(currentId||'')}`;$('inviteOutput').value=url;try{await navigator.clipboard?.writeText(url);}catch(_){}$('inviteMessage').textContent='Invitation created. Share this link; it opens a read-only preview until the recipient joins.';}catch(e){$('inviteMessage').textContent=e.message;}};
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>close(b.dataset.close));
let touchStart=null;
const stage=$('stage');
stage.addEventListener('touchstart',e=>{
  const t=e.touches[0]; touchStart={x:t.clientX,y:t.clientY,time:Date.now(),scrollTop:stage.scrollTop};
},{passive:true});
stage.addEventListener('touchend',e=>{
  if(!touchStart)return;
  const t=e.changedTouches[0];
  const dx=t.clientX-touchStart.x, dy=t.clientY-touchStart.y;
  touchStart=null;
  // Ignore taps and tiny movements so profile buttons remain easy to select.
  if(Math.max(Math.abs(dx),Math.abs(dy))<38)return;
  if(Math.abs(dx)>Math.abs(dy)*1.12){
    // Infinite carousel: after the final sibling, continue at the first (and vice versa).
    if(!currentId)return;
    const siblings=rel.siblingGroup(currentId,links,people);
    if(siblings.length>1){
      const i=Math.max(0,siblings.findIndex(p=>p.id===currentId));
      const next=(i+(dx<0?1:-1)+siblings.length)%siblings.length;
      currentId=siblings[next].id; paint();
    }
  }else{
    // Explicitly navigate generations as well as allowing normal vertical scrolling.
    const step=Math.max(150,Math.round(stage.clientHeight*0.68));
    if(Math.abs(stage.scrollTop-touchStart.scrollTop)<4)stage.scrollBy({top:dy<0?step:-step,behavior:'smooth'});
  }
},{passive:true});
db.auth.getSession().then(({data})=>{if(data.session)startApp(data.session.user);else if(inviteToken)loadInvitePreview();else showAuth();});
db.auth.onAuthStateChange((_event,session)=>{if(session&&(!networkId||readOnly))startApp(session.user);});
