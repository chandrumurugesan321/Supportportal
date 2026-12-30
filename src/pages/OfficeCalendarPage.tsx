import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Briefcase, CalendarOff, ChevronDown, ChevronLeft, ChevronRight, Clock, History, LucideIcon, Minus, Pencil, Plus, Sun, X } from 'lucide-react';
import { FILTER_CONTROL } from '../components/FilterControls';
import {
  CalendarDay, OfficeCalendar, OfficeTiming, TimingPeriod, asDate, changeCalendar, isNormalLeave, isoDay, officeHours, officeMinutes, refreshCalendar,
  sameTiming, shortTiming, showTiming, timingError, timingOn, useOfficeCalendar,
} from '../utils/officeCalendar';

type Kind = 'Leave' | 'Working' | 'Half Day';
type Tab = Kind | 'Exchange';

const MAX_DAYS = 31;
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SWAP = 'Instead of 2nd Saturday';
const REASONS = ['New Year', 'Public Holiday', 'Festival'];
/** One colour per kind, the same in the month, the popup, the list and the legend. Days by the normal rule stay white / very light red. */
const KIND_LOOK: Record<Kind, { cell: string; badge: string; on: string; soft: string; text: string }> = {
  Leave: {
    cell: 'bg-[#FDF3F2] border-[#F1CFCB] shadow-[inset_4px_0_0_#B42318]',
    badge: 'bg-[#B42318] text-white',
    on: 'border-[#B42318] bg-[#FDF3F2] text-[#B42318]',
    soft: 'bg-[#FDF3F2]',
    text: 'text-[#B42318]',
  },
  Working: {
    cell: 'bg-[#EFF8F3] border-[#C3E2D1] shadow-[inset_4px_0_0_#1B7A50]',
    badge: 'bg-[#1B7A50] text-white',
    on: 'border-[#1B7A50] bg-[#EFF8F3] text-[#1B7A50]',
    soft: 'bg-[#EFF8F3]',
    text: 'text-[#1B7A50]',
  },
  'Half Day': {
    cell: 'bg-[#FEF8EA] border-[#F0DDB0] shadow-[inset_4px_0_0_#A15C07]',
    badge: 'bg-[#A15C07] text-white',
    on: 'border-[#A15C07] bg-[#FEF8EA] text-[#A15C07]',
    soft: 'bg-[#FEF8EA]',
    text: 'text-[#A15C07]',
  },
};
const NORMAL_LEAVE = 'bg-[#FDF8F7] border-[#F3E3E1]'; // the leave colour, lighter and without stripe or badge
const NORMAL_WORKING = 'bg-white border-slate-200';
const LEGEND: [string, string][] = [
  [NORMAL_WORKING, 'Working'],
  [NORMAL_LEAVE, 'Normal leave (Sunday, 2nd Saturday)'],
  [KIND_LOOK.Leave.cell, 'Added leave'],
  [KIND_LOOK.Working.cell, 'Added working day'],
  [KIND_LOOK['Half Day'].cell, 'Half day'],
];
const TABS: { tab: Tab; icon: LucideIcon; on: string }[] = [
  { tab: 'Leave', icon: CalendarOff, on: KIND_LOOK.Leave.on },
  { tab: 'Working', icon: Briefcase, on: KIND_LOOK.Working.on },
  { tab: 'Half Day', icon: Sun, on: KIND_LOOK['Half Day'].on },
  { tab: 'Exchange', icon: ArrowLeftRight, on: 'border-[#006B81] bg-[#E6F3F6] text-[#006B81]' },
];
const kindOf = (d: CalendarDay): Kind => (d.type === 'Leave' ? 'Leave' : d.timing && !d.timing.lunchStart ? 'Half Day' : 'Working');
const Badge = ({ kind }: { kind: Kind }) => <span className={`shrink-0 px-1.5 py-0.5 rounded text-[11px] leading-none font-semibold ${KIND_LOOK[kind].badge}`}>{kind}</span>;
const isSwapText = (text: string) => /instead of (the )?(2 ?nd|second) sat/i.test(text);
const PRIMARY = 'h-9 px-4 rounded-lg text-xs font-bold text-white bg-[#006B81] hover:bg-[#005567] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const PLAIN = 'h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-50';
const LINK = 'text-xs font-semibold text-[#006B81] hover:underline cursor-pointer disabled:opacity-50';
const INPUT = `${FILTER_CONTROL} !h-9 !bg-white !cursor-text w-full`;
const CARD = 'bg-white rounded-xl border border-slate-200';

