import { rel } from '../core/relationships.js';
const $=id=>document.getElementById(id);
const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function card(p,selected=false){const initials=(p.full_name||'?').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();return `<button class="person-card ${selected?'selected':''}" data-person="${p.id}">${p.photo_url?`<img src="${esc(p.photo_url)}" alt="">`:`<span class="placeholder">${esc(initials)}</span>`}<span class="card-caption"><span class="person-name">${esc(p.full_name)}</span><span class="person-role">${p.deceased?'DECEASED':esc(p.sex||'FAMILY')}</span></span></button>`}
export function renderTree({people,links,currentId,onSelect,onDetails}){
 const current=people.find(p=>p.id===currentId)||people[0]; if(!current){['parentTrack','siblingTrack','childrenTrack'].forEach(id=>$(id).innerHTML='');return;}
 const parents=rel.parents(current.id,links,people), siblings=rel.siblings(current.id,links,people), children=rel.children(current.id,links,people), spouses=rel.spouses(current.id,links,people);
 const siblingsWithCurrent=[...siblings,current].sort((a,b)=>(a.birth_date||'9999').localeCompare(b.birth_date||'9999')||a.full_name.localeCompare(b.full_name));
 $('parentTrack').innerHTML=parents.length?parents.map(p=>card(p)).join(''):'<div class="empty">Add your parents</div>';
 $('siblingTrack').innerHTML=siblingsWithCurrent.map(p=>card(p,p.id===current.id)).join('');
 $('childrenTrack').innerHTML=children.length?children.map(p=>card(p)).join(''):'<div class="empty">No children added</div>';
 $('spouseChip').innerHTML=spouses[0]?(spouses[0].photo_url?`<img src="${esc(spouses[0].photo_url)}">`:esc(spouses[0].full_name.slice(0,1))):'＋'; $('spouseChip').dataset.person=spouses[0]?.id||''; $('spouseChip').dataset.count=spouses.length||'';
 document.querySelectorAll('[data-person]').forEach(el=>{el.onclick=()=>{const p=people.find(x=>x.id===el.dataset.person);if(p){if(el.closest('#siblingTrack'))onSelect(p.id);else onDetails(p);}}});
 $('spouseChip').onclick=()=>spouses[0]&&onDetails(spouses[0]);
}
