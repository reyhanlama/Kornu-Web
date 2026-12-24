import { cloudConfig } from './config.js';
import { createClient } from './vendor/supabase-client.js';

const configured = Boolean(cloudConfig.url && cloudConfig.key);
const client = configured ? createClient(cloudConfig.url, cloudConfig.key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
}) : null;

function requireClient() {
  if (!client) throw new Error('Kornu account storage has not been configured yet.');
  return client;
}

function assetPath(userID, assetKey) {
  const match = /^([a-f0-9-]{36}):image:(\d+)$/.exec(assetKey);
  if (!match) throw new Error('This image has an invalid storage key.');
  return `${userID}/${match[1]}/${match[2]}`;
}
function bookPath(userID, readingID) {
  if (!/^[a-f0-9-]{36}$/i.test(readingID)) throw new Error('This book has an invalid storage key.');
  return `${userID}/${readingID}/book`;
}

export const cloud = {
  configured,
  async session() {
    if (!client) return null;
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    return data.session;
  },
  onAuthChange(callback) {
    if (!client) return;
    return client.auth.onAuthStateChange((event, session) => {
      if (['INITIAL_SESSION', 'SIGNED_IN', 'SIGNED_OUT'].includes(event)) queueMicrotask(() => callback(session?.user || null));
    });
  },
  async signIn() {
    const { error } = await requireClient().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.origin + location.pathname }
    });
    if (error) throw error;
  },
  async signOut() {
    const { error } = await requireClient().auth.signOut({ scope: 'local' });
    if (error) throw error;
  },
  async readings(ids = null) {
    const rows = [];
    for (let start = 0;; start += 500) {
      let ask = requireClient().from('kornu_readings').select('*');
      if (ids) ask = ask.in('reading_id', ids);
      const { data, error } = await ask.order('updated_at', { ascending: true }).order('reading_id').range(start, start + 499);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 500) return rows;
    }
  },
  // Small enough to ask often: which readings have changed, not what is in them.
  async revisions() {
    const rows = [];
    for (let start = 0;; start += 1000) {
      const { data, error } = await requireClient().from('kornu_readings').select('reading_id,revision').order('reading_id').range(start, start + 999);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 1000) return rows;
    }
  },
  async saveReading(userID, readingID, payload, expectedRevision = null) {
    const { data, error } = await requireClient().rpc('save_kornu_reading', {
      p_reading_id: readingID, p_data: payload, p_expected_revision: expectedRevision
    });
    if (error) {
      if (error.code === 'PGRST202' || error.code === '42883') throw new Error('Profile sync needs the latest Kornu storage update. Your changes stay on this device.');
      throw error;
    }
    return data;
  },
  // Handwriting from the iPad. The web only reads it. `since` asks for what changed after a moment.
  async ink(since = '', ids = null) {
    const rows = [];
    for (let start = 0;; start += 200) {
      let ask = requireClient().from('kornu_ink').select('id,reading_id,edited_at,deleted,anchor,strokes,updated_at');
      if (since) ask = ask.gte('updated_at', since);
      if (ids) ask = ask.in('id', ids);
      const { data, error } = await ask.order('updated_at').order('id').range(start, start + 199);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 200) return rows;
    }
  },
  // Calls back with the id of each piece of handwriting as it is saved, and with whether the live connection is up.
  watchInk(userID, onChange, onState) {
    const channel = requireClient().channel('kornu-ink').on('postgres_changes', { event:'*', schema:'public', table:'kornu_ink', filter:`user_id=eq.${userID}` },
      change => { if (change.new?.id) onChange(change.new.id); }).subscribe(state => onState(state === 'SUBSCRIBED'));
    return () => { client.removeChannel(channel); };
  },
  async uploadAsset(userID, assetKey, blob) {
    const { error } = await requireClient().storage.from('kornu-assets').upload(assetPath(userID, assetKey), blob, {
      upsert: false, contentType: blob.type || 'application/octet-stream'
    });
    if (error && String(error.statusCode) !== '409' && error.error !== 'Duplicate') throw error;
  },
  async downloadAsset(userID, assetKey) {
    const { data, error } = await requireClient().storage.from('kornu-assets').download(assetPath(userID, assetKey));
    if (error) throw error;
    return data;
  },
  async uploadBook(userID, readingID, blob) {
    const { error } = await requireClient().storage.from('kornu-assets').upload(bookPath(userID, readingID), blob, {
      upsert: false, contentType: blob.type || 'application/octet-stream'
    });
    if (error && String(error.statusCode) !== '409' && error.error !== 'Duplicate') throw error;
  },
  async downloadBook(userID, readingID) {
    const { data, error } = await requireClient().storage.from('kornu-assets').download(bookPath(userID, readingID));
    if (error) throw error;
    return data;
  }
};
