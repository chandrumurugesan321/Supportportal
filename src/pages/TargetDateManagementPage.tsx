import React, { useEffect, useState, useMemo, useRef } from 'react';
import { TicketStatusCounts } from '../components/TicketStatusCounts';
import { TablePager, usePaging } from '../components/TablePager';
import { useColumnFilter } from '../components/ColumnFilter';
import { ActionText } from '../components/ActionText';
import { TicketNoCell } from '../components/TicketNoCell';
import { TableSearch, TableClearButton } from '../components/TableToolbar';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Filter,
} from 'lucide-react';
import { useTickets } from '../context/TicketContext';
import { Ticket } from '../types/ticket';
import { formatDateToDisplay } from '../utils/excelParser';
import { loadTargetDates, TARGET_DATE_EVENT } from '../utils/targetDateSheet';
import { StatusBadge } from '../components/StatusBadge';
import { FilterBox, FilterDate, FilterError, FilterRange, FilterSelect } from '../components/FilterControls';

type MilestoneField =
  | 'dev1TargetDate'
  | 'dev1RevisedDate'
  | 'dev2TargetDate'
  | 'dev2RevisedDate'
  | 'qa1TargetDate'
  | 'qa1RevisedDate'
  | 'qa2TargetDate'
  | 'qa2RevisedDate';

