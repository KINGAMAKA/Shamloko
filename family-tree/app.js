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
  localStorage.setItem('shamlokoFamilyCircular',JSON.stringify(people));
  if(currentId && people.some(p=>p.id===currentId))
    localStorage.setItem('shamlokoFamilyCurrentId',currentId);
}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function initials(n){return (n||'Family').trim().split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase()}
function parentOf(p){return (p?.fatherId?person(p.fatherId):null)||(p?.motherId?person(p.motherId):null)}
function motherOf(p){return p?.motherId?person(p.motherId):null}
function spousesOf(p){return (p?.spouseIds?.length?p.spouseIds:(p?.spouseId?[p.spouseId]:[])).map(person).filter(Boolean)}
function spouseOf(p){const list=spousesOf(p);return list.find(x=>x.id===activeSpouseId)||list[0]||null}
let activeSpouseId='';const spouseSelections={};
function childrenOf(p){return (p?.childrenIds||[]).map(person).filter(Boolean)}
function siblingsOf(p){if(!p)return[];return people.filter(x=>x.id!==p.id&&x.fatherId!==p.id&&x.motherId!==p.id&&!(p.childrenIds||[]).includes(x.id)&&((p.fatherId&&x.fatherId===p.fatherId)||(p.motherId&&x.motherId===p.motherId)||(p.siblingIds||[]).includes(x.id)||(x.siblingIds||[]).includes(p.id))).sort((a,b)=>{if(a.birth&&b.birth)return b.birth.localeCompare(a.birth);if(a.birth)return -1;if(b.birth)return 1;return (a.order??999)-(b.order??999)})}
function sortedFamily(p){return [p,...siblingsOf(p)].sort((a,b)=>{if(a.birth&&b.birth)return b.birth.localeCompare(a.birth);if(a.birth)return -1;if(b.birth)return 1;return (a.order??999)-(b.order??999)})}
function windowThree(list,focus){if(!list.length)return[];if(list.length===1)return[list[0]];let i=list.findIndex(x=>x.id===focus);if(i<0)i=0;return [list[(i-1+list.length)%list.length],list[i],list[(i+1)%list.length]]}
function addBand(track,list,focus,band){const shown=windowThree(list,focus);if(!shown.length){track.innerHTML=`<div class="person-card selected"><div class="placeholder">＋</div><div class="card-caption"><div class="person-name">${band==='children'?'No children yet':'Add family member'}</div><div class="person-role">Edit a profile to add</div></div></div>`;return}
 track.innerHTML=shown.map(p=>{const active=p.id===focus,src=p.photo||'';return `<article class="person-card ${active?'selected':''}" data-person="${esc(p.id)}">${src?`<img src="${esc(src)}" alt="${esc(p.name)}" data-photo="${esc(p.id)}">`:`<div class="placeholder">${esc(initials(p.name))}</div>`}${band==='siblings'&&active?`<button class="person-delete" data-delete="${esc(p.id)}" data-role="${esc(p.role||'family member')}" aria-label="Delete ${esc(p.name)}">×</button>`:""}<div class="card-caption"><div class="person-name">${esc(p.name)}</div><div class="person-role">${esc(p.role||'Family member')}${p.birth?' · '+esc(p.birth.slice(0,4)):''}</div></div><button class="person-edit" data-edit="${esc(p.id)}" aria-label="Edit ${esc(p.name)}">✎</button></article>`}).join('');
 track.querySelectorAll('[data-photo]').forEach(img=>img.addEventListener('click',e=>{e.stopPropagation();showPersonDetails(img.dataset.photo)}));
 track.querySelectorAll('[data-person]').forEach(card=>card.addEventListener('click',e=>{if(e.target.closest('[data-edit],[data-spouse]'))return;const id=card.dataset.person;if(band==='siblings'){currentId=id;persist();paint()}else if(band==='parents'){currentId=id;persist();paint()}else if(band==='children'){currentId=id;persist();paint()}}));track.querySelectorAll('[data-edit]').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();openEditor(btn.dataset.edit)}));track.querySelectorAll('[data-delete]').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();confirmDeletePerson(btn.dataset.delete,btn.dataset.role)}));track.querySelectorAll('[data-sibling-add]').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();editingId=btn.dataset.siblingAdd;openQuick('sibling')}))}
