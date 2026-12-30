import React, { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

const SHOWN = 6;

/**
 * Line between the toolbar and a ticket table: the shown tickets by Ticket Status, plain text, count in ascending order.
 * Always one line: the six biggest statuses, on a small screen the smallest of them is left out until the rest fits (user); "Show more" at the right end lists all of them (the user's choice: no bar, no colours; the button is filled, to be seen at once).
 */
export const TicketStatusCounts: React.FC<{ statuses: (string | undefined)[] }> = ({ statuses }) => {
  const [all, setAll] = useState(false);
  const [cut, setCut] = useState(false);
  const line = useRef<HTMLDivElement>(null);
  // Statuses without room go to a second line, which is hidden: then "Show more" is needed too
  useLayoutEffect(() => {
    const el = line.current;
    if (!el || all) return;
    const check = () => {
      const [first, ...rest] = Array.from(el.children) as HTMLElement[];
      setCut(rest.some(e => e.offsetTop > first.offsetTop));
    };
    check();
    const watch = new ResizeObserver(check);
    watch.observe(el);
    return () => watch.disconnect();
  }, [all, statuses]);
  if (statuses.length === 0) return null;
  const counts = new Map<string, number>();
  statuses.forEach(s => {
    const name = (s || '').trim() || 'No Status';
    counts.set(name, (counts.get(name) || 0) + 1);
  });
  const list = [...counts].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  const more = all || cut || list.length > SHOWN;
  return (
    <div className="px-4 py-2 bg-white border-b border-slate-200 flex items-start justify-between gap-6 text-xs font-medium text-slate-500">
      {/* One line: the biggest comes first and the row runs from right to left, so the smallest is the one without room */}
      <div
        ref={line}
        className={`flex-1 min-w-0 flex flex-wrap gap-x-6 ${all ? 'items-center gap-y-1.5' : 'flex-row-reverse justify-end h-4 overflow-hidden'}`}
      >
        {(all ? list : list.slice(-SHOWN).reverse()).map(([name, count]) => (
          <span key={name} className="whitespace-nowrap">
            {name} <span className="ml-0.5 font-bold text-slate-900 tabular-nums">{count}</span>
          </span>
        ))}
      </div>
      {more && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="-my-0.5 h-6 pl-2.5 pr-1.5 inline-flex items-center gap-1 rounded-md bg-[#006B81] hover:bg-[#00586A] text-white font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {all ? 'Show less' : 'Show more'}
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${all ? 'rotate-180' : ''}`} />
        </button>
      )}
    </div>
  );
};
