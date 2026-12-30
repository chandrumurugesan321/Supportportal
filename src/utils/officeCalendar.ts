import { useEffect, useState } from 'react';
import { fetchPortalJson, fetchPortalManifest, isCopyLoaded, markCopyLoaded, uploadPortalJson } from './cloudSync';

/**
 * Office Calendar: leave days, extra working days and office timing, one list for everybody.
 * "download sheets" reads it from the portal and works out all office times with it (function `office` in make_as_on_sheet.py).
 * A day that is not in the list follows the normal rule: Sundays and the 2nd Saturday are leave.
 */
export interface OfficeTiming {
  start: string; // HH:MM, 24 hours
  end: string;
  lunchStart: string; // both empty = no lunch break
  lunchEnd: string;
}

/** Timing used from a date on, until the next one. The first has from = '' (all days before). */
export interface TimingPeriod extends OfficeTiming {
  from: string; // YYYY-MM-DD
}

export interface CalendarDay {
  date: string; // YYYY-MM-DD
  type: 'Leave' | 'Working';
  timing?: OfficeTiming; // only for a Working day with its own timing
  reason: string;
  at?: string; // when it was set
  swapWith?: string; // exchanged with this date (a leave day and a day worked instead): set and removed together
}

export interface CalendarLog {
  at: string;
  text: string;
  affects: string; // first date whose office time changes; '' = any
  before: { timings: TimingPeriod[]; days: CalendarDay[] };
}

export interface OfficeCalendar {
  timings: TimingPeriod[];
  days: CalendarDay[];
  log: CalendarLog[]; // newest first
  updatedAt: string;
}

export const DEFAULT_TIMING: OfficeTiming = { start: '09:00', end: '18:00', lunchStart: '13:00', lunchEnd: '14:00' };
const EMPTY: OfficeCalendar = { timings: [{ from: '', ...DEFAULT_TIMING }], days: [], log: [], updatedAt: '' };
const LOG_SIZE = 50;
const STORAGE_KEY = 'it_portal_office_calendar_v1';
const CALENDAR_EVENT = 'office-calendar-updated';
const PATH = 'portal/office-calendar.json';

let last: { raw: string | null; calendar: OfficeCalendar } = { raw: null, calendar: EMPTY };
/** The same object until the calendar changes. */
export const loadCalendar = (): OfficeCalendar => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== last.raw) {
      const saved = JSON.parse(raw || 'null');
      last = { raw, calendar: saved?.timings?.length && Array.isArray(saved.days) ? { ...EMPTY, ...saved } : EMPTY };
    }
    return last.calendar;
  } catch {
    return EMPTY;
  }
};

const keep = (c: OfficeCalendar) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(c));
  window.dispatchEvent(new CustomEvent(CALENDAR_EVENT));
};

/** The newest list from the online storage. Null = the storage cannot be reached. `always`: read it also when this version is already here. */
export async function refreshCalendar(always = false): Promise<OfficeCalendar | null> {
  const files = await fetchPortalManifest();
  if (!files) return null;
  const local = loadCalendar();
  if (!files[PATH]) return local;
  if (!always && isCopyLoaded(PATH, files[PATH], local.updatedAt)) return local;
  const online = await fetchPortalJson<OfficeCalendar>(files[PATH].url);
  if (!online?.timings?.length || !Array.isArray(online.days)) return null;
  if (online.updatedAt === local.updatedAt) markCopyLoaded(PATH, files[PATH], online.updatedAt);
  if (online.updatedAt <= local.updatedAt) return local; // storage can still give the version before our own save
  keep(online);
  markCopyLoaded(PATH, files[PATH], online.updatedAt);
  return online;
}

/** Changes the newest list and saves it for everybody. Returns the message to show; throws when it is not saved. */
export async function changeCalendar(
  text: string,
  affects: string,
  change: (c: OfficeCalendar) => Pick<OfficeCalendar, 'timings' | 'days'>
): Promise<string> {
  const online = await refreshCalendar(true);
  if (!online && !import.meta.env.DEV) throw new Error('Not saved: the online storage did not answer. Check the network and try again.');
  const now = online ?? loadCalendar();
  const changed = change(now);
  const at = new Date().toISOString();
  const next: OfficeCalendar = {
    timings: [...changed.timings].sort((a, b) => a.from.localeCompare(b.from)),
    days: [...changed.days].sort((a, b) => a.date.localeCompare(b.date)),
    log: [{ at, text, affects, before: { timings: now.timings, days: now.days } }, ...now.log].slice(0, LOG_SIZE),
    updatedAt: at,
  };
  if (online && !(await uploadPortalJson(PATH, next))) throw new Error('Not saved: the online storage did not accept it. Try again.');
  keep(next);
  return online ? 'Saved for everybody.' : 'Saved in this browser only (local test, no online storage).';
}

