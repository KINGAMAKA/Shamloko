export const rel = {
  // Explicit sibling links form a connected family group. People who share
  // at least one recorded parent are also treated as members of that group.
  siblingGroup: (id, links, people) => {
    const known = new Set(people.map(p => p.id));
    const group = new Set([id]);
    let changed = true;

    while (changed) {
      changed = false;
      const parentIds = new Set(
        links
          .filter(x => x.relationship_type === 'parent' && group.has(x.person_id))
          .map(x => x.related_person_id)
      );

      for (const link of links) {
        if (link.relationship_type !== 'sibling') continue;
        if (group.has(link.person_id) && known.has(link.related_person_id) && !group.has(link.related_person_id)) {
          group.add(link.related_person_id);
          changed = true;
        } else if (group.has(link.related_person_id) && known.has(link.person_id) && !group.has(link.person_id)) {
          group.add(link.person_id);
          changed = true;
        }
      }

      // Shared-parent membership is evaluated against the whole group, not
      // only the currently selected person.
      for (const link of links) {
        if (link.relationship_type !== 'parent' || !parentIds.has(link.related_person_id)) continue;
        if (known.has(link.person_id) && !group.has(link.person_id)) {
          group.add(link.person_id);
          changed = true;
        }
      }
    }

    return people
      .filter(p => group.has(p.id))
      .sort((a,b) => (a.birth_date || '9999').localeCompare(b.birth_date || '9999') || a.full_name.localeCompare(b.full_name));
  },

  // Parents are shared across the complete sibling group. The app also writes
  // these relationships to the database when a parent is added.
  parents: (id, links, people) => {
    const memberIds = new Set(rel.siblingGroup(id, links, people).map(p => p.id));
    const parentIds = new Set(
      links
        .filter(x => x.relationship_type === 'parent' && memberIds.has(x.person_id))
        .map(x => x.related_person_id)
    );
    return people.filter(p => parentIds.has(p.id));
  },

  children: (id, links, people) =>
    links
      .filter(x => x.relationship_type === 'parent' && x.related_person_id === id)
      .map(x => people.find(p => p.id === x.person_id))
      .filter(Boolean),

  spouses: (id, links, people) =>
    links
      .filter(x => x.relationship_type === 'spouse' && (x.person_id === id || x.related_person_id === id))
      .map(x => people.find(p => p.id === (x.person_id === id ? x.related_person_id : x.person_id)))
      .filter(Boolean),

  siblings: (id, links, people) =>
    rel.siblingGroup(id, links, people).filter(p => p.id !== id)
};
