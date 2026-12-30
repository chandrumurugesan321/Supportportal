import { createHmac, scryptSync, timingSafeEqual } from 'node:crypto';

// One password for the whole team, kept only in Vercel (Settings > Environment Variables > PORTAL_PASSWORD), never in
// the code: the repository can be read by others. Changing it there (and a redeploy) logs everybody out.
const COOKIE = 'portal_login';
const DAYS = 7;

let key; // made from the password once for each server start; slow on purpose, so a stolen cookie does not give the password away
const signingKey = () => (key ??= scryptSync(process.env.PORTAL_PASSWORD, 'support-portal-login', 32));
const sign = text => createHmac('sha256', signingKey()).update(text).digest('hex');
const same = (a, b) => {
  const x = createHmac('sha256', 'compare').update(a).digest();
  const y = createHmac('sha256', 'compare').update(b).digest();
  return timingSafeEqual(x, y);
};

export const passwordIsSet = () => Boolean(process.env.PORTAL_PASSWORD);
export const isPassword = text => passwordIsSet() && typeof text === 'string' && same(text, process.env.PORTAL_PASSWORD);

export function loginCookie() {
  const until = String(Date.now() + DAYS * 86_400_000);
  // No Max-Age: the browser forgets it when it is closed. The signed date ends it after 7 days at the latest.
  return `${COOKIE}=${until}.${sign(until)}; Path=/; HttpOnly; Secure; SameSite=Strict`;
}

/** False as well when no password is set: the data then stays closed. */
export function isLoggedIn(req) {
  if (!passwordIsSet()) return false;
  const value = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || '';
  const [until, signature = ''] = value.split('.');
  return /^\d+$/.test(until) && Number(until) > Date.now() && same(signature, sign(until));
}

// The name depends on the prefix typed when the store was connected in Vercel: BLOB (normal) or BLOB_READ_WRITE_TOKEN
export const STORE_ID = process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN_STORE_ID;
/** The address of a stored file. STORE_ID is store_<id>; older stores have only BLOB_READ_WRITE_TOKEN = vercel_blob_rw_<id>_<secret> */
export function blobUrl(path) {
  const id = (STORE_ID || '').replace(/^store_/, '') || (process.env.BLOB_READ_WRITE_TOKEN || '').split('_')[3];
  return id ? `https://${id.toLowerCase()}.public.blob.vercel-storage.com/${path}` : null;
}
