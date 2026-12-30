import { list, put } from '@vercel/blob';
import { STORE_ID, blobUrl, isLoggedIn } from './_auth.js';

// Listing the storage is an "advanced operation" (2,000 a month on the free plan) and was done at every opening of the
// portal. The list is now kept in a small file: reading it is a simple operation (10,000 a month). It is made again
// only after an upload (POST), or when it does not exist yet.
const INDEX = 'portal/index.json';

async function makeIndex() {
  const { blobs } = await list({ prefix: 'portal/', storeId: STORE_ID });
  const files = {};
  for (const blob of blobs) {
    if (blob.pathname === INDEX) continue;
    files[blob.pathname] = { url: blob.url, uploadedAt: blob.uploadedAt, size: blob.size };
  }
  await put(INDEX, JSON.stringify(files), {
    access: 'public',
    storeId: STORE_ID,
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
  return files;
}

async function readIndex() {
  const url = blobUrl(INDEX);
  if (!url) return null;
  const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Storage answered ${res.status}: ${(await res.text()).slice(0, 100)}`);
  return res.json();
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!isLoggedIn(req)) {
    if (req.method === 'POST') return res.status(401).json({ error: 'Log in first' });
    // Only the calendar, for make_as_on_sheet.py; the addresses of the other files stay unknown
    const origin = `${req.headers['x-forwarded-proto'] || 'https'}://${req.headers['x-forwarded-host'] || req.headers.host}`;
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    return res.status(200).json({ ok: true, locked: true, files: { 'portal/office-calendar.json': { url: `${origin}/api/calendar` } } });
  }

  try {
    const files = req.method === 'POST' ? await makeIndex() : (await readIndex()) || (await makeIndex());
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    return res.status(200).json({ ok: true, files });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error?.message || 'Failed to load portal data' });
  }
}
