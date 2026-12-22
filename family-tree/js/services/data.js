import { db } from './supabase.js';

/*
 * Always reconnect to an existing family network first.
 * The SQL RPC checks both owner_id and active memberships, and only creates
 * a new network if the signed-in user genuinely has no existing network.
 */
export async function getOrCreateNetwork(user) {
  if (!user?.id) throw new Error('Please sign in before loading your family tree.');
  const { data: networkId, error } = await db.rpc('ft3_get_or_create_network');
  if (error) {
    console.error('Could not reconnect to the existing family network:', error);
    throw new Error(
      'Could not find your saved family tree. Please run the persistence SQL migration in Supabase, then sign in again. Your existing records have not been deleted.'
    );
  }
  if (!networkId) {
    throw new Error('Supabase did not return your saved family network. No new tree was created.');
  }
  return networkId;
}

export async function loadNetwork(networkId) {
  const [p, l] = await Promise.all([
    db.from('ft3_people').select('*').eq('network_id', networkId).order('created_at'),
    db.from('ft3_relationships').select('*').eq('network_id', networkId)
  ]);
  if (p.error) throw p.error;
  if (l.error) throw l.error;
  return { people: p.data || [], links: l.data || [] };
}

export async function savePerson(networkId, record) {
  const payload = {
    network_id: networkId,
    full_name: record.full_name.trim(),
    birth_date: record.birth_date || null,
    sex: record.sex || null,
    photo_url: record.photo_url || null,
    notes: record.notes || null,
    deceased: !!record.deceased
  };
  if (record.id) {
    const { error } = await db.from('ft3_people').update(payload).eq('id', record.id);
    if (error) throw error;
    return record.id;
  }
  const { data, error } = await db.from('ft3_people').insert(payload).select('id').single();
  if (error) throw error;
  return data.id;
}

export async function deletePerson(networkId, id) {
  const { error } = await db.from('ft3_people').delete().eq('network_id', networkId).eq('id', id);
  if (error) throw error;
}

export async function createInvite(networkId) {
  const { data, error } = await db.rpc('ft3_create_invite', { p_network_id: networkId });
  if (error) throw error;
  return data;
}

export async function previewInvite(token) {
  const { data, error } = await db.rpc('ft3_preview_invite', { p_token: token });
  if (error) throw error;
  if (!data) throw new Error('This invitation is invalid or has expired.');
  return data;
}

export async function joinInvite(token) {
  const { data, error } = await db.rpc('ft3_join_invite', { p_token: token });
  if (error) throw error;
  if (!data) throw new Error('Could not join this family network.');
  return data;
}
