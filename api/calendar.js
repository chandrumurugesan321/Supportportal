import { blobUrl } from './_auth.js';

// The Office Calendar (leave days and office time only, no client data) is open without the password:
// make_as_on_sheet.py reads it when the team makes the daily sheet.
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const url = blobUrl('portal/office-calendar.json');
    const file = url && (await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' }));
    if (!file || file.status === 404) return res.status(404).json({ error: 'No calendar yet' });
    if (!file.ok) throw new Error(`Storage answered ${file.status}`);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(await file.json());
  } catch (error) {
    return res.status(500).json({ error: error?.message || 'Failed to load the calendar' });
  }
}