export const useOfficeCalendar = (): OfficeCalendar => {
  const [calendar, setCalendar] = useState(loadCalendar);
  useEffect(() => {
    const read = () => setCalendar(loadCalendar());
    window.addEventListener(CALENDAR_EVENT, read);
    return () => window.removeEventListener(CALENDAR_EVENT, read);
  }, []);
  return calendar;
};

const pad = (n: number) => String(n).padStart(2, '0');
export const isoDay = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const asDate = (iso: string): Date => new Date(`${iso}T00:00`);

/** Normal rule: Sundays and the 2nd Saturday are leave. */
export const isNormalLeave = (iso: string): boolean => {
  const d = asDate(iso);
  return d.getDay() === 0 || (d.getDay() === 6 && d.getDate() >= 8 && d.getDate() <= 14);
};

type Rules = Pick<OfficeCalendar, 'timings' | 'days'>;

export const timingOn = (c: Rules, iso: string): OfficeTiming => {
  const { start, end, lunchStart, lunchEnd } = [...c.timings].reverse().find(t => t.from <= iso) ?? c.timings[0];
  return { start, end, lunchStart, lunchEnd };
};

export const sameTiming = (a: OfficeTiming, b: OfficeTiming) =>
  a.start === b.start && a.end === b.end && a.lunchStart === b.lunchStart && a.lunchEnd === b.lunchEnd;

/** What is wrong with a timing, or '' */
export const timingError = (t: OfficeTiming): string => {
  if (!t.start || !t.end) return 'Enter the start and end time.';
  if (t.start >= t.end) return 'End time must be after the start time.';
  if (Boolean(t.lunchStart) !== Boolean(t.lunchEnd)) return 'Enter both lunch times, or leave both empty.';
  if (t.lunchStart && !(t.start <= t.lunchStart && t.lunchStart < t.lunchEnd && t.lunchEnd <= t.end)) return 'Lunch must be inside the office time.';
  return '';
};

const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
};
export const showTiming = (t: OfficeTiming): string =>
  `${clock(t.start)} – ${clock(t.end)}${t.lunchStart ? `, lunch ${clock(t.lunchStart)} – ${clock(t.lunchEnd)}` : ', no lunch break'}`;

/** "9 AM – 6 PM" */
export const shortTiming = (t: OfficeTiming): string => `${clock(t.start)} – ${clock(t.end)}`.replace(/:00/g, '');

const minutes = (hhmm: string) => (hhmm ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) : 0);
export const officeMinutes = (t: OfficeTiming): number => minutes(t.end) - minutes(t.start) - (minutes(t.lunchEnd) - minutes(t.lunchStart));
export const officeHours = (t: OfficeTiming): string => {
  const m = officeMinutes(t);
  return m % 60 ? `${Math.floor(m / 60)}h ${pad(m % 60)}m` : `${m / 60} hours`;
};

/** When a sheet was downloaded, from its name (Dashboard_Sheet_28-12-2026_11-07-AM). Null when the name has no time. */
export const sheetTimeOf = (fileName: string): Date | null => {
  const m = fileName.match(/(\d{2})-(\d{2})-(\d{4})_(\d{2})-(\d{2})-(AM|PM)/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1], (+m[4] % 12) + (m[6] === 'PM' ? 12 : 0), +m[5]) : null;
};

/** When a sheet was made: from its name, else the upload time. */
export const sheetMade = (fileName: string, uploadedAt: Date | string): Date => sheetTimeOf(fileName) ?? new Date(uploadedAt);

/** Office minutes counted from a fixed day on: at(moment) = minutes until then, moment(minutes) = the way back. */
interface OfficeClock {
  at: (d: Date) => number;
  moment: (minutes: number) => Date;
}
const clocks = new WeakMap<Rules, OfficeClock>();

