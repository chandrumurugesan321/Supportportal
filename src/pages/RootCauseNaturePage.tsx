import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, SearchCheck, Upload } from 'lucide-react';
import { useTickets } from '../context/TicketContext';
import type { Ticket } from '../types/ticket';
import { ClientSidePanel, clientKey } from '../components/ClientSidePanel';
import { FilterBox, FilterDate, FilterError, FilterRange, FilterSelect } from '../components/FilterControls';
import { TicketStatusCounts } from '../components/TicketStatusCounts';
import { TablePager, usePaging } from '../components/TablePager';
import { useColumnFilter } from '../components/ColumnFilter';
import { ActionText } from '../components/ActionText';
import { PriorityBadge } from '../components/PriorityBadge';
import { StatusBadge } from '../components/StatusBadge';
import { TicketNoCell } from '../components/TicketNoCell';
import { TableClearButton, TableSearch } from '../components/TableToolbar';
import { departmentOf } from '../utils/ticketMetrics';
import { ALL_DATES, loadPeriod, periodRange, savePeriod, TempSolPeriod } from '../utils/tempSolAnalysis';

const PERIOD_KEY = 'it_portal_root_cause_period_v1';
const BLANK = 'Blank';
const SHOWN = 11; // natures beside the Blank box; "Show more" lists all

type StatusPick = 'ALL' | 'Open' | 'Closed';