function paint(){const p=current();if(!p)return;const siblingList=sortedFamily(p);const parent=parentOf(p);const parentList=parent?sortedFamily(parent):[];const kids=childrenOf(p);const childList=kids.length?sortedFamily(kids[0]):[];
 addBand($('siblingTrack'),siblingList,p.id,'siblings');addBand($('parentTrack'),parentList,parent?.id,'parents');addBand($('childrenTrack'),kids,kids[0]?.id,'children');
 const spouseList=spousesOf(p);activeSpouseId=spouseList.some(x=>x.id===spouseSelections[p.id])?spouseSelections[p.id]:(spouseList[0]?.id||'');const sp=spouseList.find(x=>x.id===activeSpouseId)||spouseList[0],sb=$('spouseButton');sb.classList.toggle('empty',!sp);sb.style.display=sp?'grid':'none';sb.innerHTML=sp?(sp.photo?`<img src="${esc(sp.photo)}" alt="${esc(sp.name)}">`:esc(initials(sp.name))):'';sb.dataset.count=String(spouseList.length);sb.title=spouseList.length>1?`${sp.name} · ${spouseList.indexOf(sp)+1} of ${spouseList.length} spouses`:(sp?.name||'');sb.onclick=()=>{if(sp){currentId=sp.id;persist();paint()}};const nextSpouse=$('spouseNext');nextSpouse.style.display=spouseList.length>1?'grid':'none';nextSpouse.onclick=()=>{if(spouseList.length>1){const i=spouseList.findIndex(x=>x.id===sp.id),next=spouseList[(i+1)%spouseList.length];spouseSelections[p.id]=next.id;activeSpouseId=next.id;paint();showToast(`Spouse ${spouseList.indexOf(next)+1} of ${spouseList.length}: ${next.name}`)}};
 $('parentBand').style.opacity=parent?'0.95':'.28';$('childrenBand').style.opacity=kids.length?'0.95':'.28';}
