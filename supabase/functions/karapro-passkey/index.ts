// Supabase Edge Function „karapro-passkey“: Passkey-Anmeldung für die KaraPro-Admin-Seite
import * as wa from 'npm:@simplewebauthn/server@14.2.1';
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { makeHandler } from './logic.js';

const ORIGIN = 'https://vnhngy.github.io';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const rpc = async (fn: string, args: Record<string, unknown>) => { const { data, error } = await sb.rpc(fn, args); if (error) throw error; return data; };

const db = {
  adminOk: (pw: unknown) => rpc('karapro_pk_admin_ok', { pw: typeof pw === 'string' ? pw : '' }),
  listCreds: () => rpc('karapro_pk_list_ids', {}).then((r: unknown) => (Array.isArray(r) ? r : []).map((id: string) => ({ id }))),
  addChallenge: (ch: string, kind: string) => rpc('karapro_pk_add_challenge', { ch, kind }),
  takeChallenge: (ch: string, kind: string) => rpc('karapro_pk_take_challenge', { ch, kind }),
  saveCred: (c: { id: string; pub: string; counter: number; name: string }) => rpc('karapro_pk_save', { cid: c.id, pub: c.pub, cnt: c.counter, nm: c.name }),
  getCred: (id: string) => rpc('karapro_pk_get', { cid: id }),
  useCred: (id: string, counter: number) => rpc('karapro_pk_use', { cid: id, cnt: counter }),
  addSession: (hash: string, days: number) => rpc('karapro_pk_add_session', { h: hash, days })
};
const handle = makeHandler({ db, wa, rpID: 'vnhngy.github.io', origins: [ORIGIN] });
const cors = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' };

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return new Response('nur POST', { status: 405, headers: cors });
  let out;
  try {
    const body = await req.json();
    out = await handle(body);
  } catch (_e) { out = { error: 'server' }; }
  return new Response(JSON.stringify(out), { headers: { ...cors, 'Content-Type': 'application/json' } });
});
