import React, { useState } from 'react';
import { ChevronRight, Paperclip } from 'lucide-react';
import { StoppageMark } from './StoppageMark';
import { momentOf } from '../utils/officeCalendar';
import { officeTime } from '../utils/ticketMetrics';
import type { TicketStay, TicketUpdate } from '../utils/ticketHistory';

/** "123 - Name, 456 - Name" without the user codes */
const names = (s: string) => s.split(',').map(n => n.trim().replace(/^\d+ - /, '')).filter(Boolean).join(', ');
const day = (d: Date) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const dayTime = (d: Date) => `${day(d)}, ${d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;

const Text: React.FC<{ text: string }> = ({ text }) => {
  const [open, setOpen] = useState(false);
  const long = text.length > 320 || text.split('\n').length > 4;
  return (
    <div className="mt-1 text-sm text-slate-700 leading-relaxed">
      <p className={`whitespace-pre-wrap break-words ${long && !open ? 'line-clamp-4' : ''}`}>{text}</p>
      {long && (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="mt-1 text-xs font-semibold text-[#006B81] hover:underline cursor-pointer">
          {open ? 'Show less' : 'Read more'}
        </button>
      )}
    </div>
  );
};

const Update: React.FC<{ u: TicketUpdate }> = ({ u }) => {
  const on = momentOf(u.on);
  return (
    <li className="py-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex items-center gap-x-3 gap-y-1 flex-wrap">
          <h4 className="text-sm font-semibold text-slate-900">{u.status || 'Updated'}</h4>
          {u.liveStoppage && <StoppageMark label="Live Stoppage" />}
          {u.tempSolution && <span className="text-xs font-semibold text-[#006B81]">Temp Solution</span>}
        </div>
        <time className="shrink-0 pt-px text-xs text-slate-500 tabular-nums">{on ? dayTime(on) : u.on || '—'}</time>
      </div>
      {u.details && <Text text={u.details} />}
      {u.rootCause && u.rootCause !== u.details && (
        <div className="mt-3">
          <span className="text-xs font-semibold text-slate-900">Root Cause</span>
          <Text text={u.rootCause} />
        </div>
      )}
      <p className="mt-2 text-xs text-slate-500 flex items-center gap-x-4 gap-y-1 flex-wrap">
        <span>By <span className="font-medium text-slate-700">{names(u.by) || '—'}</span></span>
        {u.assignedTo && <span>Assigned to <span className="font-medium text-slate-700">{names(u.assignedTo)}</span></span>}
        {u.attachments > 0 && (
          <span className="inline-flex items-center gap-1">
            <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />{u.attachments} {u.attachments === 1 ? 'attachment' : 'attachments'}
          </span>
        )}
      </p>
    </li>
  );
};

/** Two rows of boxes; a ticket can have more than 40 stays */
const SHOWN = 8;

/** The way of the ticket through the departments, oldest first, with the office time of each stay; a click shows the updates of that stay, newest first. */
export const TicketHistory: React.FC<{ stays: TicketStay[] }> = ({ stays }) => {
  const [picked, setPicked] = useState(stays.length - 1);
  const [all, setAll] = useState(false);
  const stay = stays[picked] ?? stays[stays.length - 1];
  const last = stays.length - 1;
  const hidden = all ? 0 : Math.max(0, stays.length - SHOWN);
  const end = (s: TicketStay) => (s === stays[last] ? (s.minutes === null ? 'Closed' : 'Now') : s.to ? dayTime(s.to) : '—');
  return (
    <>
      <div className="px-6 py-5 border-b border-slate-200">
        {stays.length > SHOWN && (
          <div className="mb-3 flex items-center justify-between gap-4 text-xs">
            <span className="text-slate-500">{all ? `All ${stays.length} moves` : `Latest ${SHOWN} of ${stays.length} moves`}</span>
            <button
              type="button"
              onClick={() => { setAll(!all); if (all && picked < stays.length - SHOWN) setPicked(last); }}
              className="font-semibold text-[#006B81] hover:underline cursor-pointer"
            >
              {all ? 'Show less' : 'Show all'}
            </button>
          </div>
        )}
        <ol className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-3">
          {stays.map((s, i) => i >= hidden && (
            <li key={i} className="relative">
              <button
                type="button"
                aria-pressed={s === stay}
                onClick={() => setPicked(i)}
                className={`w-full h-full px-3.5 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                  s === stay ? 'border-[#006B81] bg-[#006B81]/5' : 'border-slate-200 hover:border-slate-400'
                }`}
              >
                <span className="block truncate text-xs text-slate-600" title={s.dept}>{s.dept}</span>
                <span className="mt-0.5 block text-base font-semibold text-slate-900 tabular-nums">
                  {s.minutes !== null ? officeTime(s.minutes) : i === last ? 'Closed' : '—'}
                </span>
                <span className={`mt-0.5 block text-xs ${i === last && s.minutes !== null ? 'font-semibold text-[#006B81]' : 'text-slate-500'}`}>
                  {i === last && s.minutes !== null ? 'Now here' : s.from ? `from ${day(s.from)}` : 'from raised date'}
                </span>
              </button>
              {i < last && <ChevronRight aria-hidden="true" className="absolute -right-5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />}
            </li>
          ))}
        </ol>
      </div>

      <div className="px-6 pt-4">
        <p className="text-xs text-slate-500">
          <span className="font-semibold text-slate-900">{stay.dept}</span> · {stay.from ? dayTime(stay.from) : 'Raised date'} – {end(stay)}
        </p>
        {stay.updates.length > 0 ? (
          <ol key={picked} className="divide-y divide-slate-100">
            {[...stay.updates].reverse().map((u, i) => <Update key={i} u={u} />)}
          </ol>
        ) : <p className="py-4 text-sm text-slate-500">No update in this time: from the raised date until the first update.</p>}
      </div>
    </>
  );
};
