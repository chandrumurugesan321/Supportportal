import React, { useState, useMemo, useRef, useEffect } from 'react';
import { NatureChips, NaturePick } from '../components/NatureChips';
import { TicketStatusCounts } from '../components/TicketStatusCounts';
import { TablePager, usePaging } from '../components/TablePager';
import { useColumnFilter } from '../components/ColumnFilter';
import { ActionText } from '../components/ActionText';
import { TicketNoCell } from '../components/TicketNoCell';
import { TableSearch, TableClearButton } from '../components/TableToolbar';
import {
  Search,
  Download,
  ChevronLeft, 
  ChevronRight,
  Filter,
  Users,
  X,
  MousePointerClick,
} from 'lucide-react';
import { useTickets, INITIAL_FILTERS } from '../context/TicketContext';
import { StatusBadge } from '../components/StatusBadge';
import { PriorityBadge } from '../components/PriorityBadge';
import { EmptyState } from '../components/EmptyState';
import { FilterBox, FilterDate, FilterError, FilterRange, FilterSelect } from '../components/FilterControls';
import { FilteredCountBanner } from '../components/FilteredCountBanner';
import { exportTicketsToExcel } from '../utils/excelExporter';
import { departmentOf, hasTemporarySolution, isDefectNature, natureKey, overallDays as ticketAgeDays } from '../utils/ticketMetrics';
import { Ticket } from '../types/ticket';
import { getAllTicketsTitle } from '../utils/drilldownTitle';
import { SupportAgingBarChart } from '../components/charts/SupportAgingBarChart';

/** The total in the middle of the circle was clicked: every ticket, whatever its age */
const ALL_AGES = 'ALL';

// Aging buckets for the Total Tickets drill-down (office days since raised)
const AGING_BUCKETS: { key: string; label: string; min: number; max: number; color: string }[] = [
  { key: '0-5', label: '0-5 Days', min: 0, max: 5, color: '#94A3B8' },
  { key: '6-10', label: '6-10 Days', min: 6, max: 10, color: '#38BDF8' },
  { key: '11-20', label: '11-20 Days', min: 11, max: 20, color: '#0284C7' },
  { key: '21-30', label: '21-30 Days', min: 21, max: 30, color: '#006B81' },
  { key: '31-60', label: '31-60 Days', min: 31, max: 60, color: '#0F766E' },
  { key: '61-90', label: '61-90 Days', min: 61, max: 90, color: '#334155' },
  { key: '90+', label: '90+ Days', min: 91, max: Infinity, color: '#0F172A' },
];
const NO_DATE_BUCKET = { key: 'no-date', label: 'No Raised Date', color: '#64748B' };

const isDataUpdate = (t: Ticket): boolean => natureKey(t) === 'data update';
const moduleOf = (t: Ticket): string => (t.module || '').trim() || 'No Module';

const bucketKeyOf = (t: Ticket): string => {
  const d = ticketAgeDays(t);
  if (d === null) return NO_DATE_BUCKET.key;
  return AGING_BUCKETS.find(b => d >= b.min && d <= b.max)?.key || '90+';
};

