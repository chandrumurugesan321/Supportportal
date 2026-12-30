import React, { useState, useMemo, useRef } from 'react';
import { TicketStatusCounts } from '../components/TicketStatusCounts';
import { TablePager, usePaging } from '../components/TablePager';
import { useColumnFilter } from '../components/ColumnFilter';
import { ActionText } from '../components/ActionText';
import { TicketNoCell } from '../components/TicketNoCell';
import { TableSearch, TableClearButton } from '../components/TableToolbar';
import {
  Activity,
  Info,
  Search,
  ChevronLeft,
  ChevronRight,
  Filter,
} from 'lucide-react';
import { useTickets } from '../context/TicketContext';
import { StatusBadge } from '../components/StatusBadge';
import { PriorityBadge } from '../components/PriorityBadge';
import { EmptyState } from '../components/EmptyState';
import { FilterBox, FilterField, FilterSelect } from '../components/FilterControls';
import { FilteredCountBanner } from '../components/FilteredCountBanner';
import { formatDateToDisplay } from '../utils/excelParser';

export const LiveMonitoringPage: React.FC = () => {
  const pageOf = usePaging('live-monitoring');
  const columnFilter = useColumnFilter('live-monitoring');
  const { tickets, actionOf } = useTickets();

  const [includeHold, setIncludeHold] = useState<boolean>(false);
  const [filterDept, setFilterDept] = useState<string>('ALL');
  const [filterPriority, setFilterPriority] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterResource, setFilterResource] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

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

  // Active statuses definition
  const baseActiveStatuses = [
    'open',
    'in progress',
    'under development',
    'under qa',
    'pending',
    'reopened',
    'active',
    'wip',
  ];

  const activeTickets = useMemo(() => {
    return tickets.filter(t => {
      const s = (t.status || '').toLowerCase().trim();

      // Exclude resolved / closed
      if (s === 'resolved' || s === 'closed' || s === 'completed' || s === 'cancelled') {
        return false;
      }

      // Check if status is hold
      const isHold = s.includes('hold');
      if (isHold && !includeHold) {
        return false;
      }

      // Must match base active or be on hold (if enabled)
      const isActive =
        baseActiveStatuses.some(statusPrefix => s.includes(statusPrefix)) ||
        (includeHold && isHold) ||
        (s !== 'resolved' && s !== 'closed' && s !== 'cancelled');

      if (!isActive) return false;

      if (!t.isLiveStoppage) return false;

      // Filter by Department
      if (filterDept !== 'ALL' && t.department !== filterDept) return false;

      // Filter by Priority
      if (filterPriority !== 'ALL' && t.priority !== filterPriority) return false;

      // Filter by Status
      if (filterStatus !== 'ALL' && t.status !== filterStatus) return false;

      // Filter by Support Resource
      if (filterResource !== 'ALL' && t.supportResource !== filterResource) return false;

      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matches =
          t.ticketNo.toLowerCase().includes(q) ||
          t.client.toLowerCase().includes(q) ||
          t.department.toLowerCase().includes(q) ||
          t.module.toLowerCase().includes(q) ||
          t.priority.toLowerCase().includes(q) ||
          t.status.toLowerCase().includes(q) ||
          t.details.toLowerCase().includes(q) ||
          t.supportResource.toLowerCase().includes(q);
        if (!matches) return false;
      }

      return true;
    });
  }, [tickets, includeHold, filterDept, filterPriority, filterStatus, filterResource, searchQuery]);

  // Dropdown options
  const filterOptions = useMemo(() => {
    const depts = new Set<string>();
    const priorities = new Set<string>();
    const statuses = new Set<string>();
    const resources = new Set<string>();

    tickets.forEach(t => {
      if (t.department) depts.add(t.department);
      if (t.priority) priorities.add(t.priority);
      if (t.status) statuses.add(t.status);
      if (t.supportResource) resources.add(t.supportResource);
    });

    return {
      depts: Array.from(depts).sort(),
      priorities: Array.from(priorities).sort(),
      statuses: Array.from(statuses).sort(),
      resources: Array.from(resources).sort(),
    };
  }, [tickets]);

  // Build filter chips for the live stoppage banner
  const liveBaseCount = tickets.filter(t => {
    const s = (t.status || '').toLowerCase().trim();
    const isResolved = s === 'resolved' || s === 'closed' || s === 'completed' || s === 'cancelled';
    return t.isLiveStoppage && !isResolved;
  }).length;

  const liveChips = [
    ...(includeHold ? [{ label: 'Hold', value: 'Included', onRemove: () => setIncludeHold(false) }] : []),
    ...(filterDept !== 'ALL' ? [{ label: 'Dept', value: filterDept, onRemove: () => setFilterDept('ALL') }] : []),
    ...(filterPriority !== 'ALL' ? [{ label: 'Priority', value: filterPriority, onRemove: () => setFilterPriority('ALL') }] : []),
    ...(filterStatus !== 'ALL' ? [{ label: 'Status', value: filterStatus, onRemove: () => setFilterStatus('ALL') }] : []),
    ...(filterResource !== 'ALL' ? [{ label: 'Assignee', value: filterResource, onRemove: () => setFilterResource('ALL') }] : []),
    ...(searchQuery.trim() ? [{ label: 'Search', value: `"${searchQuery}"`, onRemove: () => setSearchQuery('') }] : []),
  ];

  const table = columnFilter(activeTickets, {
    Priority: t => t.priority || 'Medium',
    'Raised Date': t => t.raisedDateFormatted,
    Department: t => t.department,
    'Assigned Dept': t => t.assignedDepartment,
    Status: t => t.status || 'Unknown',
    Action: t => actionOf(t.ticketNo),
    'Dev Target Date': t => formatDateToDisplay(t.devRevisedDate ?? t.devTargetDate),
    'QA Target Date': t => formatDateToDisplay(t.qaRevisedDate ?? t.qaTargetDate),
  });
  const page = pageOf(table.rows, t => t.ticketNo);

  return (
    <div className="space-y-5">
      {/* Filtered Count Banner */}
      <FilteredCountBanner
        filteredCount={activeTickets.length}
        totalCount={liveBaseCount}
        noun="live stoppage tickets"
        chips={liveChips}
        onClearAll={liveChips.length > 0 ? () => { setIncludeHold(false); setFilterDept('ALL'); setFilterPriority('ALL'); setFilterStatus('ALL'); setFilterResource('ALL'); setSearchQuery(''); } : undefined}
      />

      {/* Subtle Info Banner */}
      <div className="p-4 rounded-xl bg-white border border-slate-200 text-slate-600 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Info className="w-4 h-4 text-[#006B81] shrink-0" />
          <span>Data reflects the last uploaded Excel file only. No automatic synchronization.</span>
        </div>
        <div className="flex items-center gap-2 sm:shrink-0">
          <span className="w-2 h-2 rounded-full bg-[#006B81]" />
          <span className="font-semibold text-slate-700">Workbook Snapshot</span>
        </div>
      </div>

      {/* Control Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Live Stoppage Tickets</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeTickets.length} active stoppage tickets require attention
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="inline-flex items-center gap-2.5 bg-[#E6F3F6] px-3.5 py-2.5 rounded-xl border border-[#006B81]/30">
              <span className="w-2 h-2 rounded-full bg-[#006B81]" />
              <span className="text-xs font-semibold text-[#006B81] whitespace-nowrap">Live Stoppage Only</span>
            </div>
          </div>
        </div>

      </div>

      <FilterBox>
        <FilterSelect label="Department" icon={<Filter className="w-4 h-4 text-[#006B81]" />} value={filterDept} onChange={setFilterDept}>
          <option value="ALL">All Departments</option>
          {filterOptions.depts.map(d => (
            <option key={d} value={d}>{d}</option>
          ))}
        </FilterSelect>
        <FilterSelect label="Priority" value={filterPriority} onChange={setFilterPriority}>
          <option value="ALL">All Priorities</option>
          {filterOptions.priorities.map(p => (
            <option key={p} value={p}>{p}</option>
          ))}
        </FilterSelect>
        <FilterSelect label="Status" value={filterStatus} onChange={setFilterStatus}>
          <option value="ALL">All Statuses</option>
          {filterOptions.statuses.map(s => (
            <option key={s} value={s}>{s}</option>
          ))}
        </FilterSelect>
        <FilterField label="Include Hold Status">
          <button
            id="holdToggle"
            type="button"
            role="switch"
            aria-checked={includeHold}
            onClick={() => setIncludeHold(prev => !prev)}
            className={`w-10 h-5 flex items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out cursor-pointer ${
              includeHold ? 'bg-[#006B81]' : 'bg-slate-300'
            }`}
          >
            <div
              className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform duration-200 ease-in-out ${
                includeHold ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </FilterField>
      </FilterBox>

      {/* Table */}
      {activeTickets.length > 0 || searchQuery.trim() !== '' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col justify-between">
          {/* Table Top Navigation & Easy Scroll Toolbar */}
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <TableSearch value={searchQuery} onChange={setSearchQuery} />
              <span className="text-xs font-bold text-slate-800">
                Stoppage Register
              </span>
              <span className="text-xs text-slate-500 font-medium">
                ({table.rows.length} active records)
              </span>
            </div>
            <TableClearButton onClick={() => { table.clear(); setIncludeHold(false); setFilterDept('ALL'); setFilterPriority('ALL'); setFilterStatus('ALL'); setFilterResource('ALL'); setSearchQuery(''); }} />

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
                  <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Priority')}</th>
                  <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Raised Date')}</th>
                  <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Department')}</th>
                  <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Assigned Dept')}</th>
                  <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Status')}</th>
                  <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Action')}</th>
                  <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Dev Target Date')}</th>
                  <th className="py-1.5 px-3 whitespace-nowrap">{table.head('QA Target Date')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {table.rows.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-400">No tickets match the current filter.</td>
                  </tr>
                )}
                {page.rows.map((t, idx) => (
                  <tr key={t.ticketNo} className="hover:bg-[#E6F3F6]/40 transition-colors group">
                    <td className="py-1 px-3 text-slate-500 font-medium border-r border-slate-200 sticky left-0 z-10 bg-white group-hover:bg-slate-50 tabular-nums">
                      {page.start + idx + 1}
                    </td>
                    <td className="py-1 px-3 font-bold border-r border-slate-200 whitespace-nowrap sticky left-[50px] z-10 bg-white group-hover:bg-slate-50 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.06)]">
                      <TicketNoCell ticketNo={t.ticketNo} ticket={t} />
                    </td>
                    <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                      <PriorityBadge priority={t.priority} />
                    </td>
                    <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                      {t.raisedDateFormatted}
                    </td>
                    <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">{t.department}</td>
                    <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">{t.assignedDepartment}</td>
                    <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium"><ActionText ticketNo={t.ticketNo} /></td>
                    <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                      {formatDateToDisplay(t.devRevisedDate ?? t.devTargetDate)}
                      {t.devRevisedDate && (
                        <span className="ml-1 text-xs text-[#006B81] font-semibold">(Rev)</span>
                      )}
                    </td>
                    <td className="py-1 px-3 whitespace-nowrap text-slate-700 font-medium">
                      {formatDateToDisplay(t.qaRevisedDate ?? t.qaTargetDate)}
                      {t.qaRevisedDate && (
                        <span className="ml-1 text-xs text-[#006B81] font-semibold">(Rev)</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePager paged={page} />
        </div>
      ) : (
        <EmptyState
          title="No live stoppage tickets match these filters"
          message="Try adjusting the department, status, assignee, or search filters to see matching stoppage tickets."
        />
      )}
    </div>
  );
};
