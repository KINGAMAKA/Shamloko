import { rel } from '../core/relationships.js';
const $=id=>document.getElementById(id);
const esc=s=>String(s||'').replace(/[&<>\"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[c]));
function card(p,selected=false,offset=0){
 const initials=(p.full_name||'?').trim().split(/\\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
 return `<button class="person-card ${selected?'selected':''}" style="--card-offset:${offset}" data-person="${p.id}" aria-label="View ${esc(p.full_name)}">${p.photo_url?`<img src="${esc(p.photo_url)}" alt="">`:`<span class="placeholder">${esc(initials)}</span>`}<span class="card-caption"><span class="person-name">${esc(p.full_name)}</span><span class="person-role">${p.deceased?'DECEASED':esc(p.sex||'FAMILY')}</span></span></button>`;
}

// Place every member at the shortest wrapped distance from the selected
// person. This makes the visible row behave like one circular carousel.
function rowCards(list,centerId=null){
 if(!list.length)return '';
 let center=list.findIndex(p=>p.id===centerId);
 if(center<0)center=0;
 const count=list.length;
 return list.map((p,i)=>{
  let offset=((i-center+count/2)%count+count)%count-count/2;
  if(count%2===0 && offset===-count/2) offset=count/2;
  return card(p,Boolean(centerId&&p.id===centerId),offset);
 }).join('');
}
export function renderTree({people,links,currentId,onSelect}){
 const current=people.find(p=>p.id===currentId)||people[0];
 if(!current){
  ['parentTrack','siblingTrack','childrenTrack'].forEach(id=>$(id).innerHTML='');
  $('spouseChip').hidden=true;
  return;
 }
 const parents=rel.parents(current.id,links,people);
 const siblingGroup=rel.siblingGroup(current.id,links,people);
 const children=rel.children(current.id,links,people);
 const spouses=rel.spouses(current.id,links,people);
 $('parentTrack').innerHTML=parents.length?rowCards(parents):'<div class="empty">Add your parents</div>';
 $('siblingTrack').innerHTML=rowCards(siblingGroup,current.id);
 $('childrenTrack').innerHTML=children.length?rowCards(children):'<div class="empty">No children added</div>';
 const spouseButton=$('spouseChip');
 if(spouses.length){
  const spouse=spouses[0];
  spouseButton.hidden=false;
  spouseButton.innerHTML=spouse.photo_url?`<img src="${esc(spouse.photo_url)}" alt="">`:esc((spouse.full_name||'?').trim().slice(0,1).toUpperCase());
  spouseButton.dataset.person=spouse.id;
  spouseButton.dataset.count=String(spouses.length);
  spouseButton.onclick=()=>onSelect(spouse.id);
 }else{
  spouseButton.hidden=true;
  spouseButton.innerHTML='';
  spouseButton.dataset.person='';
  spouseButton.onclick=null;
 }
 document.querySelectorAll('[data-person]').forEach(el=>{
  el.onclick=()=>{
   const person=people.find(p=>p.id===el.dataset.person);
   if(person)onSelect(person.id);
  };
 });
}