export const AllTicketsPage: React.FC = () => {
  const {
    tickets,
    allSupportTickets,
    ticketsDetailsAll,
    rawHeaders,
    filters,
    setFilters,
    actionOf,
  } = useTickets();
  const pageOf = usePaging(`all-tickets: ${getAllTicketsTitle(filters)}`); // each Dashboard card and department is a table of its own

  const isLiveStoppageDrilldown = (filters as { liveStoppage?: string }).liveStoppage === 'Yes';
  const isTempSolDrilldown = (filters as { temporarySolution?: string }).temporarySolution === 'Yes';
  const isTotalTicketsDrilldown = (filters as { totalTicketsDrilldown?: string }).totalTicketsDrilldown === 'Yes';

  // When drilling down from Dashboard Department-wise Tickets (assignedDepartment filter),
  // use the active open `tickets` list so counts match Dashboard 100%;
  // when drilling down from Live Stoppage or Temp Sol Given KPI, use `ticketsDetailsAll` so the list matches the card.
  // Tickets Details has no Open / Closed column: take it from Support Analysis, so the Status filter and the counts work.
  const detailsTickets = useMemo(() => {
    if (ticketsDetailsAll.length === 0) return tickets;
    const keyOf = (t: Ticket) => t.ticketNo.toLowerCase().trim();
    const statusByNo = new Map([...tickets, ...allSupportTickets].map(t => [keyOf(t), t.status]));
    return ticketsDetailsAll.map(t => ({ ...t, status: statusByNo.get(keyOf(t)) ?? t.status }));
  }, [ticketsDetailsAll, allSupportTickets, tickets]);
  const sourceTickets = isLiveStoppageDrilldown || isTempSolDrilldown
    ? detailsTickets
    : filters.assignedDepartment !== 'ALL'
      ? tickets
      : allSupportTickets.length > 0
        ? allSupportTickets
        : tickets;

  const [dateRangeError, setDateRangeError] = useState<string | null>(null);
  const [clientQuickSearch, setClientQuickSearch] = useState<string>('');
  const [agingBucket, setAgingBucket] = useState<string | null>(null);
  const columnFilter = useColumnFilter(`${getAllTicketsTitle(filters)} ${agingBucket ?? ''}`);

  // Department-wise Tickets drill-down: chosen module box. A new department or client starts again from all modules.
  const isDepartmentDrilldown = filters.assignedDepartment !== 'ALL';
  const [deptModule, setDeptModule] = useState<string>('ALL');
  const [deptNature, setDeptNature] = useState<NaturePick | 'all'>('all');
  const pickModule = (module: string, nature: NaturePick | 'all' = 'all') => { setDeptModule(module); setDeptNature(nature); };
  useEffect(() => { setDeptModule('ALL'); setDeptNature('all'); }, [filters.assignedDepartment, filters.client]);

  // New client selection -> start again from the aging summary (the all tickets view stays open)
  useEffect(() => {
    setAgingBucket(prev => (prev === ALL_AGES ? prev : null));
  }, [filters.client]);

  // Table horizontal scrolling ref & helpers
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

  // Extract distinct dropdown options (scoped by assignedDepartment when drilled down from Dashboard)
  const filterOptions = useMemo(() => {
    const priorities = new Set<string>();
    const departments = new Set<string>();
    const clients = new Set<string>();
    const modules = new Set<string>();

    const optionBase =
      filters.assignedDepartment !== 'ALL'
        ? sourceTickets.filter(
            t => departmentOf(t) === filters.assignedDepartment
          )
        : sourceTickets;

    optionBase.forEach(t => {
      if (t.priority) priorities.add(t.priority);
      departments.add(departmentOf(t));
      if (t.client) clients.add(t.client);
      if (t.module) modules.add(t.module);
    });

    return {
      priorities: Array.from(priorities).sort(),
      departments: Array.from(departments).sort(),
      clients: Array.from(clients).sort(),
      modules: Array.from(modules).sort(),
    };
  }, [sourceTickets, filters.assignedDepartment]);

  // Apply Search + Filters
  const filteredTickets = useMemo(() => {
    return sourceTickets.filter(t => {
      // 1. Search Query
      if (filters.search.trim()) {
        const q = filters.search.toLowerCase().trim();
        const matchesSearch =
          t.ticketNo.toLowerCase().includes(q) ||
          t.client.toLowerCase().includes(q) ||
          departmentOf(t).toLowerCase().includes(q) ||
          t.module.toLowerCase().includes(q) ||
          t.supportResource.toLowerCase().includes(q) ||
          t.status.toLowerCase().includes(q) ||
          (t.ticketStatus || '').toLowerCase().includes(q) ||
          t.details.toLowerCase().includes(q) ||
          (t.isLiveStoppage && ('live stopage'.includes(q) || 'stoppage'.includes(q)));
        if (!matchesSearch) return false;
      }

      // 2. Priority
      if (filters.priority !== 'ALL' && t.priority !== filters.priority) return false;

      // 3. Department
      if (filters.department !== 'ALL' && departmentOf(t) !== filters.department) return false;

      // 3b. Assigned / Current Department (from Dashboard Department-wise Tickets click)
      if (filters.assignedDepartment !== 'ALL') {
        if (departmentOf(t) !== filters.assignedDepartment) return false;
      }

      // 3c. Live Stoppage (from Dashboard Live Stoppage click)
      if (isLiveStoppageDrilldown && !t.isLiveStoppage) {
        return false;
      }

      // 3d. Temp Sol Given (from Dashboard Temp Sol Given click: Live Stoppage + Temp Sol Given)
      if (isTempSolDrilldown && !(t.isLiveStoppage && hasTemporarySolution(t))) return false;

      // 4. Client
      if (filters.client !== 'ALL' && ((t.client || '').trim() || 'Internal') !== filters.client) return false;

      // 5. Module
      if (filters.module !== 'ALL' && t.module !== filters.module) return false;

      // 6. Status (Open / Closed)
      if (filters.status !== 'ALL') {
        const s = (t.status || '').toLowerCase().trim();
        if (filters.status === 'Open' && s !== 'open') return false;
        if (filters.status === 'Closed' && s !== 'closed' && s !== 'close') return false;
      }

      // 7. Raised Date Range (From - To)
      if (filters.fromDate && t.raisedDate) {
        const from = new Date(filters.fromDate);
        from.setHours(0, 0, 0, 0);
        if (t.raisedDate.getTime() < from.getTime()) return false;
      }
      if (filters.toDate && t.raisedDate) {
        const to = new Date(filters.toDate);
        to.setHours(23, 59, 59, 999);
        if (t.raisedDate.getTime() > to.getTime()) return false;
      }

      return true;
    });
  }, [sourceTickets, filters]);

  // Client-wise breakdown for the active department/filters (excluding client filter so all clients stay clickable)
  const clientMetrics = useMemo(() => {
    const base = sourceTickets.filter(t => {
      if (filters.search.trim()) {
        const q = filters.search.toLowerCase().trim();
        const matchesSearch =
          t.ticketNo.toLowerCase().includes(q) ||
          t.client.toLowerCase().includes(q) ||
          departmentOf(t).toLowerCase().includes(q) ||
          t.module.toLowerCase().includes(q) ||
          t.supportResource.toLowerCase().includes(q) ||
          t.status.toLowerCase().includes(q) ||
          (t.ticketStatus || '').toLowerCase().includes(q) ||
          t.details.toLowerCase().includes(q) ||
          (t.isLiveStoppage && ('live stopage'.includes(q) || 'stoppage'.includes(q)));
        if (!matchesSearch) return false;
      }
      if (filters.priority !== 'ALL' && t.priority !== filters.priority) return false;
      if (filters.department !== 'ALL' && departmentOf(t) !== filters.department) return false;
      if (filters.assignedDepartment !== 'ALL') {
        if (departmentOf(t) !== filters.assignedDepartment) return false;
      }
      if (isLiveStoppageDrilldown && !t.isLiveStoppage) return false;
      if (isTempSolDrilldown && !(t.isLiveStoppage && hasTemporarySolution(t))) return false;
      if (filters.module !== 'ALL' && t.module !== filters.module) return false;
      if (filters.status !== 'ALL') {
        const s = (t.status || '').toLowerCase().trim();
        if (filters.status === 'Open' && s !== 'open') return false;
        if (filters.status === 'Closed' && s !== 'closed' && s !== 'close') return false;
      }
      if (filters.fromDate && t.raisedDate) {
        const from = new Date(filters.fromDate);
        from.setHours(0, 0, 0, 0);
        if (t.raisedDate.getTime() < from.getTime()) return false;
      }
      if (filters.toDate && t.raisedDate) {
        const to = new Date(filters.toDate);
        to.setHours(23, 59, 59, 999);
        if (t.raisedDate.getTime() > to.getTime()) return false;
      }
      return true;
    });

    const map = new Map<string, number>();
    base.forEach(t => {
      const c = (t.client || '').trim() || 'Internal';
      map.set(c, (map.get(c) || 0) + 1);
    });
    const total = base.length;
    return Array.from(map.entries())
      .map(([client, count]) => ({
        client,
        count,
        percentage: total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.count - a.count);
  }, [sourceTickets, filters]);

  // Aging summary (Total Tickets drill-down): counts per bucket for the selected client / all clients
  const agingSummary = useMemo(() => {
    const counts = new Map<string, number>();
    filteredTickets.forEach(t => {
      const k = bucketKeyOf(t);
      counts.set(k, (counts.get(k) || 0) + 1);
    });
    const total = filteredTickets.length;
    const rows = AGING_BUCKETS.map(b => ({ key: b.key, label: b.label, color: b.color, count: counts.get(b.key) || 0 }));
    const noDate = counts.get(NO_DATE_BUCKET.key) || 0;
    if (noDate > 0) rows.push({ ...NO_DATE_BUCKET, count: noDate });
    return rows.map(r => ({ ...r, sharePercent: total > 0 ? Math.round((r.count / total) * 100) : 0 }));
  }, [filteredTickets]);

  const selectedBucketMeta = agingSummary.find(b => b.key === agingBucket) || null;

  // Module boxes (Department-wise Tickets drill-down): tickets of the chosen client, most first
  const deptTickets = useMemo(() => {
    if (!isDepartmentDrilldown) return [];
    // Tickets Details has no Nature column: take it from Support Analysis
    const keyOf = (t: Ticket) => t.ticketNo.toLowerCase().trim();
    const natureByNo = new Map(allSupportTickets.map(t => [keyOf(t), t.nature]));
    return filteredTickets.map(t => ({ ...t, nature: t.nature || natureByNo.get(keyOf(t)) || '' }));
  }, [isDepartmentDrilldown, filteredTickets, allSupportTickets]);
  const moduleMetrics = useMemo(() => {
    const map = new Map<string, Ticket[]>();
    deptTickets.forEach(t => map.set(moduleOf(t), [...(map.get(moduleOf(t)) || []), t]));
    return [...map]
      .map(([name, list]) => ({
        name,
        count: list.length,
        defect: list.filter(isDefectNature).length,
        dataUpdate: list.filter(isDataUpdate).length,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [deptTickets]);

  // Rows shown in the register: in Total Tickets drill-down only the clicked aging bucket, or all; oldest first
  const displayTickets = useMemo(() => {
    if (isDepartmentDrilldown) {
      return deptTickets.filter(t =>
        (deptModule === 'ALL' || moduleOf(t) === deptModule) &&
        (deptNature === 'all' || (deptNature === 'defect' ? isDefectNature(t) : isDataUpdate(t)))
      );
    }
    if (!isTotalTicketsDrilldown || !agingBucket) return filteredTickets;
    return filteredTickets
      .filter(t => agingBucket === ALL_AGES || bucketKeyOf(t) === agingBucket)
      .sort((a, b) => (ticketAgeDays(b) ?? -1) - (ticketAgeDays(a) ?? -1));
  }, [filteredTickets, isTotalTicketsDrilldown, agingBucket, isDepartmentDrilldown, deptTickets, deptModule, deptNature]);

  // Reset = back to how this page was opened (Total Tickets: the aging circle), never to the plain list of all tickets
  const viewStart = {
    ...filters,
    ...INITIAL_FILTERS,
    assignedDepartment: filters.assignedDepartment,
    status: isTotalTicketsDrilldown || isDepartmentDrilldown || getAllTicketsTitle(filters) === 'Department-wise Tickets' ? 'Open' : 'ALL',
  };
  const hasActiveFilters = (Object.keys(INITIAL_FILTERS) as (keyof typeof INITIAL_FILTERS)[]).some(k => filters[k] !== viewStart[k]);
  const resetView = () => {
    table.clear();
    setFilters(viewStart);
    setDateRangeError(null);
    setAgingBucket(null);
    pickModule('ALL');
  };

  const natureLabel = deptNature === 'defect' ? ' – Defect' : deptNature === 'dataUpdate' ? ' – Data Update' : '';

  // Build filter chips for banner
  const filterChips = [
    ...(filters.search ? [{ label: 'Search', value: `"${filters.search}"`, onRemove: () => { setFilters(p => ({ ...p, search: '' })); } }] : []),
    ...(filters.priority !== 'ALL' ? [{ label: 'Priority', value: filters.priority, onRemove: () => { setFilters(p => ({ ...p, priority: 'ALL' })); } }] : []),
    ...(filters.assignedDepartment !== 'ALL' ? [{ label: 'Current Dept', value: filters.assignedDepartment, onRemove: () => { setFilters(p => ({ ...p, assignedDepartment: 'ALL', status: 'ALL' })); } }] : []),
    ...(isLiveStoppageDrilldown ? [{ label: 'Live Stoppage', value: 'Yes', onRemove: () => { setFilters(p => ({ ...p, liveStoppage: undefined })); } }] : []),
    ...(isTempSolDrilldown ? [{ label: 'Temp Sol Given', value: 'Yes', onRemove: () => { setFilters(p => ({ ...p, temporarySolution: undefined })); } }] : []),
    ...(filters.department !== 'ALL' ? [{ label: 'Dept', value: filters.department, onRemove: () => { setFilters(p => ({ ...p, department: 'ALL' })); } }] : []),
    ...(filters.client !== 'ALL' ? [{ label: 'Client', value: filters.client, onRemove: () => { setFilters(p => ({ ...p, client: 'ALL' })); } }] : []),
    ...(isDepartmentDrilldown && deptModule !== 'ALL' ? [{ label: 'Module', value: `${deptModule}${natureLabel}`, onRemove: () => pickModule('ALL') }] : []),
    ...(filters.module !== 'ALL' ? [{ label: 'Module', value: filters.module, onRemove: () => { setFilters(p => ({ ...p, module: 'ALL' })); } }] : []),
    ...(filters.status !== 'ALL' ? [{ label: 'Status', value: filters.status, onRemove: () => { setFilters(p => ({ ...p, status: 'ALL' })); } }] : []),
    ...(filters.fromDate ? [{ label: 'From', value: filters.fromDate, onRemove: () => { setFilters(p => ({ ...p, fromDate: '' })); } }] : []),
    ...(filters.toDate ? [{ label: 'To', value: filters.toDate, onRemove: () => { setFilters(p => ({ ...p, toDate: '' })); } }] : []),
  ];

  const table = columnFilter(displayTickets, {
    Department: t => departmentOf(t),
    'Ticket Status': t => t.ticketStatus,
    Action: t => actionOf(t.ticketNo),
    'Raised Date': t => t.raisedDateFormatted,
    'Days Pending': t => ticketAgeDays(t),
    'Last Updated Date': t => t.lastUpdatedFormatted,
    Priority: t => t.priority || 'Medium',
    Client: t => t.client,
    Module: t => t.module,
    Status: t => t.status || 'Unknown',
  });
  const page = pageOf(table.rows, t => t.ticketNo);

  return (
    <div className="space-y-5">
      {/* Filtered Count Banner */}
      <FilteredCountBanner
        filteredCount={isDepartmentDrilldown ? displayTickets.length : filteredTickets.length}
        totalCount={sourceTickets.length}
        noun="tickets"
        chips={filterChips}
        onClearAll={hasActiveFilters || deptModule !== 'ALL' ? resetView : undefined}
      />

      {/* Search & Export Toolbar (hidden when drilled down from Dashboard Department-wise Tickets) */}
      {filters.assignedDepartment === 'ALL' && (
        <FilterBox right={hasActiveFilters && <TableClearButton title="Reset all filters" onClick={resetView} />}>
          <FilterSelect label="Priority" icon={<Filter className="w-4 h-4 text-[#006B81]" />} value={filters.priority} onChange={v => setFilters(prev => ({ ...prev, priority: v }))}>
            <option value="ALL">All Priorities</option>
            {filterOptions.priorities.map(p => (
              <option key={p} value={p}>{p}</option>
            ))}
          </FilterSelect>
          <FilterSelect label="Department" value={filters.department} onChange={v => setFilters(prev => ({ ...prev, department: v }))}>
            <option value="ALL">All Departments</option>
            {filterOptions.departments.map(d => (
              <option key={d} value={d}>{d}</option>
            ))}
          </FilterSelect>
          <FilterSelect label="Status" value={filters.status} onChange={v => setFilters(prev => ({ ...prev, status: v }))}>
            <option value="ALL">All (Open &amp; Closed)</option>
            <option value="Open">Open</option>
            <option value="Closed">Closed</option>
          </FilterSelect>
          <FilterSelect label="Client" value={filters.client} onChange={v => setFilters(prev => ({ ...prev, client: v }))}>
            <option value="ALL">All Clients</option>
            {filterOptions.clients.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </FilterSelect>
          <FilterSelect label="Module" value={filters.module} onChange={v => setFilters(prev => ({ ...prev, module: v }))}>
            <option value="ALL">All Modules</option>
            {filterOptions.modules.map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </FilterSelect>
          <FilterRange>
            <FilterDate
              label="Raised From"
              value={filters.fromDate}
              max={filters.toDate}
              invalid={Boolean(dateRangeError)}
              onChange={val => {
                if (val && filters.toDate && val > filters.toDate) {
                  setDateRangeError('From Date must be earlier than To Date');
                  return;
                }
                setDateRangeError(null);
                setFilters(prev => ({ ...prev, fromDate: val }));
              }}
            />
            <FilterDate
              label="To"
              value={filters.toDate}
              min={filters.fromDate}
              invalid={Boolean(dateRangeError)}
              onChange={val => {
                if (val && filters.fromDate && val < filters.fromDate) {
                  setDateRangeError('To Date must be greater than From Date');
                  return;
                }
                setDateRangeError(null);
                setFilters(prev => ({ ...prev, toDate: val }));
              }}
            />
          </FilterRange>
          {dateRangeError && <FilterError>{dateRangeError}</FilterError>}
        </FilterBox>
      )}

      {/* Split Master-Detail Layout when drilled down into Department, otherwise full-width table */}
      <div className="flex flex-col lg:flex-row gap-4 items-start">
        {(isTotalTicketsDrilldown || isLiveStoppageDrilldown || isTempSolDrilldown || filters.assignedDepartment !== 'ALL' || filters.department !== 'ALL') && clientMetrics.length > 0 && (
          <aside className="w-full lg:w-72 shrink-0 bg-white rounded-xl border border-slate-200 overflow-hidden lg:sticky lg:top-[72px]">
            <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-4 h-4 text-[#006B81] shrink-0" />
                <span className="text-xs font-bold text-slate-900 uppercase tracking-wide truncate">
                  Clients ({clientMetrics.length})
                </span>
              </div>
              {filters.client !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => {
                    setFilters(p => ({ ...p, client: 'ALL' }));
                  }}
                  className="text-xs font-semibold text-[#006B81] hover:underline flex items-center gap-0.5 cursor-pointer shrink-0"
                >
                  <span>Clear</span>
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {clientMetrics.length > 5 && (
              <div className="p-2.5 border-b border-slate-100">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Search client..."
                    value={clientQuickSearch}
                    onChange={e => setClientQuickSearch(e.target.value)}
                    className="w-full h-8 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-[#006B81]"
                  />
                </div>
              </div>
            )}

            <div className="p-2 space-y-1 max-h-[65vh] overflow-y-auto">
              <button
                type="button"
                onClick={() => {
                  setFilters(p => ({ ...p, client: 'ALL' }));
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                  filters.client === 'ALL'
                    ? 'bg-[#006B81] text-white font-semibold'
                    : 'text-slate-700 hover:bg-slate-100 font-medium'
                }`}
              >
                <span>All Clients</span>
                <span
                  className={`px-2 py-0.5 rounded-md text-xs font-bold tabular-nums ${
                    filters.client === 'ALL' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {clientMetrics.reduce((acc, c) => acc + c.count, 0)}
                </span>
              </button>

              {clientMetrics
                .filter(cm =>
                  !clientQuickSearch.trim() ||
                  cm.client.toLowerCase().includes(clientQuickSearch.toLowerCase().trim())
                )
                .map(cm => {
                  const isSelected = filters.client === cm.client;
                  return (
                    <button
                      type="button"
                      key={cm.client}
                      onClick={() => {
                        setFilters(p => ({ ...p, client: cm.client }));
                      }}
                      title={`${cm.client} (${cm.count} tickets • ${cm.percentage}%)`}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#006B81] text-white font-semibold'
                          : 'text-slate-700 hover:bg-[#E6F3F6]/60 font-medium'
                      }`}
                    >
                      <span className="truncate flex-1">{cm.client}</span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-xs font-bold tabular-nums shrink-0 ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-800'
                        }`}
                      >
                        {cm.count}
                      </span>
                    </button>
                  );
                })}
            </div>
          </aside>
        )}

        {/* Main Tickets Table Card */}
        <div className="flex-1 min-w-0 w-full space-y-4">
          {isTotalTicketsDrilldown && (
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-3 mb-3 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="text-base font-bold text-slate-900 truncate">
                    Aging – {filters.client === 'ALL' ? 'All Clients' : filters.client}
                  </h2>
                  <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">(office days since raised, leave not counted)</span>
                </div>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-[#E6F3F6] text-[#006B81] tabular-nums shrink-0">
                  {filteredTickets.length} Tickets
                </span>
              </div>

              <SupportAgingBarChart
                buckets={agingSummary.filter(b => b.count > 0 || b.key !== NO_DATE_BUCKET.key)}
                colors={agingSummary.map(b => b.color)}
                centerLabel="Tickets"
                activeLabel={selectedBucketMeta?.label ?? null}
                cardsGridClassName="grid grid-cols-2 md:grid-cols-4 gap-3"
                onBucketClick={b => {
                  if (b.count === 0) return;
                  setAgingBucket(b.key);
                }}
                onCenterClick={() => setAgingBucket(ALL_AGES)}
                centerActive={agingBucket === ALL_AGES}
              />
            </div>
          )}

          {/* Module-wise boxes: same look as Temp Sol Analysis */}
          {isDepartmentDrilldown && moduleMetrics.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-3 mb-3 pb-2 border-b border-slate-100">
                <h2 className="text-base font-bold text-slate-900 truncate">
                  Module-wise – {filters.client === 'ALL' ? 'All Clients' : filters.client}
                </h2>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-[#E6F3F6] text-[#006B81] tabular-nums shrink-0">
                  {filteredTickets.length} Tickets
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                {moduleMetrics.map(m => (
                  <div
                    key={m.name}
                    role="button"
                    tabIndex={0}
                    aria-pressed={deptModule === m.name}
                    title={deptModule === m.name && deptNature === 'all' ? 'Click to see all modules' : `Click to see the ${m.name} tickets`}
                    onClick={() => pickModule(deptModule === m.name && deptNature === 'all' ? 'ALL' : m.name)}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickModule(deptModule === m.name && deptNature === 'all' ? 'ALL' : m.name); } }}
                    className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                      deptModule === m.name ? 'border-[#006B81] bg-[#E6F3F6]/60' : 'border-slate-200 hover:border-[#006B81]'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-semibold text-slate-800 truncate">{m.name}</span>
                      <span className="text-lg font-bold text-slate-900 leading-none tabular-nums">{m.count}</span>
                    </span>
                    <NatureChips
                      defect={m.defect}
                      dataUpdate={m.dataUpdate}
                      active={deptModule === m.name ? deptNature : undefined}
                      onPick={n => (deptModule === m.name && deptNature === n ? pickModule('ALL') : pickModule(m.name, n))}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {isTotalTicketsDrilldown && !agingBucket ? (
            <div className="bg-white rounded-xl border border-dashed border-slate-300 p-6 flex flex-col items-center justify-center text-center gap-1.5">
              <MousePointerClick className="w-6 h-6 text-[#006B81]" />
              <p className="text-sm font-semibold text-slate-800">Click the total in the circle to see all tickets, or an aging box for only those</p>
              <p className="text-xs text-slate-500">Select a client on the left to see that client's aging.</p>
            </div>
          ) : displayTickets.length > 0 || filters.search.trim() !== '' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col justify-between">
          {/* Table Top Navigation & Easy Scroll Toolbar */}
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <TableSearch
                value={filters.search}
                onChange={v => setFilters(prev => ({ ...prev, search: v }))}
                placeholder="Search ticket, client, dept, module, details..."
              />
              <span className="text-xs font-bold text-slate-800">
                {isTotalTicketsDrilldown && agingBucket
                  ? `${filters.client === 'ALL' ? 'All Clients' : filters.client} – ${selectedBucketMeta?.label ?? 'All Tickets'}`
                  : `${getAllTicketsTitle(filters)} Register${isDepartmentDrilldown && deptModule !== 'ALL' ? ` – ${deptModule}${natureLabel}` : ''}`}
              </span>
              <span className="text-xs text-slate-500 font-medium">
                ({table.rows.length} records)
              </span>
            </div>
              <TableClearButton onClick={() => { table.clear(); setFilters(prev => ({ ...prev, search: '', client: isTotalTicketsDrilldown ? prev.client : 'ALL' })); setAgingBucket(null); pickModule('ALL'); }} />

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
                  <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Ticket Status')}</th>
                  <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Action')}</th>
                  <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Raised Date')}</th>
                  {isTotalTicketsDrilldown && (
                    <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Days Pending')}</th>
                  )}
                  <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Last Updated Date')}</th>
                  <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Priority')}</th>
                  <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Client')}</th>
                  <th className="py-1.5 px-3 border-r border-slate-800 whitespace-nowrap">{table.head('Module')}</th>
                  <th className="py-1.5 px-3 whitespace-nowrap">{table.head('Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {table.rows.length === 0 && (
                  <tr>
                    <td colSpan={12} className="py-10 text-center text-slate-400">No tickets match the current filter.</td>
                  </tr>
                )}
                {page.rows.map((t, idx) => {
                  const rowSlNo = page.start + idx + 1;
                  return (
                    <tr key={t.ticketNo} className="hover:bg-[#E6F3F6]/40 transition-colors group">
                      <td className="py-1 px-3 text-slate-500 font-medium border-r border-slate-200 sticky left-0 z-10 bg-white group-hover:bg-slate-50 tabular-nums">
                        {rowSlNo}
                      </td>
                      <td className="py-1 px-3 font-bold border-r border-slate-200 whitespace-nowrap sticky left-[50px] z-10 bg-white group-hover:bg-slate-50 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.06)]">
                        <TicketNoCell ticketNo={t.ticketNo} ticket={t} />
                      </td>
                      <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                        {departmentOf(t)}
                      </td>
                      <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                        {t.ticketStatus || '—'}
                      </td>
                      <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium"><ActionText ticketNo={t.ticketNo} /></td>
                      <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                        {t.raisedDateFormatted}
                      </td>
                      {isTotalTicketsDrilldown && (
                        <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap tabular-nums text-slate-700 font-medium">
                          {ticketAgeDays(t) ?? '—'}
                        </td>
                      )}
                      <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                        {t.lastUpdatedFormatted || '—'}
                      </td>
                      <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                        <PriorityBadge priority={t.priority} />
                      </td>
                      <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                        {t.client}
                      </td>
                      <td className="py-1 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                        {t.module}
                      </td>
                      <td className="py-1 px-3 whitespace-nowrap text-slate-700 font-medium">
                        <StatusBadge status={t.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePager paged={page} />
        </div>
      ) : (
        <EmptyState
          title="No matching tickets found"
          message="No records match your active search terms and filter criteria. Try resetting your filters to view all imported tickets."
          onReset={resetView}
          resetLabel="Clear All Filters"
        />
      )}
        </div>
      </div>
    </div>
  );
};