function showPersonDetails(personId){const p=person(personId);if(!p)return;const modal=$('personDetails');const years=p.birth?Math.max(0,Math.floor((Date.now()-new Date(p.birth+'T00:00:00').getTime())/31557600000)):null;const spouseNames=spousesOf(p).map(x=>x.name);const childCount=childrenOf(p).length;const fields=[['Relationship',p.role||'Family member'],['Date of birth',p.birth||'Not provided'],['Age',years===null?'Not provided':`${years} years`],['Sex',p.sex||'Not provided'],['Spouses',spouseNames.length?spouseNames.join(', '):'Not recorded'],['Children',String(childCount)]];$('personDetailsTitle').textContent=p.name;$('personDetailsBody').innerHTML=fields.map(([k,v])=>`<div class="detail-row"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('');modal.classList.add('open')}
$('closePersonDetails').onclick=()=>$('personDetails').classList.remove('open');$('personDetails').addEventListener('click',e=>{if(e.target===$('personDetails'))$('personDetails').classList.remove('open')});
function showToast(s){const t=$('toast');t.textContent=s;t.classList.add('show');clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>t.classList.remove('show'),1700)}
function horizontal(dir){const list=sortedFamily(current());if(!list.length)return;let i=list.findIndex(x=>x.id===currentId);currentId=list[(i+dir+list.length)%list.length].id;paint()}
function vertical(dir){const p=current();if(dir>0){const par=parentOf(p);if(par){currentId=par.id;persist();paint()}else showToast('No parent profile linked yet')}else{const kids=childrenOf(p);if(kids.length){currentId=kids[0].id;persist();paint()}else showToast('No children recorded for '+p.name)}}
let sx=0,sy=0,gesture=false;const stage=$('stage');stage.addEventListener('touchstart',e=>{const t=e.changedTouches[0];sx=t.clientX;sy=t.clientY;gesture=true},{passive:true});stage.addEventListener('touchend',e=>{if(!gesture)return;gesture=false;const t=e.changedTouches[0],dx=t.clientX-sx,dy=t.clientY-sy;if(Math.max(Math.abs(dx),Math.abs(dy))<32)return;if(Math.abs(dx)>Math.abs(dy))horizontal(dx<0?1:-1);else vertical(dy<0?-1:1)},{passive:true});
let mouseDown=false;stage.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'){sx=e.clientX;sy=e.clientY;mouseDown=true}});stage.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse'||!mouseDown)return;mouseDown=false;const dx=e.clientX-sx,dy=e.clientY-sy;if(Math.max(Math.abs(dx),Math.abs(dy))<32)return;if(Math.abs(dx)>Math.abs(dy))horizontal(dx<0?1:-1);else vertical(dy<0?-1:1)});
let editingId='';
function openEditor(focusId){editingId=focusId;renderEditor(focusId);$('editor').classList.add('open')}
function renderEditor(focusId){const p=person(focusId);if(!p)return;$('editorTitle').textContent='Edit '+p.name;$('profileList').innerHTML=`<section class="person-edit-card" data-id="${esc(p.id)}"><h3>${esc(p.role||'Family member')} · ${esc(p.name)}</h3><label>Full name</label><input data-f="name" value="${esc(p.name)}"><div class="two"><div><label>Date of birth</label><input data-f="birth" type="date" value="${esc(p.birth)}"></div><div><label>Sex</label><select data-f="sex"><option value="">Select</option><option value="Female" ${p.sex==='Female'?'selected':''}>Female</option><option value="Male" ${p.sex==='Male'?'selected':''}>Male</option></select></div></div><label>Relationship / profile label</label><input data-f="role" value="${esc(p.role||'Family member')}"><label>Portrait</label><input data-f="photo" type="file" accept="image/*"><div class="note">Use the buttons below to add or link this person's parents, spouse, siblings and children.</div></section>`;$('addParent').textContent='＋ Add parent';$('addSibling').textContent='＋ Add sibling ('+siblingsOf(p).length+')';$('addSpouse').textContent=spouseOf(p)?'Edit spouse link':'＋ Add spouse';$('addChild').textContent='＋ Add child ('+childrenOf(p).length+')';$('addGrandparent').textContent='＋ Add grandparent';$('addGreatGrandparent').textContent='＋ Add great-grandparent';$('addGrandchild').textContent='＋ Add grandchild';$('addGreatGrandchild').textContent='＋ Add great-grandchild'}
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
 persist();$('quickModal').classList.remove('open');if(createdPerson)currentId=createdPerson.id;editingId='';$('editor').classList.remove('open');paint();showToast(kind==='spouse'?'Spouse added':kind==='sibling'?'Sibling added':kind.includes('grand')?'Family generation added':kind==='parent'?'Parent added':'Child added')};
function confirmDeletePerson(personId,relationshipLabel){
  const target=person(personId);if(!target){showToast('This family member could not be found');return}
  const label=(target.role||relationshipLabel||'family member').toLowerCase();
  if(!window.confirm(`Are you sure you want to delete this ${label}: ${target.name}?`))return;
  const deletedId=target.id;
  const fallbackId=[target.spouseId,target.fatherId,target.motherId,...(target.siblingIds||[]),...(target.childrenIds||[])].find(id=>id&&id!==deletedId&&person(id))||people.find(x=>x.role==='You'&&x.id!==deletedId)?.id||people.find(x=>x.id!==deletedId)?.id||'';
  people=people.filter(x=>x.id!==deletedId);
  for(const relative of people){
    relative.childrenIds=(relative.childrenIds||[]).filter(id=>id!==deletedId);
    relative.siblingIds=(relative.siblingIds||[]).filter(id=>id!==deletedId);
    if(relative.fatherId===deletedId)relative.fatherId='';if(relative.motherId===deletedId)relative.motherId='';if(relative.spouseId===deletedId)relative.spouseId='';relative.spouseIds=(relative.spouseIds||[]).filter(id=>id!==deletedId);
  }
  if(currentId===deletedId)currentId=fallbackId;
  if(editingId===deletedId){editingId='';$('editor').classList.remove('open')}
  persist();if(currentId&&person(currentId))paint();else showLanding();showToast(`${target.name} deleted and changes saved`);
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
  currentId=p.id;
  editingId='';
  $('editor').classList.remove('open');
  paint();
  showToast('Changes saved');
};
$('closeEditor').onclick=()=>$('editor').classList.remove('open');
function imageData(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>{const img=new Image();img.onload=()=>{const c=document.createElement('canvas'),scale=Math.min(1,1100/Math.max(img.width,img.height));c.width=img.width*scale;c.height=img.height*scale;c.getContext('2d').drawImage(img,0,0,c.width,c.height);resolve(c.toDataURL('image/jpeg',.82))};img.onerror=reject;img.src=r.result};r.onerror=reject;r.readAsDataURL(file)})}
$('closeEditor').onclick=()=>$('editor').classList.remove('open');const hasLocalProfile=!!localStorage.getItem('shamlokoFamilyRegistered');function showLanding(){$('landing').classList.add('open')}function hideLanding(){$('landing').classList.remove('open')}$('demoBtn').onclick=()=>{localStorage.setItem('shamlokoFamilyRegistered','demo');currentId=people.some(p=>p.id==='me')?'me':(people[0]?.id||'');persist();hideLanding();paint()};$('showConnect').onclick=()=>{$('landingForm').style.display='none';$('connectForm').style.display='block'};$('registerBtn').onclick=async()=>{const name=$('regName').value.trim();if(!name){alert('Please enter your name');return}const file=$('regPhoto').files[0],photo=file?await imageData(file):'';const profile={id:'local-'+Date.now(),name,role:'You',photo,birth:$('regBirth').value,sex:$('regSex').value,order:0,fatherId:'',motherId:'',spouseId:'',spouseIds:[],childrenIds:[],siblingIds:[]};people=[profile];currentId=profile.id;persist();localStorage.setItem('shamlokoFamilyRegistered','yes');hideLanding();paint();showToast('Your profile is ready. You can now build or connect your family.')};$('connectBtn').onclick=()=>showToast('Connection requests require the secure Shamloko family service');$('backRegister').onclick=()=>{$('connectForm').style.display='none';$('landingForm').style.display='block'};if(!hasLocalProfile){showLanding()}else{paint()}