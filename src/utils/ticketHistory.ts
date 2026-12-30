import * as XLSX from 'xlsx';
import { momentOf, officeMinutesBetween, type OfficeCalendar } from './officeCalendar';

/** One update of a ticket, as in the history of the Ticket Status Update screen of the ticketing system. */
export interface TicketUpdate {
  on: string; // dd/mm/yyyy hh:mm AM/PM
  by: string;
  action: string;
  status: string;
  assignedTo: string;
  details: string;
  rootCause: string;
  liveStoppage: boolean;
  tempSolution: boolean;
  attachments: number;
}

/** ticket number in lower case -> its updates, oldest first */
export type TicketHistoryData = Map<string, TicketUpdate[]>;

/** One stay of the ticket with a department: from the update that sent it there until the next move */
export interface TicketStay {
  dept: string;
  from: Date | null; // null = from the raised date, there was no update yet
  to: Date | null; // null = still there
  minutes: number | null; // office time; null = closed there, or an update without a readable date
  updates: TicketUpdate[]; // oldest first
}

/**
 * The way of a ticket through the departments, oldest first. `made` = when the sheet was made (the present stay counts until then), null for closed tickets.
 * `total` = Overall Aging of an open ticket: the part before the first update is with Support, as in Pending Path, so all stays together give the total.
 */
export function ticketStays(updates: TicketUpdate[], calendar: OfficeCalendar, made: Date | null, total: number | null): TicketStay[] {
  const stays: TicketStay[] = [];
  updates.forEach(u => {
    const dept = u.action || 'Not assigned';
    const last = stays[stays.length - 1];
    if (last?.dept === dept) last.updates.push(u);
    else stays.push({ dept, from: momentOf(u.on), to: null, minutes: null, updates: [u] });
  });
  stays.forEach((s, i) => {
    const next = stays[i + 1];
    s.to = next ? next.from : null;
    const end = next ? next.from : made;
    s.minutes = s.from && end ? officeMinutesBetween(calendar, s.from, end) : null;
  });
  if (total !== null && stays.length > 0 && stays.every(s => s.minutes !== null)) {
    const before = total - stays.reduce((n, s) => n + s.minutes!, 0);
    if (before > 0 && stays[0].dept === 'Support') stays[0].minutes! += before;
    else if (before > 0) stays.unshift({ dept: 'Support', from: null, to: stays[0].from, minutes: before, updates: [] });
  }
  return stays;
}

/**
 * The comments can hold passwords and client contacts, and the portal has no login.
 * So the history stays in this browser (IndexedDB). Never send it to the cloud (cloudSync).
 */
const DB = 'it_portal_ticket_history_db';
const STORE = 'history';

const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Reads the "Ticket History" tab. Null when the sheet was made before that tab existed. */
export async function parseTicketHistoryFile(file: File): Promise<TicketHistoryData | null> {
  const bytes = await file.arrayBuffer();
  const sheetName = XLSX.read(bytes, { type: 'array', bookSheets: true }).SheetNames.find(n => norm(n) === 'tickethistory');
  if (!sheetName) return null;
  const workbook = XLSX.read(bytes, { type: 'array', sheets: sheetName }); // only this tab
  const raw = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], { header: 1, defval: '' });
  const headers = (raw[0] || []).map(norm);
  const missing = ['Ticket No', 'Updated On', 'Updated By', 'Action', 'Status', 'Details'].filter(h => !headers.includes(norm(h)));
  if (missing.length > 0) throw new Error(`Ticket History: missing column(s) ${missing.join(', ')}.`);

  const data: TicketHistoryData = new Map();
  raw.slice(1).forEach(r => {
    const text = (h: string) => String(r[headers.indexOf(norm(h))] ?? '').trim();
    const key = text('Ticket No').toLowerCase();
    if (!key) return;
    const update: TicketUpdate = {
      on: text('Updated On'),
      by: text('Updated By'),
      action: text('Action'),
      status: text('Status'),
      assignedTo: text('Assigned To'),
      details: text('Details'),
      rootCause: text('Root Cause'),
      liveStoppage: text('Live Stoppage').toLowerCase() === 'yes',
      tempSolution: text('Temp Solution').toLowerCase() === 'yes',
      attachments: Number(text('Attachments')) || 0,
    };
    const list = data.get(key);
    if (list) list.push(update);
    else data.set(key, [update]);
  });
  return data;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Replaces the history kept in this browser. Null (a sheet without the tab) clears it, so old history is not shown with new tickets. */
export async function saveTicketHistory(data: TicketHistoryData | null): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    store.clear();
    data?.forEach((updates, ticketNo) => store.put(updates, ticketNo));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }).finally(() => db.close());
}

export async function loadTicketHistory(ticketNo: string): Promise<TicketUpdate[]> {
  const db = await openDb();
  return new Promise<TicketUpdate[]>((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(ticketNo.trim().toLowerCase());
    req.onsuccess = () => resolve((req.result as TicketUpdate[] | undefined) ?? []);
    req.onerror = () => reject(req.error);
  }).finally(() => db.close());
}
