import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Filter, Search } from 'lucide-react';

type Cell = string | number | null | undefined;
/** Column title -> the text of that column in a row, as the table shows it */
export type FilterColumns<T> = Record<string, (row: T) => Cell>;

const BLANK = '(Blank)';
const MAX_SHOWN = 200;
const DAY = /^(\d{1,2})[ /-](\d{1,2}|[a-z]{3,9})[ /-](\d{4})(?:[ ,T]+\d{1,2}:\d{2}.*)?$/i;
const MONTHS = 'janfebmaraprmayjunjulaugsepoctnovdec';

/** A date with a time is filtered by its day. */
const valueOf = (cell: Cell): string => {
  const text = String(cell ?? '').trim();
  if (!text || text === '—') return BLANK;
  return DAY.test(text) ? text.replace(/[ ,T]+\d{1,2}:\d{2}.*$/, '') : text;
};

const dayNumber = (text: string): number | null => {
  const m = text.match(DAY);
  if (!m) return null;
  const month = /^\d/.test(m[2]) ? Number(m[2]) : MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) / 3 + 1;
  return Number(m[3]) * 10000 + month * 100 + Number(m[1]);
};

/** Newest date first, other text A to Z and numbers by size, blank last. */
const byValue = (a: string, b: string): number => {
  if (a === BLANK || b === BLANK) return a === b ? 0 : a === BLANK ? 1 : -1;
  const [x, y] = [dayNumber(a), dayNumber(b)];
  return x !== null && y !== null ? y - x : a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
};

/**
 * Column filters of a ticket table, like in Excel: `const columnFilter = useColumnFilter('reopen')` once, then
 * `const table = columnFilter(list, { Client: r => r.client, ... })` where the table is drawn.
 * table.rows = the rows left (use them for the count, the paging and the table), table.head('Client') = the title with its
 * filter button, table.clear() = for the close symbol of the table. Another name = another table: it starts without filters.
 */
export const useColumnFilter = (name: string) => {
  const [state, setState] = useState<{ name: string; picked: Record<string, string[]> }>({ name, picked: {} });
  const picked = state.name === name ? state.picked : {};
  const pick = (column: string, values: string[]) => {
    const { [column]: _old, ...others } = picked;
    setState({ name, picked: values.length > 0 ? { ...others, [column]: values } : others });
  };

  return <T,>(all: T[], columns: FilterColumns<T>) => {
    const left = (except?: string): T[] => {
      const active = Object.keys(picked).filter(c => c !== except && columns[c]).map(c => ({ get: columns[c], values: new Set(picked[c]) }));
      return active.length === 0 ? all : all.filter(row => active.every(a => a.values.has(valueOf(a.get(row)))));
    };
    // The list of a column: values in the rows the other column filters leave, and the picked ones
    const options = (column: string): [string, number][] => {
      const counts = new Map<string, number>((picked[column] || []).map(v => [v, 0]));
      left(column).forEach(row => {
        const v = valueOf(columns[column](row));
        counts.set(v, (counts.get(v) || 0) + 1);
      });
      return [...counts].sort((a, b) => byValue(a[0], b[0]));
    };
    return {
      rows: left(),
      clear: () => setState({ name, picked: {} }),
      head: (column: string): React.ReactNode =>
        columns[column] ? (
          <ColumnHead title={column} picked={picked[column] || []} options={() => options(column)} onPick={v => pick(column, v)} />
        ) : (
          column
        ),
    };
  };
};

const WIDTH = 260;
const HEIGHT = 340;

const ColumnHead: React.FC<{ title: string; picked: string[]; options: () => [string, number][]; onPick: (values: string[]) => void }> = ({
  title,
  picked,
  options,
  onPick,
}) => {
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const active = picked.length > 0;

  const toggle = () => {
    if (at || !button.current) return setAt(null);
    const r = button.current.getBoundingClientRect();
    setAt({
      left: Math.max(8, Math.min(r.right - 24, window.innerWidth - WIDTH - 8)),
      top: Math.max(8, Math.min(r.bottom + 6, window.innerHeight - HEIGHT - 8)),
    });
  };

  return (
    <span className="flex items-center justify-between gap-2">
      {title}
      <button
        ref={button}
        type="button"
        aria-label={`Filter ${title}`}
        aria-haspopup="dialog"
        aria-expanded={Boolean(at)}
        title={active ? `${title}: ${picked.length} selected` : `Filter ${title}`}
        onClick={toggle}
        className={`inline-flex items-center justify-center w-5 h-5 -mr-1.5 shrink-0 rounded transition-colors cursor-pointer ${
          active ? 'bg-[#006B81] text-white' : 'text-slate-400 hover:bg-slate-700 hover:text-white'
        }`}
      >
        <Filter className="w-3 h-3" fill={active ? 'currentColor' : 'none'} />
      </button>
      {at && createPortal(
        <FilterList title={title} at={at} button={button} picked={picked} options={options()} onPick={onPick} onClose={() => setAt(null)} />,
        document.body
      )}
    </span>
  );
};

