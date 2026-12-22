import { rel } from '../core/relationships.js';
const $ = id => document.getElementById(id);
const esc = s => String(s || '').replace(/[&<>\"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[c]));
function card(p, selected = false, offset = 0) {
  const initials = (p.full_name || '?').trim().split(/\s+/).slice(0,2).map(x => x[0]).join('').toUpperCase();
  return `<button class="person-card ${selected?'selected':''}" style="--card-offset:${offset}" data-person="${p.id}" aria-label="View ${esc(p.full_name)}">${p.photo_url ? `<img src="${esc(p.photo_url)}" alt="">` : `<span class="placeholder">${esc(initials)}</span>`}<span class="card-caption"><span class="person-name">${esc(p.full_name)}</span><span class="person-role">${p.deceased?'DECEASED':esc(p.sex||'FAMILY')}</span></span></button>`;
}
function rowCards(list, centerId = null) {
  if (!list.length) return '';
  let center = list.findIndex(p => p.id === centerId); if (center < 0) center = Math.floor(list.length / 2);
  const count = list.length;
  // Keep cards separated on small screens while allowing larger families to fit.
  const spread = count > 1 ? Math.min(1.12, 3.15 / (count - 1)) : 1;
  return list.map((p,i) => card(p, Boolean(centerId && p.id === centerId), (i - center) * spread)).join('');
}
export function renderTree({ people, links, currentId, onSelect }) {
  const current = people.find(p => p.id === currentId) || people[0];
  const ancestorHost = $('ancestorBands');
  if (!current) {
    ['parentTrack','siblingTrack','childrenTrack'].forEach(id => $(id).innerHTML = '');
    if (ancestorHost) ancestorHost.innerHTML = '';
    $('spouseChip').hidden = true;
    return;
  }
  const parents = rel.parents(current.id, links, people);
  const parentGeneration = new Map();
  parents.forEach(p => rel.siblingGroup(p.id, links, people).forEach(member => parentGeneration.set(member.id, member)));
  const parentRow = [...parentGeneration.values()].sort((a,b) => (a.birth_date || '9999').localeCompare(b.birth_date || '9999') || a.full_name.localeCompare(b.full_name));
  const siblings = rel.siblingGroup(current.id, links, people);
  const children = rel.children(current.id, links, people);
  const spouses = rel.spouses(current.id, links, people);
  $('parentTrack').innerHTML = parentRow.length ? rowCards(parentRow, parents[0]?.id || parentRow[Math.floor(parentRow.length/2)]?.id) : '<div class="empty">Add your parents</div>';
  $('siblingTrack').innerHTML = rowCards(siblings, current.id);
  $('childrenTrack').innerHTML = children.length ? rowCards(children, children[Math.floor(children.length/2)]?.id) : '<div class="empty">No children added</div>';
  if (ancestorHost) {
    const generations = rel.ancestorGenerations(current.id, links, people).slice(1).reverse();
    ancestorHost.innerHTML = generations.map((row, index) => {
      const depth = generations.length - index + 1;
      const label = depth === 2 ? 'GRANDPARENTS & THEIR SIBLINGS' : depth === 3 ? 'GREAT-GRANDPARENTS & THEIR SIBLINGS' : `${'GREAT-'.repeat(depth-2)}GRANDPARENTS & THEIR SIBLINGS`;
      return `<section class="band ancestor"><div class="band-label">${label}</div><div class="band-track">${rowCards(row, row[Math.floor(row.length/2)]?.id)}</div></section>`;
    }).join('');
  }
  const spouseButton = $('spouseChip');
  if (spouses.length) {
    const spouse = spouses[0]; spouseButton.hidden = false;
    spouseButton.innerHTML = spouse.photo_url ? `<img src="${esc(spouse.photo_url)}" alt="">` : esc((spouse.full_name || '?').trim().slice(0,1).toUpperCase());
    spouseButton.dataset.person = spouse.id; spouseButton.dataset.count = String(spouses.length);
    spouseButton.onclick = () => onSelect(spouse.id);
    spouseButton.title = spouses.length > 1 ? `${spouses.length} spouses / partners — select to view` : spouse.full_name;
  } else { spouseButton.hidden = true; spouseButton.innerHTML = ''; spouseButton.dataset.person = ''; spouseButton.onclick = null; }
  document.querySelectorAll('[data-person]').forEach(el => { el.onclick = () => { const person = people.find(p => p.id === el.dataset.person); if (person) onSelect(person.id); }; });
}
