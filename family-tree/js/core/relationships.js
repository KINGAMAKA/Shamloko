export const rel = {
  parents: (id, links, people) => links.filter(x => x.relationship_type === 'parent' && x.person_id === id).map(x => people.find(p => p.id === x.related_person_id)).filter(Boolean),
  children: (id, links, people) => links.filter(x => x.relationship_type === 'parent' && x.related_person_id === id).map(x => people.find(p => p.id === x.person_id)).filter(Boolean),
  spouses: (id, links, people) => links.filter(x => x.relationship_type === 'spouse' && (x.person_id === id || x.related_person_id === id)).map(x => people.find(p => p.id === (x.person_id === id ? x.related_person_id : x.person_id))).filter(Boolean),
  siblings: (id, links, people) => {
    const parentIds = new Set(links.filter(x => x.relationship_type === 'parent' && x.person_id === id).map(x => x.related_person_id));
    return people.filter(p => p.id !== id && (links.some(x => x.relationship_type === 'sibling' && ((x.person_id === id && x.related_person_id === p.id) || (x.related_person_id === id && x.person_id === p.id))) || links.some(x => x.relationship_type === 'parent' && x.person_id === p.id && parentIds.has(x.related_person_id))))
      .sort((a,b) => (a.birth_date || '9999').localeCompare(b.birth_date || '9999') || a.full_name.localeCompare(b.full_name));
  }
};
