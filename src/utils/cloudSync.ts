export type PortalBlobPath =
  | 'portal/main-session.json'
  | 'portal/all-support.json'
  | 'portal/escalation-wednesday.json'
  | 'portal/escalation-friday.json'
  | 'portal/support-review.json'
  | 'portal/temp-sol-registry.json'
  | 'portal/reopen-status.json'
  | 'portal/temp-sol-analysis.json'
  | 'portal/target-dates.json'
  | 'portal/support-tat.json'
  | 'portal/office-calendar.json';

// These five files of one Dashboard Sheet are saved together as one file, so that every computer needs fewer requests
// (Vercel counts each one). Only a sheet that has all five is saved this way. Otherwise each part is saved on its own,
// and a part that is missing in the sheet keeps its older online copy. For each part the newer of the two copies counts.
const SHEET_FILE = 'portal/sheet.json';
const MAIN_PART: PortalBlobPath = 'portal/main-session.json';
const SHEET_PARTS: PortalBlobPath[] = [
  'portal/temp-sol-registry.json',
  'portal/reopen-status.json',
  'portal/temp-sol-analysis.json',
  'portal/support-tat.json',
  MAIN_PART,
];
// How long a part waits for the others: long while the sheet is still being read (its main part has not come yet)
const WAIT_READING_MS = 30_000;
const WAIT_REST_MS = 5_000;

export interface PortalBlobEntry {
  url: string;
  uploadedAt: string;
  size: number;
}

/** The login has ended (or the password was changed): LoginGate then asks for the password again */
export const LOCKED_EVENT = 'portal-locked';
const locked = () => window.dispatchEvent(new CustomEvent(LOCKED_EVENT));

const COMPRESS_FROM = 50 * 1024;

/** Larger files are stored gzipped (about a tenth of the size). The calendar stays plain: make_as_on_sheet.py reads it. */
async function packJson(pathname: string, json: string): Promise<Blob> {
  const plain = new Blob([json], { type: 'application/json' });
  if (pathname === 'portal/office-calendar.json' || plain.size < COMPRESS_FROM || typeof CompressionStream === 'undefined') return plain;
  const packed = await new Response(plain.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  return new Blob([packed], { type: 'application/gzip' });
}

/** Reads a gzipped file and also a plain one (older uploads); told apart by the first two bytes of gzip */
async function unpackJson<T>(res: Response): Promise<T> {
  const bytes = await res.arrayBuffer();
  const head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(bytes)) as T;
  return (await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()) as T;
}

// After the last file of an upload the server makes the list of online files again (see api/portal-data.js)
let uploadsRunning = 0;
let listTimer: ReturnType<typeof setTimeout> | undefined;
let listMaking: Promise<void> = Promise.resolve();

async function makeList(): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if ((await fetch('/api/portal-data', { method: 'POST', keepalive: true })).ok) return;
    } catch {
      // try again
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  console.warn('[CloudSync] The list of online files could not be made again');
}

function uploadEnded(): void {
  uploadsRunning--;
  clearTimeout(listTimer);
  listTimer = setTimeout(() => {
    if (uploadsRunning > 0) return; // the last one does it
    manifest = null;
    listMaking = listMaking.then(makeList);
  }, 300);
}

export function uploadPortalJson(pathname: PortalBlobPath, data: unknown): Promise<boolean> {
  const json = JSON.stringify(data);
  return SHEET_PARTS.includes(pathname) ? holdPart(pathname, json) : saveFile(pathname, json);
}

interface HeldPart { json: string; done: (saved: boolean) => void }
let held = new Map<PortalBlobPath, HeldPart>();
let holdTimer: ReturnType<typeof setTimeout> | undefined;

/** Keeps the parts of a sheet until all are there, then saves them. */
function holdPart(pathname: PortalBlobPath, json: string): Promise<boolean> {
  return new Promise(done => {
    held.get(pathname)?.done(false); // replaced by a newer one before it was saved
    held.set(pathname, { json, done });
    clearTimeout(holdTimer);
    const alone = pathname === MAIN_PART && held.size === 1; // a change in the portal, not a sheet
    if (alone || held.size === SHEET_PARTS.length) void saveHeld();
    else holdTimer = setTimeout(() => void saveHeld(), held.has(MAIN_PART) ? WAIT_REST_MS : WAIT_READING_MS);
  });
}

