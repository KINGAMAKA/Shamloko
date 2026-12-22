import { db } from './supabase.js';
export async function getOrCreateNetwork(user) {
  const { data: memberships, error } = await db.from('ft3_memberships').select('network_id, role').eq('user_id', user.id).eq('status','active').limit(1);
  if (error) throw error;
  if (memberships?.length) return memberships[0].network_id;
  const { data: networkId, error: createError } = await db.rpc('ft3_create_network');
  if (createError) throw createError;
  if (!networkId) throw new Error('Supabase did not return the new family network ID.');
  return networkId;
}
export async function loadNetwork(networkId) {
  const [p,l] = await Promise.all([
    db.from('ft3_people').select('*').eq('network_id',networkId).order('created_at'),
    db.from('ft3_relationships').select('*').eq('network_id',networkId)
  ]);
  if (p.error) throw p.error; if (l.error) throw l.error;
  return { people:p.data||[], links:l.data||[] };
}
export async function savePerson(networkId, record) {
  const payload = { network_id:networkId, full_name:record.full_name.trim(), birth_date:record.birth_date||null, sex:record.sex||null, photo_url:record.photo_url||null, notes:record.notes||null, deceased:!!record.deceased };
  if (record.id) { const {error} = await db.from('ft3_people').update(payload).eq('id',record.id); if (error) throw error; return record.id; }
  const {data,error} = await db.from('ft3_people').insert(payload).select('id').single(); if (error) throw error; return data.id;
}
export async function deletePerson(networkId,id) { const {error}=await db.from('ft3_people').delete().eq('network_id',networkId).eq('id',id); if(error)throw error; }
export async function createInvite(networkId) { const {data,error}=await db.rpc('ft3_create_invite',{p_network_id:networkId}); if(error)throw error; return data; }
export async function previewInvite(token) { const {data,error}=await db.rpc('ft3_preview_invite',{p_token:token}); if(error)throw error; if(!data)throw new Error('This invitation is invalid or has expired.'); return data; }
export async function joinInvite(token) { const {data,error}=await db.rpc('ft3_join_invite',{p_token:token}); if(error)throw error; if(!data)throw new Error('Could not join this family network.'); return data; }
