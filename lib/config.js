/* Mavan — public settings for the creator pages (GET /api/config).

   Returns the Supabase project URL and its public (anon / publishable) key.
   These two values are safe to show in a browser: what each person can read or
   change is enforced by the database rules in supabase/creators.sql.

   Environment variables (set on the host):
     SUPABASE_URL        e.g. https://abcd1234.supabase.co
     SUPABASE_ANON_KEY   the project's anon or publishable key (never the service_role key)
*/

export function handleConfig({ method, env }) {
  if (method !== 'GET') return { status: 405, body: { ok: false }, headers: { Allow: 'GET' } };
  const url = String(env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = String(env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY || '').trim();
  const valid = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) && anonKey.length > 20 && !/service_role|sb_secret_/i.test(anonKey);
  return {
    status: 200,
    body: valid ? { configured: true, url, anonKey } : { configured: false },
    headers: { 'Cache-Control': 'public, max-age=300' },
  };
}
