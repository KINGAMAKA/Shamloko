import { db } from './supabase.js';
export async function getOrCreateNetwork(user) {
  const { data: memberships, error } = await db.from('ft3_memberships').select('network_id, role').eq('user_id', user.id).limit(1);
  if (error) throw error;
  if (memberships?.length) return memberships[0].network_id;
  const { data: network, error: createError } = await db.from('ft3_networks').insert({ owner_id: user.id, title: 'My Family Network' }).select('id').single();
  if (createError) throw createError;
  const { error: memberError } = await db.from('ft3_memberships').insert({ network_id: network.id, user_id: user.id, role: 'owner', status: 'active' });
  if (memberError) throw memberError;
  return network.id;
}
export async function loadNetwork(networkId) {
  const [p,l] = await Promise.all([
    db.from('ft3_people').select('*').eq('network_id',networkId).order('created_at'),
    db.from('ft3_relationships').select('*').eq('network_id',networkId)
  ]);
  if (p.error) throw p.error; if (l.error) throw l.error;
  return { people:p.data||[], links:l.data||[] };
}
export async function savePerson(networkId, record, relation) {
  const payload = { network_id:networkId, full_name:record.full_name.trim(), birth_date:record.birth_date||null, sex:record.sex||null, photo_url:record.photo_url||null, notes:record.notes||null, deceased:!!record.deceased };
  let personId=record.id;
  if(personId){ const {error}=await db.from('ft3_people').update(payload).eq('id',personId); if(error)throw error; }
  else { const {data,error}=await db.from('ft3_people').insert(payload).select('id').single(); if(error)throw error; personId=data.id; }
  if(relation?.related_person_id && relation.relationship_type){
    const a=relation.relationship_type==='parent'?personId:personId;
    const b=relation.related_person_id;
    const {error}=await db.from('ft3_relationships').upsert({network_id:networkId,person_id:a,related_person_id:b,relationship_type:relation.relationship_type,created_by:(await db.auth.getUser()).data.user.id},{onConflict:'network_id,person_id,related_person_id,relationship_type'});
    if(error)throw error;
  }
  return personId;
}
export async function deletePerson(networkId,id){
  const {error}=await db.from('ft3_people').delete().eq('network_id',networkId).eq('id',id); if(error)throw error;
}
export async function createInvite(networkId){ const {data,error}=await db.rpc('ft3_create_invite',{p_network_id:networkId}); if(error)throw error; return data; }
