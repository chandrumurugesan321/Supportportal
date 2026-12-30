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
async function packJson(pathname: PortalBlobPath, json: string): Promise<Blob> {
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

export async function uploadPortalJson(pathname: PortalBlobPath, data: unknown): Promise<boolean> {
  uploadsRunning++;
  try {
    const blob = await packJson(pathname, JSON.stringify(data));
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
    return json.files as Record<string, PortalBlobEntry>;
  } catch {
    return null;
  }
}

export async function fetchPortalJson<T>(url: string): Promise<T | null> {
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
