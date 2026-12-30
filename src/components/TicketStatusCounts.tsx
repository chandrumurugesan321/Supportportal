import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

const SHOWN = 6;

/**
 * Line between the toolbar and a ticket table: the shown tickets by Ticket Status, plain text, count in ascending order.
 * The six biggest statuses; "Show more" at the right end lists all of them (the user's choice: no bar, no colours; the button is filled, to be seen at once).
 */
export const TicketStatusCounts: React.FC<{ statuses: (string | undefined)[] }> = ({ statuses }) => {
  const [all, setAll] = useState(false);
  if (statuses.length === 0) return null;
  const counts = new Map<string, number>();
  statuses.forEach(s => {
    const name = (s || '').trim() || 'No Status';
    counts.set(name, (counts.get(name) || 0) + 1);
  });
  const list = [...counts].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  const more = list.length > SHOWN;
  return (
    <div className="px-4 py-2 bg-white border-b border-slate-200 flex items-start justify-between gap-6 text-xs font-medium text-slate-500">
      <div className="flex items-center gap-x-6 gap-y-1.5 flex-wrap">
        {(all ? list : list.slice(-SHOWN)).map(([name, count]) => (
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