const showDay = (iso: string) => asDate(iso).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
const dayMonth = (iso: string) => showDay(iso).slice(0, -5);
const describe = (d: CalendarDay) => `${showDay(d.date)}: ${d.type}${d.timing ? `, ${showTiming(d.timing)}` : ''}`;
const halfDay = (t: OfficeTiming): OfficeTiming => ({ start: t.start, end: t.lunchStart || '13:00', lunchStart: '', lunchEnd: '' });
const secondHalf = (t: OfficeTiming): OfficeTiming => ({ start: t.lunchEnd || '14:00', end: t.end, lunchStart: '', lunchEnd: '' });
const shortHours = (t: OfficeTiming) => officeHours(t).replace(' hours', 'h').replace(/h (\d+)m/, 'h $1m');

/** The calendar is only told what differs from the normal rule. */
const isExtra = (d: CalendarDay) => Boolean(d.timing) || (d.type === 'Leave') !== isNormalLeave(d.date);

/** `count` dates in a row, from the first one. */
const datesFrom = (first: string, count: number): string[] =>
  Array.from({ length: count }, (_, i) => { const d = asDate(first); d.setDate(d.getDate() + i); return isoDay(d); });
/** 1st or 2nd Saturday of the month of a date. */
const saturday = (iso: string, nth: 1 | 2): string => {
  const d = asDate(`${iso.slice(0, 7)}-01`);
  d.setDate(1 + ((6 - d.getDay() + 7) % 7) + (nth - 1) * 7);
  return isoDay(d);
};
const daysApart = (a: string, b: string) => Math.round((asDate(b).getTime() - asDate(a).getTime()) / 86400000);

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="block text-xs font-semibold text-slate-700">
    <span className="block mb-1">{label}</span>
    {children}
  </label>
);

const TimingInputs = ({ value, onChange }: { value: OfficeTiming; onChange: (t: OfficeTiming) => void }) => (
  <div className="grid grid-cols-2 gap-2">
    {([['Start', 'start'], ['End', 'end'], ['Lunch From', 'lunchStart'], ['Lunch To', 'lunchEnd']] as const).map(([label, key]) => (
      <Field key={key} label={label}>
        <input type="time" value={value[key]} onChange={e => onChange({ ...value, [key]: e.target.value })} className={INPUT} />
      </Field>
    ))}
  </div>
);