/** Same rule as `sessions` / `office` in make_as_on_sheet.py. */
const clockOf = (c: Rules): OfficeClock => {
  const known = clocks.get(c);
  if (known) return known;
  const changed = new Map(c.days.map(d => [d.date, d]));
  const dayCount = Math.ceil((Date.now() - new Date(2012, 0, 1).getTime()) / 86400000) + 400;
  const parts: Array<Array<[number, number]>> = []; // office hours of each day, in minutes of the day
  const before = [0]; // office minutes before each day
  for (let i = 0; i < dayCount; i++) {
    const iso = isoDay(new Date(2012, 0, 1 + i));
    const day = changed.get(iso);
    const leave = day ? day.type === 'Leave' : isNormalLeave(iso);
    const t = day?.timing ?? timingOn(c, iso);
    parts.push(leave ? [] : t.lunchStart
      ? [[minutes(t.start), minutes(t.lunchStart)], [minutes(t.lunchEnd), minutes(t.end)]]
      : [[minutes(t.start), minutes(t.end)]]);
    before.push(before[i] + parts[i].reduce((n, [a, b]) => n + b - a, 0));
  }
  const clock: OfficeClock = {
    at: d => {
      const i = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2012, 0, 1)) / 86400000);
      if (i < 0) return 0;
      if (i >= dayCount) return before[dayCount];
      const m = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
      return before[i] + parts[i].reduce((n, [a, b]) => n + Math.max(0, Math.min(b, m) - a), 0);
    },
    moment: total => {
      let low = 0;
      let high = dayCount - 1;
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (before[mid] <= total) low = mid; else high = mid - 1;
      }
      let rest = Math.max(0, total) - before[low];
      const part = parts[low].find(([a, b]) => { if (rest < b - a) return true; rest -= b - a; return false; });
      return new Date(2012, 0, 1 + low, 0, part ? part[0] + rest : 24 * 60);
    },
  };
  clocks.set(c, clock);
  return clock;
};

/** Office minutes between two moments by a calendar; 0 when they are the wrong way round. */
export const officeMinutesBetween = (c: OfficeCalendar, from: Date, to: Date): number => {
  const clock = clockOf(c);
  return Math.max(0, Math.round(clock.at(to) - clock.at(from)));
};

/** Whole office days (8 hours) from a date until yesterday, by the Office Calendar: for dates without a clock time. */
export const officeDaysSince = (from: Date): number => {
  const today = new Date();
  const clock = clockOf(loadCalendar());
  return Math.max(0, Math.floor((clock.at(new Date(today.getFullYear(), today.getMonth(), today.getDate())) - clock.at(from)) / 480));
};

/**
 * The times in a sheet follow the calendar of the moment it was made. When the calendar was changed after that, only the difference is
 * added or taken away, so the portal shows the new calendar at once and a new sheet gives the same.
 */
export interface CalendarShift {
  /** New minutes of the time between two moments */
  between: (from: Date, to: Date, minutes: number) => number;
  /** New minutes of stays that follow each other and end at `to`; `from` = start of the first one, when it is known */
  stays: (list: number[], to: Date, from?: Date) => number[];
}

/** Null when the times of the sheet are still right. */
export const calendarShift = (c: OfficeCalendar, made: Date): CalendarShift | null => {
  const newer = c.log.filter(l => new Date(l.at) > made); // newest first
  if (!newer.some(l => l.affects <= isoDay(made))) return null;
  const was = clockOf(newer[newer.length - 1].before);
  const now = clockOf(c);
  const between: CalendarShift['between'] = (from, to, minutes) =>
    Math.max(0, Math.round(minutes + (now.at(to) - now.at(from)) - (was.at(to) - was.at(from))));
  return {
    between,
    stays: (list, to, from) => {
      let end = to;
      return list.reduceRight<number[]>((done, minutes, i) => {
        const back = was.moment(was.at(end) - minutes);
        const start = i === 0 && from ? from : back < end ? back : end;
        done.unshift(between(start, end, minutes));
        end = start;
        return done;
      }, []);
    },
  };
};

/** "Support Pending 10h 05m > Dev Pending 32h 00m" with the times of the new calendar; other texts stay as they are. */
export const shiftPath = (path: string, shift: CalendarShift, to: Date, from?: Date): string => {
  const steps = path.split(' > ').map(s => s.trim().match(/^(.+) (\d+)h (\d{2})m$/));
  if (!steps.every(Boolean)) return path;
  const times = shift.stays(steps.map(m => Number(m![2]) * 60 + Number(m![3])), to, from);
  return steps.map((m, i) => `${m![1]} ${Math.floor(times[i] / 60)}h ${pad(times[i] % 60)}m`).join(' > ');
};

/** "23/12/2026 06:05 PM" */
export const momentOf = (text: string): Date | null => {
  const m = text.match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}) (AM|PM)$/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1], (+m[4] % 12) + (m[6] === 'PM' ? 12 : 0), +m[5]) : null;
};