export const TargetDateManagementPage: React.FC = () => {
  const pageOf = usePaging('target-date');
  const columnFilter = useColumnFilter('target-date');
  const { tickets: dashboardTickets, actionOf } = useTickets();
  const [sheet, setSheet] = useState(loadTargetDates);
  useEffect(() => {
    const refresh = () => setSheet(loadTargetDates());
    window.addEventListener(TARGET_DATE_EVENT, refresh);
    return () => window.removeEventListener(TARGET_DATE_EVENT, refresh);
  }, []);
  // This page has its own As on Date Sheet; until one is uploaded it shows the Dashboard Sheet's tickets
  const tickets = sheet?.tickets ?? dashboardTickets;

  // Filters
  const [search, setSearch] = useState('');
  const [clientFilter, setClientFilter] = useState('ALL');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [teamMilestoneFilter, setTeamMilestoneFilter] = useState<'ALL' | 'DevPending' | 'QAPending' | 'AllSet'>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [dateRangeError, setDateRangeError] = useState<string | null>(null);

  const tableContainerRef = useRef<HTMLDivElement>(null);

  const scrollHorizontally = (delta: number) => {
    if (tableContainerRef.current) {
      tableContainerRef.current.scrollBy({ left: delta, behavior: 'smooth' });
    }
  };

  const scrollToPosition = (left: number) => {
    if (tableContainerRef.current) {
      tableContainerRef.current.scrollTo({ left, behavior: 'smooth' });
    }
  };

  const scrollToTargetDates = () => {
    if (tableContainerRef.current) {
      const moduleCol = document.getElementById('target-dates-module-col');
      if (moduleCol) {
        const left = Math.max(0, moduleCol.offsetLeft - 200);
        tableContainerRef.current.scrollTo({ left, behavior: 'smooth' });
      } else {
        tableContainerRef.current.scrollTo({ left: 1100, behavior: 'smooth' });
      }
    }
  };

  const filterOptions = useMemo(() => {
    const clients = new Set<string>();
    const modules = new Set<string>();
    const departments = new Set<string>();
    tickets.forEach(t => {
      if (t.client) clients.add(t.client);
      if (t.module) modules.add(t.module);
      if (t.department) departments.add(t.department);
    });
    return {
      clients: Array.from(clients).sort(),
      modules: Array.from(modules).sort(),
      departments: Array.from(departments).sort(),
    };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    return tickets.filter(t => {
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const matches =
          t.ticketNo.toLowerCase().includes(q) ||
          t.client.toLowerCase().includes(q) ||
          t.department.toLowerCase().includes(q) ||
          t.module.toLowerCase().includes(q) ||
          t.supportResource.toLowerCase().includes(q) ||
          t.details.toLowerCase().includes(q) ||
          t.status.toLowerCase().includes(q);
        if (!matches) return false;
      }

      if (clientFilter !== 'ALL' && t.client !== clientFilter) return false;
      if (moduleFilter !== 'ALL' && t.module !== moduleFilter) return false;
      if (departmentFilter !== 'ALL' && t.department !== departmentFilter) return false;

      if (teamMilestoneFilter === 'DevPending') {
        if (t.dev1TargetDate) return false;
      } else if (teamMilestoneFilter === 'QAPending') {
        if (t.qa1TargetDate) return false;
      } else if (teamMilestoneFilter === 'AllSet') {
        if (!t.dev1TargetDate || !t.qa1TargetDate) return false;
      }

      if (dateFrom && t.raisedDate) {
        const from = new Date(dateFrom);
        from.setHours(0, 0, 0, 0);
        if (t.raisedDate.getTime() < from.getTime()) return false;
      }
      if (dateTo && t.raisedDate) {
        const to = new Date(dateTo);
        to.setHours(23, 59, 59, 999);
        if (t.raisedDate.getTime() > to.getTime()) return false;
      }

      return true;
    });
  }, [tickets, search, clientFilter, moduleFilter, departmentFilter, teamMilestoneFilter, dateFrom, dateTo]);

  const hasActiveFilters = Boolean(
    search ||
      clientFilter !== 'ALL' ||
      moduleFilter !== 'ALL' ||
      departmentFilter !== 'ALL' ||
      teamMilestoneFilter !== 'ALL' ||
      dateFrom ||
      dateTo
  );

  const table = columnFilter(filteredTickets, {
    Department: t => t.department,
    'Raised Date': t => t.raisedDateFormatted,
    'Sup Action Time': t => t.supActionTakenTime,
    'Ticket Status': t => t.status || 'Unknown',
    Action: t => actionOf(t.ticketNo),
    Detail: t => t.details,
    Client: t => t.client,
    Module: t => t.module,
    'Dev 1 Target': t => formatDateToDisplay(t.dev1TargetDate),
    'Dev 1 Revised': t => formatDateToDisplay(t.dev1RevisedDate),
    'Dev 2 Target': t => formatDateToDisplay(t.dev2TargetDate),
    'Dev 2 Revised': t => formatDateToDisplay(t.dev2RevisedDate),
    'QA 1 Target': t => formatDateToDisplay(t.qa1TargetDate),
    'QA 1 Revised': t => formatDateToDisplay(t.qa1RevisedDate),
    'QA 2 Target': t => formatDateToDisplay(t.qa2TargetDate),
    'QA 2 Revised': t => formatDateToDisplay(t.qa2RevisedDate),
  });
  const page = pageOf(table.rows, t => t.ticketNo);

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Target Date
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            View committed Dev and QA milestone target dates across all active tickets.
          </p>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <FilterBox
        right={hasActiveFilters && (
          <TableClearButton
            title="Reset all filters"
            onClick={() => {
              table.clear();
              setSearch('');
              setClientFilter('ALL');
              setModuleFilter('ALL');
              setDepartmentFilter('ALL');
              setTeamMilestoneFilter('ALL');
              setDateFrom('');
              setDateTo('');
              setDateRangeError(null);
            }}
          />
        )}
      >
        <FilterSelect label="Client" icon={<Filter className="w-4 h-4 text-[#006B81]" />} value={clientFilter} onChange={setClientFilter}>
          <option value="ALL">All Clients ({filterOptions.clients.length})</option>
          {filterOptions.clients.map(c => (
            <option key={c} value={c}>{c}</option>
          ))}
        </FilterSelect>
        <FilterSelect label="Module" value={moduleFilter} onChange={setModuleFilter}>
          <option value="ALL">All Modules ({filterOptions.modules.length})</option>
          {filterOptions.modules.map(m => (
            <option key={m} value={m}>{m}</option>
          ))}
        </FilterSelect>
        <FilterSelect label="Department" value={departmentFilter} onChange={setDepartmentFilter}>
          <option value="ALL">All Departments</option>
          {filterOptions.departments.map(d => (
            <option key={d} value={d}>{d}</option>
          ))}
        </FilterSelect>
        <FilterSelect label="Milestone" value={teamMilestoneFilter} onChange={v => setTeamMilestoneFilter(v as any)}>
          <option value="ALL">All Milestone States</option>
          <option value="DevPending">Dev Target Pending</option>
          <option value="QAPending">QA Target Pending</option>
          <option value="AllSet">All Milestones Set</option>
        </FilterSelect>
        <FilterRange>
          <FilterDate
            label="Raised From"
            value={dateFrom}
            max={dateTo}
            invalid={Boolean(dateRangeError)}
            onChange={val => {
              if (val && dateTo && val > dateTo) {
                setDateRangeError('From Date must be earlier than To Date');
                return;
              }
              setDateRangeError(null);
              setDateFrom(val);
            }}
          />
          <FilterDate
            label="To"
            value={dateTo}
            min={dateFrom}
            invalid={Boolean(dateRangeError)}
            onChange={val => {
              if (val && dateFrom && val < dateFrom) {
                setDateRangeError('To Date must be greater than From Date');
                return;
              }
              setDateRangeError(null);
              setDateTo(val);
            }}
          />
        </FilterRange>
        {dateRangeError && <FilterError>{dateRangeError}</FilterError>}
      </FilterBox>

      {/* Main Target Dates Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col">
        <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <TableSearch value={search} onChange={setSearch} placeholder="Search ticket, client, module, details..." />
            <span className="text-xs font-bold text-slate-900">
              Target Milestones Matrix
            </span>
            <span className="text-xs text-slate-500 font-medium tabular-nums">
              ({table.rows.length} records)
            </span>
          </div>
          <TableClearButton
            onClick={() => {
              table.clear();
              setSearch('');
              setClientFilter('ALL');
              setModuleFilter('ALL');
              setDepartmentFilter('ALL');
              setTeamMilestoneFilter('ALL');
              setDateFrom('');
              setDateTo('');
              setDateRangeError(null);
            }}
          />

        </div>

        <TicketStatusCounts statuses={table.rows.map(t => t.ticketStatus)} />
        <div
          ref={tableContainerRef}
          className="overflow-x-auto overflow-y-auto max-h-[70vh] scroll-smooth"
        >
          <table className="w-full text-left text-xs border-collapse [&_tbody_td]:h-9">
            <thead className="bg-slate-900 text-white font-semibold text-xs sticky top-0 z-20">
              <tr>
                <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap sticky left-0 z-30 bg-slate-900 min-w-[50px]">
                  Sl No
                </th>
                <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap sticky left-[50px] z-30 bg-slate-900 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.3)] min-w-[150px]">Ticket No</th>
                <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Department')}</th>
                <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Raised Date')}</th>
                <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Sup Action Time')}</th>
                <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Ticket Status')}</th>
                <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Action')}</th>
                <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap min-w-[200px]">{table.head('Detail')}</th>
                <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Client')}</th>
                <th id="target-dates-module-col" className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Module')}</th>

                {/* Dev Target Milestones */}
                <th id="dev1-target-col" className="py-1.5 px-3 bg-slate-900 text-white border-r border-slate-800 whitespace-nowrap">{table.head('Dev 1 Target')}</th>
                <th className="py-1.5 px-3 bg-slate-900 text-white border-r border-slate-800 whitespace-nowrap">{table.head('Dev 1 Revised')}</th>
                <th className="py-1.5 px-3 bg-slate-900 text-white border-r border-slate-800 whitespace-nowrap">{table.head('Dev 2 Target')}</th>
                <th className="py-1.5 px-3 bg-slate-900 text-white border-r border-slate-800 whitespace-nowrap">{table.head('Dev 2 Revised')}</th>

                {/* QA Target Milestones */}
                <th className="py-1.5 px-3 bg-slate-900 text-white border-r border-slate-800 whitespace-nowrap">{table.head('QA 1 Target')}</th>
                <th className="py-1.5 px-3 bg-slate-900 text-white border-r border-slate-800 whitespace-nowrap">{table.head('QA 1 Revised')}</th>
                <th className="py-1.5 px-3 bg-slate-900 text-white border-r border-slate-800 whitespace-nowrap">{table.head('QA 2 Target')}</th>
                <th className="py-1.5 px-3 bg-slate-900 text-white border-r border-slate-800 whitespace-nowrap">{table.head('QA 2 Revised')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {table.rows.length === 0 && (
                <tr>
                  <td colSpan={18} className="py-10 text-center text-slate-400">No tickets match the current filter.</td>
                </tr>
              )}
              {page.rows.map((t, idx) => {
                const renderDateCell = (
                  field: MilestoneField
                ) => {
                  const val = t[field];

                  return (
                    <td
                      className="py-1 px-3 whitespace-nowrap border-r border-slate-200"
                    >
                      <div className="flex items-center">
                        {val ? (
                          <span className="text-xs font-medium text-slate-700 tabular-nums">
                            {formatDateToDisplay(val)}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </div>
                    </td>
                  );
                };

                return (
                  <tr key={t.ticketNo} className="hover:bg-[#E6F3F6]/40 transition-colors group">
                    <td className="py-1 px-3 text-slate-500 font-medium border-r border-slate-200 sticky left-0 z-10 bg-white group-hover:bg-slate-50 tabular-nums">
                      {page.start + idx + 1}
                    </td>
                    <td className="py-1 px-3 font-bold border-r border-slate-200 whitespace-nowrap sticky left-[50px] z-10 bg-white group-hover:bg-slate-50 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.06)]">
                      <TicketNoCell ticketNo={t.ticketNo} ticket={t} />
                    </td>
                    <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                      {t.department}
                    </td>
                    <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap tabular-nums text-slate-700 font-medium">
                      {t.raisedDateFormatted}
                    </td>
                    <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                      {t.supActionTakenTime || '—'}
                    </td>
                    <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium"><ActionText ticketNo={t.ticketNo} /></td>
                    <td className="py-1 px-3 border-r border-slate-200 max-w-xs truncate text-slate-700 font-medium" title={t.details}>
                      {t.details || '—'}
                    </td>
                    <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                      {t.client}
                    </td>
                    <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                      {t.module}
                    </td>

                    {/* Dev Targets */}
                    {renderDateCell('dev1TargetDate')}
                    {renderDateCell('dev1RevisedDate')}
                    {renderDateCell('dev2TargetDate')}
                    {renderDateCell('dev2RevisedDate')}

                    {/* QA Targets */}
                    {renderDateCell('qa1TargetDate')}
                    {renderDateCell('qa1RevisedDate')}
                    {renderDateCell('qa2TargetDate')}
                    {renderDateCell('qa2RevisedDate')}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <TablePager paged={page} />
      </div>
    </div>
  );
};
