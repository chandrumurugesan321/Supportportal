import { Ticket, AgingBucket } from '../types/ticket';
import { calendarShift, officeDaysSince, shiftPath, type OfficeCalendar } from './officeCalendar';

export function getTodayMidnight(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
}

export function getYesterdayMidnight(): Date {
  const today = getTodayMidnight();
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  return y;
}

export function isTicketPendingSupport(ticket: Ticket): boolean {
  const s = (ticket.status || '').toLowerCase().trim();
  return s !== 'resolved' && s !== 'closed' && s !== 'cancelled' && s !== 'completed';
}

export function isTicketLiveOrActive(ticket: Ticket): boolean {
  const s = (ticket.status || '').toLowerCase().trim();
  if (s === 'resolved' || s === 'closed' || s === 'cancelled' || s === 'completed') {
    return false;
  }
  return true;
}

export function isTicketLiveStoppage(ticket: Ticket): boolean {
  return ticket.isLiveStoppage;
}

export function hasTemporarySolution(ticket: Ticket): boolean {
  const checkVal = (v: unknown): boolean => {
    if (v === null || v === undefined) return false;
    const lower = String(v).toLowerCase().trim();
    // Strictly match: 'yes', 'y', 'true', '1', 'given', 'provided', or starts with 'yes'
    if (['yes', 'y', 'true', '1', 'given', 'provided'].includes(lower)) {
      return true;
    }
    if (lower.startsWith('yes')) {
      return true;
    }
    return false;
  };

  if (ticket.temporarySolution && checkVal(ticket.temporarySolution)) {
    return true;
  }

  if (ticket.rawRow) {
    for (const [key, val] of Object.entries(ticket.rawRow)) {
      if (!val) continue;
      const lowerKey = key.toLowerCase();
      if (
        lowerKey.includes('temp sol') ||
        lowerKey.includes('temp solution') ||
        lowerKey.includes('temporary solution') ||
        lowerKey.includes('workaround')
      ) {
        if (checkVal(val)) {
          return true;
        }
      }
    }
  }

  return false;
}

export function isSameDay(d1: Date | null, d2: Date): boolean {
  if (!d1) return false;
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}

export interface DashboardKpis {
  totalTickets: number;
  liveActive: number;
  liveStoppage: number;
  tempSolution: number;
  yesterdayTickets: number;
  yesterdayOpen: number;
  yesterdayClosed: number;
  yesterdayDefect: number;
  yesterdayDataUpdate: number;
}