async function saveHeld(): Promise<void> {
  const parts = held;
  held = new Map();
  if (parts.size === SHEET_PARTS.length) {
    const json = `{${SHEET_PARTS.map(p => `${JSON.stringify(p)}:${parts.get(p)!.json}`).join(',')}}`;
    if (await saveFile(SHEET_FILE, json)) {
      parts.forEach(part => part.done(true));
      return;
    }
  }
  parts.forEach((part, p) => void saveFile(p, part.json).then(part.done));
}

async function saveFile(pathname: string, json: string): Promise<boolean> {
  uploadsRunning++;
  try {
    const blob = await packJson(pathname, json);
    const res = await fetch(`/api/blob-upload?path=${encodeURIComponent(pathname)}`, {
      method: 'PUT',
      headers: { 'Content-Type': blob.type },
      body: blob,
    });
    if (res.status === 401) locked();
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
    return true;
  } catch (err) {
    console.warn(`[CloudSync] Failed to upload ${pathname}:`, err);
    return false;
  } finally {
    uploadEnded();
  }
}

// Which online copy of a large file this browser already holds. The online time is always a little later than the
// sheet's own time (the upload takes some seconds), so comparing those two downloaded the file again at every opening.
const LOADED_KEY = 'portal_cloud_loaded_v1';

function loadedCopies(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(LOADED_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

/** `held` = the uploadedAt inside the data kept in this browser; a copy that could not be saved here is then loaded again */
export function isCopyLoaded(pathname: PortalBlobPath, entry: PortalBlobEntry, held = ''): boolean {
  return loadedCopies()[pathname] === `${entry.uploadedAt}|${held}`;
}

export function markCopyLoaded(pathname: PortalBlobPath, entry: PortalBlobEntry, held = ''): void {
  try {
    localStorage.setItem(LOADED_KEY, JSON.stringify({ ...loadedCopies(), [pathname]: `${entry.uploadedAt}|${held}` }));
  } catch {
    // not remembered: the file is only downloaded again next time
  }
}

type Manifest = Record<string, PortalBlobEntry> | null;
let manifest: { at: number; files: Promise<Manifest> } | null = null;

/** The online files. The pages that ask within the same 30 seconds share one request. */
export function fetchPortalManifest(): Promise<Manifest> {
  if (!manifest || Date.now() - manifest.at > 30_000) manifest = { at: Date.now(), files: readManifest() };
  return manifest.files;
}

async function readManifest(): Promise<Manifest> {
  try {
    const res = await fetch(`/api/portal-data?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json?.locked) locked();
    if (!json?.ok || json.locked || !json.files) return null;
    return withSheetParts(json.files as Record<string, PortalBlobEntry>);
  } catch {
    return null;
  }
}

/** Lists the parts inside the common file like files of their own, where they are newer than the single file. */
function withSheetParts(files: Record<string, PortalBlobEntry>): Record<string, PortalBlobEntry> {
  const sheet = files[SHEET_FILE];
  if (!sheet) return files;
  const all = { ...files };
  for (const part of SHEET_PARTS) {
    const single = files[part];
    if (!single || new Date(sheet.uploadedAt).getTime() > new Date(single.uploadedAt).getTime()) {
      all[part] = { ...sheet, url: `${sheet.url}#${part}` };
    }
  }
  return all;
}

let sheetFile: { url: string; at: number; data: Promise<Record<string, unknown> | null> } | null = null;

export async function fetchPortalJson<T>(address: string): Promise<T | null> {
  const [url, part] = address.split('#');
  if (!part) return download<T>(url);
  // One download for all its parts
  if (!sheetFile || sheetFile.url !== url || Date.now() - sheetFile.at > 60_000) {
    sheetFile = { url, at: Date.now(), data: download<Record<string, unknown>>(url) };
  }
  const sheet = await sheetFile.data;
  if (!sheet) sheetFile = null; // failed: the next part tries again
  return (sheet?.[part] as T) ?? null;
}

async function download<T>(url: string): Promise<T | null> {
  try {
    const separator = url.includes('?') ? '&' : '?';
    const res = await fetch(`${url}${separator}t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await unpackJson<T>(res);
  } catch {
    return null;
  }
}
