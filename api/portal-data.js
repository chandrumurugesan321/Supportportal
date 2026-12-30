import { list, put } from '@vercel/blob';

// Listing the storage is an "advanced operation" (2,000 a month on the free plan) and was done at every opening of the
// portal. The list is now kept in a small file: reading it is a simple operation (10,000 a month). It is made again
// only after an upload (POST), or when it does not exist yet.
const INDEX = 'portal/index.json';
// The name depends on the prefix typed when the store was connected in Vercel: BLOB (normal) or BLOB_READ_WRITE_TOKEN
const STORE_ID = process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN_STORE_ID;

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
  // STORE_ID = store_<store id>; older stores have only BLOB_READ_WRITE_TOKEN = vercel_blob_rw_<store id>_<secret>
  const storeId = (STORE_ID || '').replace(/^store_/, '') || (process.env.BLOB_READ_WRITE_TOKEN || '').split('_')[3];
  if (!storeId) return null;
  const url = `https://${storeId.toLowerCase()}.public.blob.vercel-storage.com/${INDEX}`;
  const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Storage answered ${res.status}: ${(await res.text()).slice(0, 100)}`);
  return res.json();
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const files = req.method === 'POST' ? await makeIndex() : (await readIndex()) || (await makeIndex());
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    return res.status(200).json({ ok: true, files });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error?.message || 'Failed to load portal data' });
  }
}
