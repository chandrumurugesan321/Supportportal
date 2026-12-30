import { put } from '@vercel/blob';

// Saves one file of the shared data: PUT /api/blob-upload?path=portal/x.json, the file itself as the body.
// The server saves it, because a Blob store connected without BLOB_READ_WRITE_TOKEN (the present way of Vercel)
// cannot give the browser a permission of its own. Vercel accepts up to 4.5 MB here; the files are gzipped.

const ALLOWED_PATHS = new Set([
  'portal/main-session.json',
  'portal/all-support.json',
  'portal/escalation-wednesday.json',
  'portal/escalation-friday.json',
  'portal/support-review.json',
  'portal/temp-sol-registry.json',
  'portal/reopen-status.json',
  'portal/temp-sol-analysis.json',
  'portal/target-dates.json',
  'portal/support-tat.json',
  'portal/office-calendar.json',
]);
// The name depends on the prefix typed when the store was connected in Vercel: BLOB (normal) or BLOB_READ_WRITE_TOKEN
const STORE_ID = process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN_STORE_ID;
const ALLOWED_TYPES = new Set(['application/json', 'application/gzip']);

export default async function handler(req, res) {
  if (req.method !== 'PUT') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    let from = '';
    try {
      from = new URL(req.headers.origin || '').host;
    } catch {
      // no origin: not sent by the portal page
    }
    if (!from || from !== (req.headers['x-forwarded-host'] || req.headers.host)) {
      return res.status(403).json({ error: 'Uploads are accepted only from the portal' });
    }
    const path = new URL(req.url, 'http://portal').searchParams.get('path') || '';
    if (!ALLOWED_PATHS.has(path)) return res.status(400).json({ error: `Unsupported upload path: ${path}` });
    const contentType = req.headers['content-type'] || '';
    if (!ALLOWED_TYPES.has(contentType)) return res.status(415).json({ error: `Unsupported type: ${contentType}` });

    const parts = [];
    for await (const part of req) parts.push(part);
    const body = Buffer.concat(parts);
    if (body.length === 0) return res.status(400).json({ error: 'The file is empty' });

    await put(path, body, {
      access: 'public',
      storeId: STORE_ID,
      contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60,
    });
    return res.status(200).json({ ok: true });
  } catch (error) {
    return res.status(500).json({ error: error?.message || 'Blob upload failed' });
  }
}