// Defect group (same as Daily Basis sheet / Support Review):
// Defect + Logical + Performance + Missed during Test Execution + Due to Impact of Solved Points
const DEFECT_NATURES = new Set([
  'defect',
  'logical',
  'performance',
  'missed during test execution',
  'due to impact of solved points',
]);
export const natureKey = (t: Ticket): string =>
  String(t.nature ?? t.rawRow?.['Nature'] ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
export const isDefectNature = (t: Ticket): boolean => DEFECT_NATURES.has(natureKey(t));

export function computeDashboardKpis(
  tickets: Ticket[],
  dailyReportTickets?: Ticket[],
  ticketsDetailsAll?: Ticket[]
): DashboardKpis {
  const yesterday = getYesterdayMidnight();

  const totalTickets = tickets.length;
  const liveActive = tickets.filter(isTicketLiveOrActive).length;
  const tdSource =
    ticketsDetailsAll && ticketsDetailsAll.length > 0
      ? ticketsDetailsAll
      : tickets;
  const liveStoppage = tdSource.filter(isTicketLiveStoppage).length;
  const tempSolution = tdSource.filter(t => isTicketLiveStoppage(t) && hasTemporarySolution(t)).length;
  const yesterdaySource = dailyReportTickets && dailyReportTickets.length > 0 ? dailyReportTickets : tickets;
  const yesterdayMatches = yesterdaySource.filter(t => isSameDay(t.raisedDate, yesterday));
  const yesterdayTickets = yesterdayMatches.length;
  const yesterdayClosed = yesterdayMatches.filter(t => {
    const s = (t.status || '').toLowerCase().trim();
    return s === 'closed' || s === 'close';
  }).length;
  const yesterdayOpen = yesterdayTickets - yesterdayClosed;
  const yesterdayDefect = yesterdayMatches.filter(isDefectNature).length;
  const yesterdayDataUpdate = yesterdayMatches.filter(t => natureKey(t) === 'data update').length;

  return {
    totalTickets,
    liveActive,
    liveStoppage,
    tempSolution,
    yesterdayTickets,
    yesterdayOpen,
    yesterdayClosed,
    yesterdayDefect,
    yesterdayDataUpdate,
  };
}

/**
 * Dev Pending, QA Pending and QA Solved are split by module, with the person who has them.
 * A module that is in no list stays in the plain "Dev Pending" / "QA Pending" / "QA Solved", so no ticket is lost.
 */
const ESTIMATION_MODULES = ['business development', 'project cost estimation', 'procurement & inventory', 'document management system'];
const MANAGEMENT_MODULES = ['accounts management', 'human resource', 'project management'];
const MODULE_TEAMS: Record<string, Array<{ name: string; modules: string[] }>> = {
  'dev pending': [
    { name: 'Dev Pending - Dhandapani', modules: ESTIMATION_MODULES },
    { name: 'Dev Pending - PK', modules: MANAGEMENT_MODULES },
    { name: 'Dev Pending - General', modules: ['general'] },
  ],
  'qa pending': [
    { name: 'QA Pending - Sabari', modules: ESTIMATION_MODULES },
    { name: 'QA Pending - Sekar', modules: [...MANAGEMENT_MODULES, 'general'] },
  ],
  'qa solved': [
    { name: 'QA Solved - Sabari', modules: ESTIMATION_MODULES },
    { name: 'QA Solved - Sekar', modules: [...MANAGEMENT_MODULES, 'general'] },
  ],
};

/** Department name as in Department-wise Tickets */
export const departmentOf = (t: Partial<Pick<Ticket, 'assignedDepartment' | 'department' | 'module'>>): string => {
  const dept = (t.assignedDepartment || t.department || '').trim() || 'Unassigned';
  const module = (t.module || '').toLowerCase().replace(/\s+/g, ' ').trim();
  return MODULE_TEAMS[dept.toLowerCase()]?.find(team => team.modules.includes(module))?.name ?? dept;
};
/** Support Solved / QA Solved (also "QA Solved - Sabari"): work is done, so they have no pending days */
export const isSolvedDepartment = (dept: string): boolean => /\bsolved( - .+)?$/i.test(dept.trim());

/** Office hours in a day: 9 AM - 6 PM without lunch. Sundays and the 2nd Saturday are not counted in the sheet. */
const OFFICE_DAY = 8 * 60;

/** Which department had the ticket for how many office minutes, until the sheet was made. Null in sheets without it. */
export function pendingSteps(t: Ticket): Array<{ dept: string; minutes: number }> | null {
  const steps = (t.pendingPath || '').split(' > ').map(step => step.trim().match(/^(.+) (\d+)h (\d{2})m$/));
  return steps.every(Boolean) ? steps.map(m => ({ dept: m![1], minutes: Number(m![2]) * 60 + Number(m![3]) })) : null;
}

/** Total office minutes per department (all stays added up), longest first, and the sum of all. Null without the path. */
export function departmentAging(t: Ticket): { total: number; rows: Array<{ dept: string; minutes: number; stays: number; now: boolean }> } | null {
  const steps = pendingSteps(t);
  if (!steps) return null;
  const now = steps[steps.length - 1].dept;
  const rows = [...new Set(steps.map(s => s.dept))].map(dept => {
    const own = steps.filter(s => s.dept === dept);
    return { dept, minutes: own.reduce((n, s) => n + s.minutes, 0), stays: own.length, now: dept === now };
  });
  return { total: rows.reduce((n, r) => n + r.minutes, 0), rows: rows.sort((a, b) => b.minutes - a.minutes) };
}

/** Tickets with the times of their department path by the calendar as it is now. A new list, so everything worked out from it follows the calendar. */
export function ticketsByCalendar(tickets: Ticket[], calendar: OfficeCalendar, made: Date): Ticket[] {
  const shift = calendarShift(calendar, made);
  return tickets.map(t => (shift && t.pendingPath ? { ...t, pendingPath: shiftPath(t.pendingPath, shift, made) } : t));
}

/** Overall aging in office days: raised until the sheet was made. Without the path (closed tickets, older sheets): office days since the raised date. */
export function overallDays(t: Ticket): number | null {
  const aging = departmentAging(t);
  if (aging) return Math.floor(aging.total / OFFICE_DAY);
  return t.raisedDate && !isNaN(t.raisedDate.getTime()) ? officeDaysSince(t.raisedDate) : null;
}

/** Office minutes as "12 Days 3h", below one office day "3h 20m" */
export const officeTime = (minutes: number): string => {
  const days = Math.floor(minutes / OFFICE_DAY);
  const rest = minutes % OFFICE_DAY;
  return days ? `${days} ${days === 1 ? 'Day' : 'Days'} ${Math.floor(rest / 60)}h` : `${Math.floor(rest / 60)}h ${String(rest % 60).padStart(2, '0')}m`;
};

/**
 * Action Pending - Aging: office days with the department that has the ticket now, earlier stays included
 * (Support 10 > Dev 4 > Support 2 = 12 for Support). Sheets without the path: office days from the raised date.
 */
export function pendingDays(t: Ticket): number {
  const steps = pendingSteps(t);
  if (!steps) return overallDays(t) ?? 0;
  const now = steps[steps.length - 1].dept;
  return Math.floor(steps.filter(s => s.dept === now).reduce((n, s) => n + s.minutes, 0) / OFFICE_DAY);
}

export function computeAgingBuckets(
  tickets: Ticket[],
  options?: { department?: string; ageFrom?: (t: Ticket) => Date | null; ageDays?: (t: Ticket) => number }
): AgingBucket[] {
  const pendingTickets = tickets.filter(t => {
    if (!isTicketPendingSupport(t)) return false;
    if (options?.department) {
      return departmentOf(t).toLowerCase() === options.department.toLowerCase();
    }
    return true;
  });
  const totalPending = pendingTickets.length;

  const candidateBrackets: Array<{
    label: string;
    min: number;
    max: number | null;
  }> = [
    { label: '0–5 Days', min: 0, max: 5 },
    { label: '6–10 Days', min: 6, max: 10 },
    { label: '11–20 Days', min: 11, max: 20 },
    { label: '21–30 Days', min: 21, max: 30 },
    { label: '31–50 Days', min: 31, max: 50 },
    { label: '51–90 Days', min: 51, max: 90 },
    { label: '90+ Days', min: 91, max: null },
  ];

  const tierColors = ['#94A3B8', '#0284C7', '#006B81', '#0F172A'];

  const buildBucket = (
    label: string,
    min: number,
    max: number | null,
    matchedTickets: Array<Ticket & { daysPending: number }>,
    color: string
  ): AgingBucket => {
    const deptCounts: Record<string, number> = {};
    matchedTickets.forEach(t => {
      const dept = departmentOf(t);
      deptCounts[dept] = (deptCounts[dept] || 0) + 1;
    });

    let primaryDept = '—';
    let highestCount = 0;
    Object.entries(deptCounts).forEach(([dept, count]) => {
      if (count > highestCount) {
        highestCount = count;
        primaryDept = count > 1 ? `${dept} (${count})` : dept;
      }
    });

    const sharePercent = totalPending > 0 ? (matchedTickets.length / totalPending) * 100 : 0;

    return {
      label,
      minDays: min,
      maxDays: max,
      count: matchedTickets.length,
      sharePercent: Number(sharePercent.toFixed(1)),
      primaryDepartment: primaryDept,
      color,
      tickets: [...matchedTickets].sort((a, b) => b.daysPending - a.daysPending),
    };
  };

  // Collect non-empty brackets starting from the earliest pending days
  const nonEmptyGroups: Array<{
    label: string;
    min: number;
    max: number | null;
    tickets: Array<Ticket & { daysPending: number }>;
  }> = [];

  candidateBrackets.forEach(def => {
    const matched: Array<Ticket & { daysPending: number }> = [];
    pendingTickets.forEach(t => {
      const fromDate = options?.ageFrom ? options.ageFrom(t) : t.raisedDate;
      const days = options?.ageDays ? options.ageDays(t) : fromDate ? officeDaysSince(fromDate) : 0;
      const inRange = def.max === null ? days >= def.min : days >= def.min && days <= def.max;
      if (inRange) {
        matched.push({ ...t, daysPending: days });
      }
    });
    if (matched.length > 0) {
      nonEmptyGroups.push({
        label: def.label,
        min: def.min,
        max: def.max,
        tickets: matched,
      });
    }
  });

  if (nonEmptyGroups.length === 0) {
    return [];
  }

  // Cap to 4 tabs by merging tail buckets into a "+" bucket if needed
  const finalGroups =
    nonEmptyGroups.length <= 4
      ? nonEmptyGroups
      : [
          ...nonEmptyGroups.slice(0, 3),
          {
            label: `${nonEmptyGroups[3].min}+ Days`,
            min: nonEmptyGroups[3].min,
            max: null,
            tickets: nonEmptyGroups.slice(3).flatMap(g => g.tickets),
          },
        ];

  return finalGroups.map((g, idx) =>
    buildBucket(g.label, g.min, g.max, g.tickets, tierColors[idx % tierColors.length])
  );
}

export interface DepartmentMetric {
  department: string;
  count: number;
  percentage: number;
}

export function computeDepartmentMetrics(tickets: Ticket[]): DepartmentMetric[] {
  const counts: Record<string, number> = {};
  tickets.forEach(t => {
    const dept = departmentOf(t);
    counts[dept] = (counts[dept] || 0) + 1;
  });

  const total = tickets.length;
  return Object.entries(counts)
    .map(([department, count]) => ({
      department,
      count,
      percentage: total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.count - a.count);
}

export interface DailyReportSummary {
  selectedDate: Date;
  totalRaised: number;
  highPriority: number;
  pending: number;
  resolved: number;
  reopened: number;
  tickets: Ticket[];
}

export function computeDailyReport(tickets: Ticket[], date: Date): DailyReportSummary {
  const matchingTickets = tickets.filter(t => isSameDay(t.raisedDate, date));

  let highPriority = 0;
  let pending = 0;
  let resolved = 0;
  let reopened = 0;

  matchingTickets.forEach(t => {
    const p = (t.priority || '').toLowerCase();
    if (p.includes('high') || p.includes('critical') || p.includes('p1') || p.includes('urgent')) {
      highPriority++;
    }

    const s = (t.status || '').toLowerCase();
    if (s === 'resolved' || s === 'closed' || s === 'completed') {
      resolved++;
    } else {
      pending++;
    }

    const r = (t.reopened || '').toString().toLowerCase();
    if (r === 'yes' || r === 'true' || r === '1' || parseInt(r, 10) > 0) {
      reopened++;
    }
  });

  return {
    selectedDate: date,
    totalRaised: matchingTickets.length,
    highPriority,
    pending,
    resolved,
    reopened,
    tickets: matchingTickets,
  };
}

export interface MonthModuleMatrix {
  modules: string[];
  rows: Array<{
    monthKey: string;
    monthLabel: string;
    counts: Record<string, number>;
    total: number;
    highestCount: number;
    highestModules: string[];
  }>;
  moduleTotals: Record<string, number>;
  grandTotal: number;
}

const MONTH_SHORT_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function computeMonthModuleMatrix(tickets: Ticket[]): MonthModuleMatrix {
  const rowMap = new Map<string, { monthKey: string; monthLabel: string; counts: Record<string, number>; total: number }>();
  const moduleTotals: Record<string, number> = {};
  let grandTotal = 0;

  tickets.filter(isTicketPendingSupport).forEach(t => {
    const mod = (t.module || '').trim() || 'General';
    let monthKey = '9999-99';
    let monthLabel = 'Unknown';

    if (t.raisedDate && !isNaN(t.raisedDate.getTime())) {
      const y = t.raisedDate.getFullYear();
      const m = t.raisedDate.getMonth();
      if (y <= 2025) {
        // Combine all 2025 (and earlier) tickets into the first 2025 row
        monthKey = '2025-00';
        monthLabel = '2025';
      } else {
        monthKey = `${y}-${String(m + 1).padStart(2, '0')}`;
        monthLabel = `${MONTH_SHORT_NAMES[m]} ${y}`;
      }
    }

    let row = rowMap.get(monthKey);
    if (!row) {
      row = { monthKey, monthLabel, counts: {}, total: 0 };
      rowMap.set(monthKey, row);
    }

    row.counts[mod] = (row.counts[mod] || 0) + 1;
    row.total += 1;
    moduleTotals[mod] = (moduleTotals[mod] || 0) + 1;
    grandTotal += 1;
  });

  const modules = Object.keys(moduleTotals).sort((a, b) => moduleTotals[b] - moduleTotals[a]);
  const rows = Array.from(rowMap.values())
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .map(row => {
      const highestCount = Math.max(0, ...modules.map(m => row.counts[m] || 0));
      const highestModules = highestCount > 0 ? modules.filter(m => (row.counts[m] || 0) === highestCount) : [];
      return {
        ...row,
        highestCount,
        highestModules,
      };
    });

  return {
    modules,
    rows,
    moduleTotals,
    grandTotal,
  };
}

/** Every ticket of the aging boxes together: opened by a click on the total in the circle. */
export function allAgesBucket(buckets: AgingBucket[]): AgingBucket {
  const tickets = buckets.flatMap(b => b.tickets).sort((a, b) => b.daysPending - a.daysPending);
  const byDept = new Map<string, number>();
  tickets.forEach(t => byDept.set(departmentOf(t), (byDept.get(departmentOf(t)) || 0) + 1));
  const [dept, count] = [...byDept].sort((a, b) => b[1] - a[1])[0] ?? ['—', 0];
  return {
    label: 'All Tickets',
    minDays: 0,
    maxDays: null,
    count: tickets.length,
    sharePercent: 100,
    primaryDepartment: count > 1 ? `${dept} (${count})` : dept,
    color: '#006B81',
    tickets,
  };
}

/** Ticket List page content (clients on the left, tickets on the right) for a clicked count */
export function ticketListBucket(label: string, titleOverride: string, list: Ticket[], extra: Partial<AgingBucket> = {}): AgingBucket {
  const withDays = list.map(t => ({
    ...t,
    daysPending: overallDays(t) ?? 0,
  }));
  const deptCounts: Record<string, number> = {};
  withDays.forEach(t => {
    const d = departmentOf(t);
    deptCounts[d] = (deptCounts[d] || 0) + 1;
  });
  const primary = Object.entries(deptCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';
  return {
    label,
    minDays: 0,
    maxDays: 7,
    count: withDays.length,
    sharePercent: 100,
    primaryDepartment: primary,
    color: '#006B81',
    tickets: withDays,
    titleOverride,
    ...extra,
  };
}
