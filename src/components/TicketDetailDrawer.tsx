import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useTickets } from '../context/TicketContext';
import { TicketHistory } from './TicketHistory';
import { departmentAging, departmentOf, officeTime } from '../utils/ticketMetrics';
import { sheetMade, useOfficeCalendar } from '../utils/officeCalendar';
import { loadTicketHistory, ticketStays, type TicketUpdate } from '../utils/ticketHistory';

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-xs text-slate-500">{label}</dt>
    <dd className="mt-1 text-sm font-medium text-slate-900 break-words">{children || '—'}</dd>
  </div>
);

const Block: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section>
    <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
    <div className="mt-2 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap break-words">{children}</div>
  </section>
);

const NO_HISTORY = 'Not available on this computer. It is kept only in the browser where the Dashboard Sheet was uploaded.';

const plain = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

/** Ticket details: only description, status, department, raised date, aging and root cause (the user's choice); the history has its own tab. */
export const TicketDetailDrawer: React.FC = () => {
  const { selectedTicket: t, setSelectedTicket, allSupportTickets, actionOf, fileMeta } = useTickets();
  const calendar = useOfficeCalendar();
  const pressedOutside = useRef(false);
  const [updates, setUpdates] = useState<TicketUpdate[] | null>(null);
  const [tab, setTab] = useState<'details' | 'history'>('details');
  const ticketNo = t?.ticketNo;

  useEffect(() => {
    if (!ticketNo) return;
    let current = true;
    setUpdates(null);
    setTab('details');
    loadTicketHistory(ticketNo)
      .catch(() => [])
      .then(list => { if (current) setUpdates(list); });
    return () => { current = false; };
  }, [ticketNo]);

  useEffect(() => {
    if (!ticketNo) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelectedTicket(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ticketNo, setSelectedTicket]);

  if (!t) return null;

  // Tickets Details has no root cause and an older status text: Support Analysis first
  const key = t.ticketNo.trim().toLowerCase();
  const support = allSupportTickets.find(s => s.ticketNo.trim().toLowerCase() === key);
  const status = support?.ticketStatus || t.ticketStatus || t.status;

  // Office time until the sheet was made; the sheet has it for open tickets only
  const aging = departmentAging(support?.pendingPath ? support : t);

  const closed = /^clos/i.test((support?.status || t.status || '').trim());
  const made = closed ? null : fileMeta ? sheetMade(fileMeta.fileName, fileMeta.uploadedAt) : new Date();

  // Description and Detail are two columns of the sheet: both, unless one already has the text of the other
  const texts = [t.details, support?.details, String(t.rawRow?.['Detail'] ?? '')].map(s => (s || '').trim()).filter(Boolean);
  const description = texts.filter((s, i) => !texts.some((o, j) => j !== i && plain(o).includes(plain(s)) && (plain(o) !== plain(s) || j < i)));

  // The text is written with an update in the ticketing system: the latest one. The reason is the chosen type (Bug, Technical Issue ...)
  const causeText = [...(updates ?? [])].reverse().find(u => u.rootCause)?.rootCause ?? '';
  const causeReason = (support?.rootcauseReason || t.rootcauseReason || '').trim().replace(/^none$/i, '');

  return (
    // A click on the blurred part closes the details; selecting text in the panel and letting go outside does not
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-sm animate-fadeIn"
      onMouseDown={e => { pressedOutside.current = e.target === e.currentTarget; }}
      onClick={e => { if (pressedOutside.current && e.target === e.currentTarget) setSelectedTicket(null); }}
    >
      <div role="dialog" aria-modal="true" aria-label={`Ticket ${t.ticketNo}`} className="w-full max-w-3xl bg-white h-full shadow-2xl flex flex-col border-l border-slate-200 animate-slideLeft">
        <header className="px-6 pt-5 border-b border-slate-200">
          <div className="flex items-start justify-between gap-4">
            <h2 className="pt-1.5 text-lg font-bold text-slate-900">{t.ticketNo}</h2>
            <button
              type="button"
              aria-label="Close"
              onClick={() => setSelectedTicket(null)}
              className="w-9 h-9 -mr-2 shrink-0 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <dl className="mt-4 grid grid-cols-3 divide-x divide-slate-200">
            {[['Current Status', status], ['Now With', departmentOf(support ?? t)], ['Overall Aging', aging ? officeTime(aging.total) : '']].map(([label, value]) => (
              <div key={label} className="min-w-0 px-4 first:pl-0 last:pr-0">
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className="mt-1 text-base font-semibold text-slate-900 break-words">{value || '—'}</dd>
              </div>
            ))}
          </dl>
          <div role="tablist" className="mt-5 flex gap-6">
            {(['details', 'history'] as const).map(name => (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={tab === name}
                onClick={() => setTab(name)}
                className={`-mb-px pb-3 border-b-2 text-sm font-semibold transition-colors cursor-pointer ${
                  tab === name ? 'border-[#006B81] text-[#006B81]' : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                {name === 'details' ? 'Details' : `History${updates?.length ? ` (${updates.length})` : ''}`}
              </button>
            ))}
          </div>
        </header>

        {tab === 'history' ? (
          <div key="history" role="tabpanel" className="flex-1 overflow-y-auto pb-6">
            {updates?.length ? <TicketHistory key={t.ticketNo} stays={ticketStays(updates, calendar, made, aging?.total ?? null)} /> : (
              <p className="px-6 py-6 text-sm text-slate-500">{updates === null ? 'Loading…' : NO_HISTORY}</p>
            )}
          </div>
        ) : (
          <div key="details" role="tabpanel" className="flex-1 overflow-y-auto px-6 py-6 space-y-7">
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-5">
              <Row label="Client">{t.client}</Row>
              <Row label="Module">{t.module}</Row>
              <Row label="Raised Date">{t.raisedDateFormatted}</Row>
              <Row label="Action">{actionOf(t.ticketNo)}</Row>
              <Row label="Nature">{support?.nature || t.nature}</Row>
              <Row label="Root Cause Nature">{causeReason || 'Not entered yet'}</Row>
            </dl>

            <Block title="Description">{description.join('\n\n') || '—'}</Block>

            <Block title="Root Cause">
              {causeText || <span className="text-slate-500">{updates === null ? 'Loading…' : updates.length > 0 ? 'Not entered yet.' : NO_HISTORY}</span>}
            </Block>

            <section>
              <h3 className="text-sm font-semibold text-slate-900">Time with each department</h3>
              {aging ? (
                <>
                  <table className="mt-2 w-full text-sm tabular-nums">
                    <thead>
                      <tr className="text-xs text-slate-500 border-b border-slate-200">
                        <th className="py-2 text-left font-medium">Department</th>
                        <th className="py-2 text-right font-medium">Times</th>
                        <th className="py-2 text-right font-medium">Time spent</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {aging.rows.map(r => (
                        <tr key={r.dept} className={r.now ? 'font-semibold text-slate-900' : 'text-slate-700'}>
                          <td className="py-2.5">{r.dept}{r.now && <span className="ml-2 text-xs font-medium text-slate-500">(now)</span>}</td>
                          <td className="py-2.5 text-right">{r.stays}</td>
                          <td className="py-2.5 text-right">{officeTime(r.minutes)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-slate-300 font-bold text-slate-900">
                        <td className="py-2.5" colSpan={2}>Overall Aging</td>
                        <td className="py-2.5 text-right">{officeTime(aging.total)}</td>
                      </tr>
                    </tfoot>
                  </table>
                  <p className="mt-1 text-xs text-slate-500">Office time by the Office Calendar, leave not counted. 1 day = 8 hours.</p>
                </>
              ) : (
                <p className="mt-2 text-sm text-slate-500">
                  {closed
                    ? 'Available for open tickets only.'
                    : 'Not in the uploaded sheet. Download a new Dashboard Sheet and upload it.'}
                </p>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