/** The opened list stays where it was opened while the table below changes. */
const FilterList: React.FC<{
  title: string;
  at: { left: number; top: number };
  button: React.RefObject<HTMLButtonElement | null>;
  picked: string[];
  options: [string, number][];
  onPick: (values: string[]) => void;
  onClose: () => void;
}> = ({ title, at, button, picked, options, onPick, onClose }) => {
  const box = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState('');
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const outside = (e: Event) => {
      const target = e.target as Node;
      if (!box.current?.contains(target) && !button.current?.contains(target)) close.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close.current();
      button.current?.focus();
    };
    const onResize = () => close.current();
    document.addEventListener('mousedown', outside);
    document.addEventListener('wheel', outside, { passive: true });
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('wheel', outside);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [button]);

  const q = search.trim().toLowerCase();
  const found = q ? options.filter(([v]) => v.toLowerCase().includes(q)) : options;
  const chosen = new Set(picked);
  const allFound = found.length > 0 && found.every(([v]) => chosen.has(v));
  const pickFound = () => {
    const names = new Set(found.map(([v]) => v));
    onPick(allFound ? picked.filter(v => !names.has(v)) : [...new Set([...picked, ...names])]);
  };

  return (
    <div
      ref={box}
      role="dialog"
      aria-label={`Filter ${title}`}
      style={{ left: at.left, top: at.top, width: WIDTH, maxHeight: HEIGHT }}
      className="fixed z-[100] flex flex-col rounded-xl border border-slate-200 bg-white shadow-xl text-xs text-slate-700 font-medium"
    >
      <div className="p-2.5 border-b border-slate-100">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            autoFocus
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={`Search ${title}...`}
            className="w-full h-8 pl-8 pr-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-800 outline-none focus:border-[#006B81]"
          />
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-1.5">
        {found.length > 1 && (
          <label className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[#E6F3F6]/60 cursor-pointer font-semibold text-slate-900">
            <input type="checkbox" checked={allFound} onChange={pickFound} className="accent-[#006B81] cursor-pointer" />
            {q ? 'Select all found' : 'Select all'}
          </label>
        )}
        {found.slice(0, MAX_SHOWN).map(([v, count]) => (
          <label key={v} title={v} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[#E6F3F6]/60 cursor-pointer">
            <input
              type="checkbox"
              checked={chosen.has(v)}
              onChange={() => onPick(chosen.has(v) ? picked.filter(p => p !== v) : [...picked, v])}
              className="accent-[#006B81] cursor-pointer shrink-0"
            />
            <span className="truncate flex-1">{v}</span>
            <span className="text-slate-500 tabular-nums">{count}</span>
          </label>
        ))}
        {found.length > MAX_SHOWN && <p className="px-2 py-1.5 text-slate-500">{found.length - MAX_SHOWN} more: type to search</p>}
        {found.length === 0 && <p className="px-2 py-4 text-center text-slate-400">Nothing found</p>}
      </div>
      <div className="px-3 py-2 border-t border-slate-100 flex items-center justify-between">
        <button
          type="button"
          disabled={picked.length === 0}
          onClick={() => onPick([])}
          className="font-semibold text-[#006B81] hover:underline cursor-pointer disabled:text-slate-300 disabled:no-underline disabled:cursor-default"
        >
          Clear filter
        </button>
        <button type="button" onClick={onClose} className="h-7 px-3 rounded-lg bg-[#006B81] text-white font-semibold hover:bg-[#005567] cursor-pointer">
          Done
        </button>
      </div>
    </div>
  );
};