export const OfficeCalendarPage: React.FC = () => {
  const calendar = useOfficeCalendar();
  const today = isoDay(new Date());
  const [month, setMonth] = useState(today.slice(0, 7));
  const [clicked, setClicked] = useState<string | null>(null); // first date of the open popup
  const [count, setCount] = useState(1); // days in a row
  const [anchor, setAnchor] = useState(''); // date the popup stands beside
  const [drag, setDrag] = useState<{ from: string; to: string } | null>(null); // dates being marked with the mouse
  const sectionRef = useRef<HTMLElement>(null);
  const sideRef = useRef<HTMLDivElement>(null);
  const timingRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>('Leave');
  const [ownTiming, setOwnTiming] = useState<OfficeTiming | null>(null);
  const [editTiming, setEditTiming] = useState(false); // time boxes open
  const [reason, setReason] = useState('');
  const [swapPick, setSwapPick] = useState(''); // the other day, when chosen by hand
  const [period, setPeriod] = useState<TimingPeriod | null>(null); // office timing being added or edited
  const [editing, setEditing] = useState<string | null>(null); // from-date of the timing being edited, null = a new one
  const [showHistory, setShowHistory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => { void refreshCalendar(); }, []);

  const span = drag && [drag.from, drag.to].sort();
  const selected = span ? datesFrom(span[0], daysApart(span[0], span[1]) + 1) : clicked ? datesFrom(clicked, count) : [];

  const extra = useMemo(() => new Map(calendar.days.map(d => [d.date, d])), [calendar.days]);
  const isLeave = (iso: string) => (extra.get(iso)?.type ?? (isNormalLeave(iso) ? 'Leave' : 'Working')) === 'Leave';

  const first = asDate(`${month}-01`);
  const monthName = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const days = Array.from({ length: new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const working = days.filter(d => !isLeave(d));
  const hours = Math.round(working.reduce((sum, d) => sum + officeMinutes(extra.get(d)?.timing ?? timingOn(calendar, d)), 0) / 6) / 10;
  const move = (by: number) => { clear(); setMonth(isoDay(new Date(first.getFullYear(), first.getMonth() + by, 1)).slice(0, 7)); };

  const fail = (text: string) => setMessage({ ok: false, text });
  const save = async (text: string, affects: string, change: Parameters<typeof changeCalendar>[2], done?: () => void) => {
    setBusy(true);
    setMessage(null);
    try {
      const saved = await changeCalendar(text, affects, change);
      done?.();
      setMessage({ ok: true, text: saved });
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Not saved. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const clear = () => { setClicked(null); setCount(1); setReason(''); setSwapPick(''); setEditTiming(false); setOwnTiming(null); setMessage(null); };
  const close = () => {
    const day = clicked;
    clear();
    if (day) document.getElementById(`day-${anchor}`)?.focus();
  };
  const openDay = (iso: string, days = 1, beside = iso) => {
    if (clicked === iso && days === 1) return close();
    // Start with what is set for the day, or with the opposite of the normal rule
    const now = extra.get(iso);
    clear();
    setPeriod(null);
    setClicked(iso);
    setCount(days);
    setAnchor(beside);
    setTab(now ? (now.swapWith ? 'Exchange' : kindOf(now)) : isNormalLeave(iso) ? 'Working' : 'Leave');
    setOwnTiming(now?.timing ?? null);
    setReason(now?.reason ?? '');
  };

  // The popup never covers the chosen dates: right of the calendar in the row of the date, on small screens below the last chosen week
  useLayoutEffect(() => {
    const box = sectionRef.current;
    const popup = popupRef.current;
    const day = clicked && document.getElementById(`day-${anchor}`);
    if (!box || !popup || !day) return;
    const b = box.getBoundingClientRect();
    const beside = sideRef.current!.getBoundingClientRect().left > b.right;
    if (beside) {
      popup.style.width = `${sideRef.current!.offsetWidth}px`;
      popup.style.left = `${b.width + 14}px`;
      popup.style.top = `${Math.max(0, Math.min(day.getBoundingClientRect().top - b.top, b.height - popup.offsetHeight))}px`;
      return;
    }
    const last = [...selected].reverse().map(d => document.getElementById(`day-${d}`)).find(Boolean) ?? day;
    popup.style.width = `${Math.min(340, b.width - 16)}px`;
    popup.style.left = `${Math.max(8, Math.min(day.getBoundingClientRect().left - b.left, b.width - popup.offsetWidth - 8))}px`;
    popup.style.top = `${last.getBoundingClientRect().bottom - b.top + 8}px`;
  });

  useEffect(() => {
    if (!clicked) return;
    popupRef.current?.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
    popupRef.current?.scrollIntoView({ block: 'nearest' });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const onDown = (e: MouseEvent) => {
      const at = e.target as HTMLElement;
      if (!popupRef.current?.contains(at) && !at.closest('[id^="day-"]')) clear();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', onDown); };
  }, [clicked]);

  // Mouse pulled over more dates: the popup opens for all of them when the button is released
  useEffect(() => {
    if (!drag) return;
    const onUp = () => {
      const [a, b] = [drag.from, drag.to].sort();
      setDrag(null);
      if (a !== b) openDay(a, daysApart(a, b) + 1, drag.to);
    };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, [drag]);


  // Exchange: a leave day and a day that is worked instead. Both are set and removed together.
  // A normal working day can only be given as leave, a normal leave day only be worked: this decides the exchange.
  const swap = tab === 'Exchange';
  const kind: Kind = tab !== 'Exchange' ? tab : !selected.some(d => !isNormalLeave(d)) ? (ownTiming && !ownTiming.lunchStart ? 'Half Day' : 'Working') : 'Leave';
  // swapDay = the chosen day that is exchanged, partner = the other day.
  const givesLeave = selected.some(d => !isNormalLeave(d));
  const swapDay = selected.find(d => extra.get(d)?.swapWith) ?? (givesLeave ? [...selected].reverse().find(d => asDate(d).getDay() === 6 && !isNormalLeave(d)) ?? selected.find(d => !isNormalLeave(d)) : clicked) ?? '';
  const canSwap = Boolean(swapDay) && (givesLeave || count === 1);
  // Leave can be exchanged with a 2nd Saturday or Sunday near it, a worked leave day with a Saturday near it
  const partners = !canSwap ? [] : datesFrom(`${swapDay.slice(0, 7)}-01`, 45).filter(d => !selected.includes(d) && (givesLeave ? isNormalLeave(d) : asDate(d).getDay() === 6 && !isNormalLeave(d)));
  const linked = extra.get(swapDay)?.swapWith;
  const partner = swapPick || linked || (givesLeave && partners.includes(saturday(swapDay, 2)) ? saturday(swapDay, 2) : partners[0]) || '';
  const insteadOf = (iso: string) => (iso && iso === saturday(iso, 2) ? SWAP : `Instead of ${dayMonth(iso)}`);
  const chooseTab = (t: Tab) => {
    setTab(t);
    setMessage(null);
    setEditTiming(false);
    if (t !== 'Exchange' || givesLeave) setOwnTiming(t === 'Half Day' ? halfDay(timingOn(calendar, selected[0])) : null);
    if (t === 'Exchange' && !reason.trim()) setReason(insteadOf(partner));
    if (t !== 'Exchange' && !linked && (isSwapText(reason) || reason === insteadOf(partner))) setReason('');
  };
  const choosePartner = (iso: string) => {
    if (reason === insteadOf(partner)) setReason(insteadOf(iso));
    setSwapPick(iso);
  };
  const typeReason = (text: string) => {
    setReason(text);
    if (canSwap && givesLeave && tab === 'Leave' && isSwapText(text) && !isSwapText(reason)) { setTab('Exchange'); setSwapPick(''); }
  };
  /** The calendar without these dates and without the days they were exchanged with. */
  const without = (list: CalendarDay[], dates: string[]) => list.filter(d => !dates.includes(d.date) && !(d.swapWith && dates.includes(d.swapWith)));

  const saveDays = () => {
    if (swap && !canSwap) return fail('Choose one day to exchange.');
    const wrong = kind !== 'Leave' && ownTiming ? timingError(ownTiming) : '';
    if (wrong) return fail(wrong);
    // A day that is exchanged stays so when only its reason or timing is changed
    const exchange = (swap || Boolean(linked)) && canSwap && Boolean(partner) && (kind === 'Leave') === givesLeave;
    const stamp = { at: new Date().toISOString() };
    const build = (c: OfficeCalendar): CalendarDay[] => {
      const list = selected.map((date): CalendarDay => ({
        date,
        type: kind === 'Leave' ? 'Leave' : 'Working',
        reason: reason.trim(),
        ...stamp,
        ...(kind !== 'Leave' && ownTiming && !sameTiming(ownTiming, timingOn(c, date)) ? { timing: ownTiming } : {}),
        ...(exchange && date === swapDay ? { swapWith: partner } : {}),
      }));
      if (exchange) {
        const type = kind === 'Leave' ? 'Working' : 'Leave';
        const now = c.days.find(d => d.date === partner && d.type === type); // keeps its reason and timing
        list.push({ ...(now ?? { date: partner, type, reason: insteadOf(swapDay), ...stamp }), swapWith: swapDay });
      }
      return list.filter(isExtra);
    };
    const list = build(calendar);
    if (list.length && !reason.trim()) return fail('Enter the reason.');
    const gone = calendar.days.filter(d => !without(calendar.days, selected).includes(d) && !list.some(x => x.date === d.date));
    if (!list.length && !gone.length) return fail(`Already ${kind === 'Leave' ? 'leave' : 'a working day'} by the normal rule.`);
    void save(`${[...list.map(describe), ...gone.map(d => `${showDay(d.date)}: normal rule`)].join('; ')}${reason.trim() ? ` (${reason.trim()})` : ''}`, [...list, ...gone].map(d => d.date).sort()[0],
      c => {
        const add = build(c);
        return { timings: c.timings, days: [...without(without(c.days, selected), add.map(d => d.date)), ...add] };
      }, clear);
  };
  const removeDays = () => {
    const gone = calendar.days.filter(d => !without(calendar.days, selected).includes(d)).map(d => d.date);
    void save(`${gone.map(showDay).join(', ')}: normal rule`, gone[0], c => ({ timings: c.timings, days: without(c.days, gone) }), clear);
  };

  const savePeriod = () => {
    if (!period) return;
    if (editing !== '' && !period.from) return fail('Choose the date from which this timing is used.');
    const wrong = timingError(period);
    if (wrong) return fail(wrong);
    void save(
      `Office timing ${period.from ? `from ${showDay(period.from)}` : '(first timing)'}: ${showTiming(period)}`,
      editing !== null && editing < period.from ? editing : period.from,
      c => ({ days: c.days, timings: [...c.timings.filter(t => t.from !== editing && t.from !== period.from), period] }),
      () => setPeriod(null)
    );
  };
  /** Office timing popup: for a new date, or for a timing that is already there. */
  const openPeriod = (from: string) => {
    clear();
    const now = calendar.timings.find(t => t.from === from);
    setEditing(now ? from : null);
    setPeriod(now ?? { ...timingOn(calendar, from || today), from });
  };
  const closePeriod = () => { setPeriod(null); setMessage(null); };

  useLayoutEffect(() => {
    const box = sectionRef.current;
    const popup = timingRef.current;
    if (!box || !popup) return;
    const b = box.getBoundingClientRect();
    const beside = sideRef.current!.getBoundingClientRect().left > b.right;
    popup.style.width = `${beside ? sideRef.current!.offsetWidth : Math.min(340, b.width - 16)}px`;
    popup.style.left = `${beside ? b.width + 14 : 8}px`;
    popup.style.top = beside ? '0px' : '104px';
  });
  const timingOpen = period !== null;
  useEffect(() => {
    if (!timingOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closePeriod(); };
    const onDown = (e: MouseEvent) => { if (!timingRef.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest('#office-timing')) closePeriod(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', onDown); };
  }, [timingOpen]);

  const cell = (iso: string) => {
    const set = extra.get(iso);
    const leave = isLeave(iso);
    const chosen = selected.includes(iso);
    const other = Boolean(clicked) && swap && canSwap && iso === partner; // the day it will be exchanged with
    const timing = set?.timing ?? timingOn(calendar, iso);
    const label = set ? set.reason : isNormalLeave(iso) ? (asDate(iso).getDay() === 0 ? 'Sunday' : '2nd Saturday') : '';
    return (
      <button
        key={iso}
        id={`day-${iso}`}
        aria-haspopup="dialog"
        type="button"
        aria-expanded={iso === clicked}
        aria-label={`${showDay(iso)}, ${set ? kindOf(set) : leave ? 'Leave' : 'Working'}${label ? `, ${label}` : ''}${set?.swapWith ? `, exchanged with ${dayMonth(set.swapWith)}` : ''}`}
        onClick={() => openDay(iso)}
        onMouseDown={e => { if (e.button === 0) setDrag({ from: iso, to: iso }); }}
        onMouseEnter={e => {
          if (!drag || !(e.buttons & 1) || drag.to === iso) return;
          if (clicked) clear();
          setDrag({ ...drag, to: iso });
        }}
        className={`min-h-[104px] p-2 pl-3 rounded-lg border text-left flex flex-col gap-1.5 select-none cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#006B81] ${
          set ? KIND_LOOK[kindOf(set)].cell : leave ? NORMAL_LEAVE : NORMAL_WORKING
        } ${chosen ? '!border-[#006B81] ring-2 ring-[#006B81]' : other ? 'border-dashed !border-2 !border-[#006B81]' : 'hover:!border-[#006B81]'}`}
      >
        <span className="w-full flex items-center justify-between gap-1">
          <span className={`text-sm font-bold tabular-nums ${iso === today ? 'w-6 h-6 -m-0.5 rounded-full bg-[#006B81] text-white flex items-center justify-center' : set || !leave ? 'text-slate-900' : KIND_LOOK.Leave.text}`}>{Number(iso.slice(8))}</span>
          {set && <Badge kind={kindOf(set)} />}
        </span>
        {label && <span className={`w-full text-[11px] leading-[14px] line-clamp-2 break-words ${set ? 'font-semibold text-slate-900' : KIND_LOOK.Leave.text}`} title={label}>{label}</span>}
        <span className="mt-auto w-full text-[11px] leading-[14px] tabular-nums">
          {set?.swapWith && <span className="mb-1 flex items-center gap-1 text-[#006B81] font-semibold"><ArrowLeftRight className="w-3 h-3 shrink-0" aria-hidden="true" />{dayMonth(set.swapWith).slice(5)}</span>}
          {!leave && (
            <span className={`pt-1 border-t flex flex-wrap justify-between gap-x-1 ${set ? 'border-slate-900/10 text-slate-700' : 'border-slate-100 text-slate-500'}`}>
              <span className="whitespace-nowrap">{shortTiming(timing)}</span>
              <span className="font-semibold text-slate-700">{shortHours(timing)}</span>
            </span>
          )}
        </span>
      </button>
    );
  };

  const feedback = message && (
    <p role={message.ok ? 'status' : 'alert'} className={`text-xs font-semibold ${message.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{message.text}</p>
  );
  const now = clicked ? extra.get(clicked) : undefined;
  const officeTiming = timingOn(calendar, clicked || today);
  const dayTiming = ownTiming ?? officeTiming;
  const stepButton = 'w-9 h-9 flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed';
  const popup = clicked && (
    <div ref={popupRef} role="dialog" aria-label={showDay(clicked)} className="absolute z-30 bg-white rounded-xl border border-slate-200 shadow-xl">
      <div className="p-4 flex items-center gap-3">
        <span aria-hidden="true" className="w-12 shrink-0 rounded-lg border border-slate-200 overflow-hidden text-center">
          <span className="block py-0.5 bg-[#006B81] text-white text-[11px] font-semibold">{asDate(clicked).toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3)}</span>
          <span className="block py-1 text-lg leading-6 font-bold text-slate-900 tabular-nums">{Number(clicked.slice(8))}</span>
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold text-slate-900">{count > 1 ? `${dayMonth(clicked)} – ${dayMonth(selected[count - 1])}` : asDate(clicked).toLocaleDateString('en-GB', { weekday: 'long' })}</h3>
          <p className="text-xs text-slate-500 line-clamp-2">
            {now ? `${kindOf(now)}${now.swapWith ? `, exchanged with ${dayMonth(now.swapWith)}` : ''}${now.at ? `, set on ${dayMonth(isoDay(new Date(now.at))).slice(5)}` : ''}`
              : isNormalLeave(clicked) ? `Leave by the normal rule` : `Working day, ${shortTiming(timingOn(calendar, clicked))}`}
          </p>
        </div>
        <button type="button" aria-label="Close" onClick={close} className="self-start p-1 -mt-1 -mr-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"><X className="w-4 h-4" /></button>
      </div>

      <div role="group" aria-label="Type" className="px-4 grid grid-cols-4 gap-1.5">
        {TABS.map(({ tab: t, icon: Icon, on }) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => chooseTab(t)} className={`h-14 rounded-lg border flex flex-col items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors ${tab === t ? on : 'border-slate-200 text-slate-600 hover:border-slate-400'}`}>
            <Icon className="w-4 h-4" aria-hidden="true" />{t}
          </button>
        ))}
      </div>

      {/* Every tab has the same places: reason, days, then 124px for its own part. The popup keeps its size. */}
      <div className="px-4 pt-4 pb-3">
        <Field label="Reason">
          <input data-first value={reason} maxLength={80} onChange={e => typeReason(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !busy) saveDays(); }} placeholder="Type the reason" className={INPUT} />
        </Field>
        <div className="mt-3 flex items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-slate-700">Continuous days</span>
          <span className="flex items-center rounded-lg border border-slate-200 overflow-hidden">
            <button type="button" aria-label="One day less" disabled={count === 1} onClick={() => setCount(count - 1)} className={stepButton}><Minus className="w-4 h-4" /></button>
            <span aria-live="polite" className="w-14 text-center font-bold text-slate-900 tabular-nums">{count} {count === 1 ? 'day' : 'days'}</span>
            <button type="button" aria-label="One day more" disabled={count === MAX_DAYS} onClick={() => setCount(count + 1)} className={stepButton}><Plus className="w-4 h-4" /></button>
          </span>
        </div>

        <div className="mt-3 pt-3 h-[136px] border-t border-slate-200 text-xs">
          {tab === 'Leave' && (
            <>
              <span className="block font-semibold text-slate-700">Quick reason</span>
              <div className="mt-2 flex gap-1.5 flex-wrap">
                {REASONS.map(x => (
                  <button key={x} type="button" onClick={() => typeReason(x)} className={`h-7 px-2.5 rounded-full border font-semibold cursor-pointer ${reason === x ? 'border-[#006B81] bg-[#E6F3F6] text-[#006B81]' : 'border-slate-200 text-slate-600 hover:border-[#006B81]'}`}>{x}</button>
                ))}
              </div>
            </>
          )}

          {(tab === 'Working' || tab === 'Half Day') && (editTiming ? <TimingInputs value={dayTiming} onChange={setOwnTiming} /> : (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-700">Timing</span>
                {tab === 'Half Day' && <button type="button" className={LINK} onClick={() => setEditTiming(true)}>Change timing</button>}
              </div>
              {tab === 'Half Day' ? (
                <div role="group" aria-label="Half" className="mt-2 grid grid-cols-2 gap-2">
                  {([['Morning', halfDay(officeTiming)], ['Afternoon', secondHalf(officeTiming)]] as const).map(([label, t]) => (
                    <button key={label} type="button" aria-pressed={sameTiming(dayTiming, t)} onClick={() => setOwnTiming(t)} className={`h-14 px-3 rounded-lg border text-left cursor-pointer ${sameTiming(dayTiming, t) ? KIND_LOOK['Half Day'].on : 'border-slate-200 hover:border-slate-400'}`}>
                      <span className="block font-semibold text-slate-900">{label}</span>
                      <span className="block text-slate-600 tabular-nums">{shortTiming(t)}, {shortHours(t)}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <>
                  <p className="mt-1 text-slate-600 tabular-nums"><b className="text-slate-900">{shortTiming(dayTiming)}, {shortHours(dayTiming)}</b><span className="block first-letter:uppercase">{showTiming(dayTiming).split(', ')[1]}</span></p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button type="button" className={`${PLAIN} !px-1`} onClick={() => setEditTiming(true)}>{count > 1 ? 'Change these days' : 'Change this day'}</button>
                    <button type="button" className={`${PLAIN} !px-1`} onClick={() => openPeriod(clicked)}>From this day on</button>
                  </div>
                </>
              )}
              {tab === 'Half Day' && ![halfDay(officeTiming), secondHalf(officeTiming)].some(t => sameTiming(t, dayTiming)) && <p className="mt-2 text-slate-600 tabular-nums">Set to {shortTiming(dayTiming)}, {shortHours(dayTiming)}</p>}
            </>
          ))}

          {tab === 'Exchange' && (canSwap && partner ? (
            <>
              <div className={`grid grid-cols-[1fr_auto_1fr] items-stretch gap-2 ${givesLeave ? '' : '[&>*:first-child]:order-3 [&>*:nth-child(2)]:order-2 [&>*:last-child]:order-1'}`}>
                <div className={`p-2.5 rounded-lg ${KIND_LOOK[givesLeave ? 'Leave' : 'Working'].soft}`}>
                  <span className={`block text-[11px] font-semibold ${KIND_LOOK[givesLeave ? 'Leave' : 'Working'].text}`}>{givesLeave ? 'Leave' : kind}</span>
                  <span className="mt-1.5 h-8 flex items-center font-bold text-slate-900 tabular-nums">{dayMonth(swapDay)}</span>
                </div>
                <ArrowLeftRight className="w-4 h-4 self-center text-slate-400" aria-hidden="true" />
                <div className={`p-2.5 rounded-lg ${KIND_LOOK[givesLeave ? 'Working' : 'Leave'].soft}`}>
                  <span className={`block text-[11px] font-semibold ${KIND_LOOK[givesLeave ? 'Working' : 'Leave'].text}`}>{givesLeave ? 'Working' : 'Leave'}</span>
                  <select aria-label="Exchange with" value={partner} onChange={e => choosePartner(e.target.value)} className={`${FILTER_CONTROL} mt-1.5 w-full !px-1 !bg-white !font-bold tabular-nums`}>
                    {[...new Set([...partners, partner])].sort().map(d => <option key={d} value={d}>{dayMonth(d)}</option>)}
                  </select>
                </div>
              </div>
              {count > 1 && <p className="mt-2 text-slate-600">All {count} days are leave, {dayMonth(swapDay)} is exchanged.</p>}
            </>
          ) : <p className="text-slate-600">A leave day can be exchanged one at a time. Set Continuous days to 1.</p>)}
        </div>
        <div className="mt-2 min-h-[16px]">{feedback}</div>
      </div>

      <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 rounded-b-xl flex items-center gap-2">
        {selected.some(d => extra.has(d)) ? <button type="button" disabled={busy} onClick={removeDays} className={PLAIN}>Back to normal</button>
          : null}
        <button type="button" onClick={close} className={`${PLAIN} ml-auto`}>Cancel</button>
        <button type="button" disabled={busy} onClick={saveDays} className={PRIMARY}>{busy ? 'Saving...' : 'Save'}</button>
      </div>
    </div>
  );
  const monthTiming = timingOn(calendar, month === today.slice(0, 7) ? today : `${month}-01`);
  const wrongTiming = period ? timingError(period) : '';
  const timingPopup = period && (
    <div ref={timingRef} role="dialog" aria-label="Office Timing" className="absolute z-30 bg-white rounded-xl border border-slate-200 shadow-xl">
      <div className="p-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900"><Clock className="w-4 h-4 text-[#006B81]" aria-hidden="true" />Office Timing</h3>
          <p className="mt-0.5 text-xs text-slate-500">For all working days. Days with their own timing keep it.</p>
        </div>
        <button type="button" aria-label="Close" onClick={closePeriod} className="p-1 -mt-1 -mr-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"><X className="w-4 h-4" /></button>
      </div>
      <div className="px-4 pb-3 space-y-3">
        {editing === ''
          ? <p className="text-xs font-medium text-amber-800">First timing. A change here also changes the old days.</p>
          : <Field label="Used from"><input type="date" value={period.from} onChange={e => setPeriod({ ...period, from: e.target.value })} className={INPUT} /></Field>}
        <TimingInputs value={period} onChange={t => setPeriod({ ...t, from: period.from })} />
        <p className="text-xs text-slate-600 tabular-nums">{wrongTiming || <><b className="text-slate-900">{officeHours(period)}</b> a day{period.from ? ` from ${showDay(period.from)}` : ''}</>}</p>
        {feedback}
      </div>
      <div className="px-4 py-3 border-y border-slate-200 bg-slate-50 flex items-center gap-2">
        {editing
          ? <button type="button" disabled={busy} className={PLAIN} onClick={() => void save(`Removed office timing from ${showDay(editing)}`, editing, c => ({ days: c.days, timings: c.timings.filter(x => x.from !== editing) }), () => setPeriod(null))}>Delete</button>
          : null}
        <button type="button" onClick={closePeriod} className={`${PLAIN} ml-auto`}>Cancel</button>
        <button type="button" disabled={busy} onClick={savePeriod} className={PRIMARY}>{busy ? 'Saving...' : 'Save'}</button>
      </div>
      <ul aria-label="All office timings" className="px-2 py-2 max-h-44 overflow-y-auto text-xs">
        {[...calendar.timings].reverse().map(t => (
          <li key={t.from}>
            <button type="button" onClick={() => openPeriod(t.from)} title="Edit this timing" className={`w-full px-2 py-1.5 rounded-md flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-slate-100 ${editing === t.from ? 'bg-[#E6F3F6]' : ''}`}>
              <span>
                <span className="block font-semibold text-slate-900 tabular-nums">{shortTiming(t)}, {shortHours(t)}</span>
                <span className="block text-slate-500 tabular-nums">{t.from ? `From ${showDay(t.from)}` : calendar.timings.length > 1 ? 'Before that' : 'All days'}</span>
              </span>
              <Pencil className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
  const coming = calendar.days.filter(d => d.date >= today);

  return (
    <div className="space-y-4">
      <div className="flex flex-col xl:flex-row gap-4 items-start">
        {/* Month */}
        <section ref={sectionRef} className={`${CARD} relative p-4 flex-1 min-w-0 w-full`}>
          <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
            <div className="flex items-center gap-2">
              <button type="button" aria-label="Previous month" onClick={() => move(-1)} className={`${PLAIN} !px-2`}><ChevronLeft className="w-4 h-4" /></button>
              <h2 className="text-base font-bold text-slate-900 w-36 text-center">{monthName}</h2>
              <button type="button" aria-label="Next month" onClick={() => move(1)} className={`${PLAIN} !px-2`}><ChevronRight className="w-4 h-4" /></button>
              {month !== today.slice(0, 7) && <button type="button" onClick={() => setMonth(today.slice(0, 7))} className={PLAIN}>Today</button>}
            </div>
            <button id="office-timing" type="button" aria-label="Change office timing" aria-expanded={timingOpen} onClick={() => (period ? closePeriod() : openPeriod(today))} className={`${PLAIN} flex items-center gap-2 tabular-nums ${period ? '!border-[#006B81]' : ''}`}>
              <Clock className="w-4 h-4 text-[#006B81]" aria-hidden="true" />
              <span>Office Timing <b className="text-slate-900">{shortTiming(monthTiming)}</b></span>
              <Pencil className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            </button>
            <p className="text-xs text-slate-500 tabular-nums">
              <b className="text-slate-900">{working.length}</b> working days, <b className="text-slate-900">{days.length - working.length}</b> leave, <b className="text-slate-900">{hours}</b> office hours
            </p>
          </div>
          <div className="min-h-[16px]">{(!clicked && !period && feedback) || <p className="text-xs text-slate-500">Click a date to change it. For continuous days, hold the mouse on the first date and pull to the last.</p>}</div>
          <div className="mt-2 overflow-x-auto p-0.5 -mx-0.5">
            <div className="grid grid-cols-7 gap-1.5 min-w-[600px]">
              {WEEK.map(d => <span key={d} className="py-1 text-center text-xs font-semibold text-slate-500">{d}</span>)}
              {Array.from({ length: first.getDay() }, (_, i) => <span key={`blank-${i}`} />)}
              {days.map(cell)}
            </div>
          </div>
          {popup}
          {timingPopup}
          <div className="mt-3 flex items-center gap-x-4 gap-y-1 flex-wrap text-xs text-slate-600">
            {LEGEND.map(([look, label]) => (
              <span key={label} className="inline-flex items-center gap-1.5"><span className={`w-5 h-3.5 rounded border ${look}`} />{label}</span>
            ))}
          </div>
        </section>

        <div ref={sideRef} className="w-full xl:w-[340px] shrink-0 space-y-4">
          {/* Coming changes */}
          <section className={`${CARD} p-4`}>
            <h2 className="text-sm font-bold text-slate-900 mb-2">Coming changes</h2>
            {coming.length === 0 && <p className="text-xs text-slate-600">None added.</p>}
            <ul className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {coming.map(d => (
                <li key={d.date}>
                  <button type="button" onClick={() => { clear(); setMonth(d.date.slice(0, 7)); }} title="Show in the calendar" className="w-full py-1.5 flex items-center justify-between gap-3 text-left text-xs cursor-pointer hover:text-[#006B81]">
                    <span className="min-w-0"><span className="block font-semibold tabular-nums">{showDay(d.date)}</span><span className="block text-slate-500">{d.reason}{d.swapWith && !d.reason.startsWith('Instead of') ? ` (exchanged with ${dayMonth(d.swapWith)})` : ''}</span></span>
                    <Badge kind={kindOf(d)} />
                  </button>
                </li>
              ))}
            </ul>
          </section>

        </div>
      </div>

      {/* History */}
      <section className={`${CARD} overflow-hidden`}>
        <button type="button" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)} className="w-full px-4 py-3 flex items-center gap-2 text-left cursor-pointer hover:bg-slate-50">
          <History className="w-4 h-4 text-[#006B81]" />
          <span className="text-sm font-bold text-slate-900">History</span>
          <span className="min-w-0 truncate text-xs text-slate-500">{calendar.log[0] ? `Last change ${new Date(calendar.log[0].at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}` : 'No changes yet'}</span>
          <ChevronDown className={`w-4 h-4 ml-auto shrink-0 text-slate-400 transition-transform ${showHistory ? 'rotate-180' : ''}`} />
        </button>
        {showHistory && (
          <ul className="border-t border-slate-200 divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {calendar.log.map((l, i) => (
              <li key={l.at} className="px-4 py-2 flex items-start justify-between gap-4 text-xs">
                <span className="min-w-0">
                  <span className="block font-medium text-slate-800">{l.text}</span>
                  <span className="block text-slate-500 tabular-nums">{new Date(l.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })}</span>
                </span>
                {i === 0 && <button type="button" className={`${LINK} shrink-0`} disabled={busy} onClick={() => void save(`Undo: ${l.text}`, '', c => {
                  if (c.log[0]?.at !== l.at) throw new Error('Not undone: somebody else changed the calendar just now. Check the history.');
                  return l.before;
                })}>Undo</button>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
