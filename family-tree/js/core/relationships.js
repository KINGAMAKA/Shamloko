export const rel = {
  siblingGroup(id, links, people) {
    const known = new Set(people.map(p => p.id));
    const group = new Set([id]);
    let changed = true;
    while (changed) {
      changed = false;
      const parentIds = new Set(links.filter(x => x.relationship_type === 'parent' && group.has(x.person_id)).map(x => x.related_person_id));
      for (const x of links) {
        if (x.relationship_type !== 'sibling') continue;
        if (group.has(x.person_id) && known.has(x.related_person_id) && !group.has(x.related_person_id)) { group.add(x.related_person_id); changed = true; }
        if (group.has(x.related_person_id) && known.has(x.person_id) && !group.has(x.person_id)) { group.add(x.person_id); changed = true; }
      }
      for (const x of links) {
        if (x.relationship_type === 'parent' && parentIds.has(x.related_person_id) && known.has(x.person_id) && !group.has(x.person_id)) { group.add(x.person_id); changed = true; }
      }
    }
    return people.filter(p => group.has(p.id)).sort((a,b) => (a.birth_date || '9999').localeCompare(b.birth_date || '9999') || a.full_name.localeCompare(b.full_name));
  },
  parents(id, links, people) {
    const members = new Set(rel.siblingGroup(id, links, people).map(p => p.id));
    const ids = new Set(links.filter(x => x.relationship_type === 'parent' && members.has(x.person_id)).map(x => x.related_person_id));
    return people.filter(p => ids.has(p.id));
  },
  // Expand each ancestor generation to include the siblings of every ancestor.
  ancestorGenerations(id, links, people, maxGenerations = 6) {
    const result = [];
    let previous = rel.parents(id, links, people);
    const seen = new Set();
    for (let generation = 0; generation < maxGenerations && previous.length; generation++) {
      const expanded = new Map();
      for (const ancestor of previous) {
        for (const member of rel.siblingGroup(ancestor.id, links, people)) expanded.set(member.id, member);
      }
      const row = [...expanded.values()].sort((a,b) => (a.birth_date || '9999').localeCompare(b.birth_date || '9999') || a.full_name.localeCompare(b.full_name));
      const fresh = row.filter(p => !seen.has(p.id));
      if (!fresh.length) break;
      fresh.forEach(p => seen.add(p.id));
      result.push(row);
      const parentIds = new Set(links.filter(x => x.relationship_type === 'parent' && expanded.has(x.person_id)).map(x => x.related_person_id));
      previous = people.filter(p => parentIds.has(p.id));
    }
    return result;
  },
  // A parent's children row should include the whole sibling group of every
  // directly linked child. This handles older records where only one sibling
  // has an explicit parent link and the others are connected by sibling links.
  children(id, links, people) {
    const directChildren = links
      .filter(x => x.relationship_type === 'parent' && x.related_person_id === id)
      .map(x => people.find(p => p.id === x.person_id))
      .filter(Boolean);
    const expanded = new Map();
    for (const child of directChildren) {
      for (const member of rel.siblingGroup(child.id, links, people)) expanded.set(member.id, member);
    }
    return [...expanded.values()].sort((a,b) => (a.birth_date || '9999').localeCompare(b.birth_date || '9999') || a.full_name.localeCompare(b.full_name));
  },
  spouses(id, links, people) {
    return links.filter(x => x.relationship_type === 'spouse' && (x.person_id === id || x.related_person_id === id)).map(x => people.find(p => p.id === (x.person_id === id ? x.related_person_id : x.person_id))).filter(Boolean);
  },
  siblings(id, links, people) { return rel.siblingGroup(id, links, people).filter(p => p.id !== id); }
};
