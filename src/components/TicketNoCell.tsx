import React from 'react';
import { useTickets } from '../context/TicketContext';
import type { Ticket } from '../types/ticket';
import { StoppageMark } from './StoppageMark';

/**
 * Ticket No of every ticket table: a click opens the ticket details, and an open Live Stoppage has its mark beside it.
 * Without `ticket` (not in the uploaded data) the number is plain text.
 */
export const TicketNoCell: React.FC<{ ticketNo: string; ticket?: Ticket | null }> = ({ ticketNo, ticket }) => {
  const { setSelectedTicket } = useTickets();
  if (!ticket) {
    return <span className="text-slate-700 font-bold" title="Ticket not found in uploaded data">{ticketNo || '—'}</span>;
  }
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => setSelectedTicket(ticket)}
        className="text-[#006B81] hover:underline font-bold cursor-pointer"
        title="Click to view ticket details"
      >
        {ticketNo}
      </button>
      {ticket.isLiveStoppage && <StoppageMark />}
    </div>
  );
};