/** "Rootcause Reason" of Support Analysis, as typed there. Empty and "None" are Blank, as in the ticket details. */
const natureOf = (t: Ticket): string => {
  const text = (t.rootcauseReason || '').replace(/\s+/g, ' ').trim();
  return !text || /^none$/i.test(text) ? BLANK : text;
};
const isClosed = (t: Ticket) => /^clos/i.test((t.status || '').trim());
const dayOf = (t: Ticket) => {
  const d = t.raisedDate;
  return d && !isNaN(d.getTime()) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '';
};
const showMonth = (m: string) => new Date(`${m}-01T00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

const HEADERS = ['Root Cause Nature', 'Client', 'Module', 'Department', 'Ticket Status', 'Action', 'Raised Date', 'Last Updated Date', 'Priority', 'Nature', 'Status'];

export const RootCauseNaturePage: React.FC = () => {
  const pageOf = usePaging('root-cause-nature');
  const columnFilter = useColumnFilter('root-cause-nature');
  const { allSupportTickets, actionOf, setIsUploadModalOpen } = useTickets();
  const [status, setStatus] = useState<StatusPick>('ALL');
  const [period, setPeriod] = useState<TempSolPeriod>(() => loadPeriod(PERIOD_KEY));
  const [client, setClient] = useState('ALL');
  const [nature, setNature] = useState('ALL');
  const [allNatures, setAllNatures] = useState(false);
  const [search, setSearch] = useState('');

  const rows = useMemo(() => allSupportTickets.map(t => ({ t, nature: natureOf(t), day: dayOf(t) })), [allSupportTickets]);
  const months = useMemo(() => {
    const set = new Set(rows.map(r => r.day.slice(0, 7)).filter(Boolean));
    if (/^\d{4}-\d{2}$/.test(period.period)) set.add(period.period); // a remembered month stays in the list
    return [...set].sort().reverse();
  }, [rows, period.period]);

  const range = periodRange(period);
  const wrongRange = Boolean(range.from && range.to && range.from > range.to);
  const inScope = useMemo(() => rows.filter(r =>
    (status === 'ALL' || (status === 'Closed') === isClosed(r.t)) && (!range.from || r.day >= range.from) && (!range.to || r.day <= range.to)
  ), [rows, status, range.from, range.to]);
  const clients = useMemo(() => inScope.map(r => r.t.client), [inScope]);
  const ofClient = useMemo(() => inScope.filter(r => client === 'ALL' || clientKey(r.t.client) === client), [inScope, client]);

  const { blank, natures } = useMemo(() => {
    const map = new Map<string, number>();
    ofClient.forEach(r => map.set(r.nature, (map.get(r.nature) || 0) + 1));
    const blank = map.get(BLANK) || 0;
    map.delete(BLANK);
    return { blank, natures: [...map].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)) };
  }, [ofClient]);
  const listed = allNatures ? natures : natures.filter((n, i) => i < SHOWN || n.name === nature); // the chosen one stays visible

  const shown = useMemo(() => {
    const q = search.toLowerCase().trim();
    return ofClient.filter(r => {
      if (nature !== 'ALL' && r.nature !== nature) return false;
      return !q || [r.t.ticketNo, r.t.client, r.t.module, r.nature, r.t.ticketStatus].some(v => (v || '').toLowerCase().includes(q));
    });
  }, [ofClient, nature, search]);

  // A new filter or client starts again from all natures
  const choosePeriod = (p: TempSolPeriod) => { setPeriod(p); savePeriod(p, PERIOD_KEY); setClient('ALL'); setNature('ALL'); };
  const chooseStatus = (s: StatusPick) => { setStatus(s); setClient('ALL'); setNature('ALL'); };
  const chooseClient = (c: string) => { setClient(c); setNature('ALL'); };

  const table = columnFilter(shown, {
    'Root Cause Nature': r => r.nature,
    Client: r => r.t.client,
    Module: r => r.t.module,
    Department: r => departmentOf(r.t),
    'Ticket Status': r => r.t.ticketStatus,
    Action: r => actionOf(r.t.ticketNo),
    'Raised Date': r => r.t.raisedDateFormatted,
    'Last Updated Date': r => r.t.lastUpdatedFormatted || '',
    Priority: r => r.t.priority,
    Nature: r => r.t.nature || '',
    Status: r => r.t.status,
  });
  const page = pageOf(table.rows, r => r.t.ticketNo);

  if (allSupportTickets.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
        <div className="w-16 h-16 rounded-2xl bg-[#E6F3F6] text-[#006B81] flex items-center justify-center mx-auto mb-4 border border-[#006B81]/20">
          <SearchCheck className="w-8 h-8" />
        </div>
        <h3 className="text-base font-bold text-slate-900">No Tickets Found</h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 mb-5">Upload a Dashboard Sheet. It must have the "Support Analysis" tab.</p>
        <button
          type="button"
          onClick={() => setIsUploadModalOpen(true)}
          className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-[#006B81] hover:bg-[#005567] cursor-pointer inline-flex items-center gap-1.5"
        >
          <Upload className="w-3.5 h-3.5" /> Upload Dashboard Sheet
        </button>
      </div>
    );
  }

  const box = (name: string, count: number) => (
    <button
      type="button"
      key={name}
      aria-pressed={nature === name}
      title={nature === name ? 'Click to see all natures' : name === BLANK ? 'Root cause nature not entered: click to see the tickets' : `${name}: click to see the tickets`}
      onClick={() => setNature(nature === name ? 'ALL' : name)}
      className={`text-left rounded-lg border p-3 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
        nature === name ? 'border-[#006B81] bg-[#E6F3F6]/60' : name === BLANK ? 'border-slate-200 bg-rose-50 hover:border-rose-300' : 'border-slate-200 hover:border-[#006B81]'
      }`}
    >
      <span className={`text-xs font-semibold truncate ${name === BLANK ? 'text-rose-700' : 'text-slate-800'}`}>{name}</span>
      <span className={`text-lg font-bold leading-none tabular-nums ${name === BLANK ? 'text-rose-700' : 'text-slate-900'}`}>{count.toLocaleString()}</span>
    </button>
  );

  return (
    <div className="space-y-4">
      <FilterBox
        right={
          <>
            <span className="text-slate-500 font-medium tabular-nums">{inScope.length.toLocaleString()} of {rows.length.toLocaleString()} tickets</span>
            {(period.period !== 'ALL' || status !== 'ALL') && (
              <TableClearButton title="Show all tickets" onClick={() => { setStatus('ALL'); choosePeriod(ALL_DATES); }} />
            )}
          </>
        }
      >
        <FilterSelect label="Status" value={status} onChange={v => chooseStatus(v as StatusPick)}>
          <option value="ALL">All (Open & Closed)</option>
          <option value="Open">Open</option>
          <option value="Closed">Closed</option>
        </FilterSelect>
        <FilterSelect
          label="Raised Date"
          icon={<CalendarDays className="w-4 h-4 text-[#006B81]" />}
          value={period.period}
          onChange={v => choosePeriod({ period: v, ...(v === 'CUSTOM' ? range : { from: '', to: '' }) })}
        >
          <option value="ALL">All Dates</option>
          <option value="LAST_7">Last 7 Days</option>
          <option value="THIS_MONTH">This Month</option>
          {months.map(m => <option key={m} value={m}>{showMonth(m)}</option>)}
          <option value="CUSTOM">Custom Dates</option>
        </FilterSelect>
        <FilterRange>
          <FilterDate label="From" value={range.from} invalid={wrongRange} onChange={v => choosePeriod({ period: 'CUSTOM', ...range, from: v })} />
          <FilterDate label="To" value={range.to} invalid={wrongRange} onChange={v => choosePeriod({ period: 'CUSTOM', ...range, to: v })} />
        </FilterRange>
        {wrongRange && <FilterError>From date is after To date</FilterError>}
      </FilterBox>

      <div className="flex flex-col lg:flex-row gap-4 items-start">
        <ClientSidePanel clients={clients} selected={client} onSelect={chooseClient} />

        <div className="flex-1 min-w-0 w-full space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-3 mb-3 pb-2 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900 truncate">Root Cause Nature – {client === 'ALL' ? 'All Clients' : client}</h2>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-[#E6F3F6] text-[#006B81] tabular-nums shrink-0">
                {ofClient.length.toLocaleString()} Tickets
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {box(BLANK, blank)}
              {listed.map(n => box(n.name, n.count))}
            </div>
            {natures.length > SHOWN && (
              <button
                type="button"
                aria-expanded={allNatures}
                onClick={() => setAllNatures(!allNatures)}
                className="mt-3 h-6 pl-2.5 pr-1.5 inline-flex items-center gap-1 rounded-md bg-[#006B81] hover:bg-[#00586A] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                {allNatures ? 'Show less' : `Show all ${natures.length} natures`}
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${allNatures ? 'rotate-180' : ''}`} />
              </button>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <TableSearch value={search} onChange={setSearch} placeholder="Search ticket, client, module, nature..." />
                <span className="text-xs font-bold text-slate-800">
                  {nature === 'ALL' ? 'All Natures' : nature}{client !== 'ALL' ? ` – ${client}` : ''}
                </span>
                <span className="text-xs text-slate-500 font-medium">({table.rows.length.toLocaleString()} tickets)</span>
              </div>
              <TableClearButton onClick={() => { table.clear(); setSearch(''); chooseClient('ALL'); }} />
            </div>
            <TicketStatusCounts statuses={table.rows.map(r => r.t.ticketStatus)} />
            <div className="overflow-x-auto overflow-y-auto max-h-[70vh] scroll-smooth">
              <table className="w-full text-left text-xs border-collapse [&_tbody_td]:h-9">
                <thead className="bg-slate-900 text-white font-semibold text-xs sticky top-0 z-20">
                  <tr>
                    <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap sticky left-0 z-30 bg-slate-900 min-w-[50px]">Sl No</th>
                    <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap sticky left-[50px] z-30 bg-slate-900 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.3)] min-w-[150px]">Ticket No</th>
                    {HEADERS.map(h => (
                      <th key={h} className="py-1.5 px-3 border-r border-slate-800 last:border-r-0 whitespace-nowrap">{table.head(h)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {page.rows.map(({ t, nature: n }, i) => {
                    const cells = [n, t.client, t.module, departmentOf(t), t.ticketStatus, <ActionText ticketNo={t.ticketNo} />, t.raisedDateFormatted, t.lastUpdatedFormatted, <PriorityBadge priority={t.priority} />, t.nature, <StatusBadge status={t.status} />];
                    return (
                      <tr key={t.ticketNo} className="hover:bg-[#E6F3F6]/40 transition-colors group">
                        <td className="py-1 px-3 text-slate-500 font-medium border-r border-slate-200 sticky left-0 z-10 bg-white group-hover:bg-slate-50 tabular-nums">{page.start + i + 1}</td>
                        <td className="py-1 px-3 font-bold border-r border-slate-200 whitespace-nowrap sticky left-[50px] z-10 bg-white group-hover:bg-slate-50 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.06)]">
                          <TicketNoCell ticketNo={t.ticketNo} ticket={t} />
                        </td>
                        {cells.map((v, c) => (
                          <td key={HEADERS[c]} className="py-1 px-3 border-r last:border-r-0 border-slate-200 whitespace-nowrap tabular-nums text-slate-700 font-medium">{v || '—'}</td>
                        ))}
                      </tr>
                    );
                  })}
                  {table.rows.length === 0 && (
                    <tr>
                      <td colSpan={HEADERS.length + 2} className="py-10 text-center text-slate-400">No tickets match the current filter.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <TablePager paged={page} />
          </div>
        </div>
      </div>
    </div>
  );
};
