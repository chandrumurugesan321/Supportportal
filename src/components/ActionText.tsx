import React from 'react';
import { UserRoundX } from 'lucide-react';
import { useTickets } from '../context/TicketContext';

/**
 * Action column of the ticket tables: who has the ticket now, as in the ticketing system (Client, Support, Development, Mobile App ...).
 * "Not Assigned" (no update yet) has a user icon and dark amber text (chosen by the user from five designs); no box, as in all table cells.
 */
export const ActionText: React.FC<{ ticketNo: string }> = ({ ticketNo }) => {
  const action = useTickets().actionOf(ticketNo);
  if (action === 'Not Assigned') {
    return (
      <span className="inline-flex items-center gap-1.5 text-amber-700" title="Nobody has updated this ticket yet">
        <UserRoundX className="w-3.5 h-3.5 shrink-0" />
        {action}
      </span>
    );
  }
  return <>{action || '—'}</>;
};
