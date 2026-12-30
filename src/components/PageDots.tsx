import React, { useEffect, useState } from 'react';

const SHOW_MS = 700; // one fast round of the dots (.dots.fast in index.html)
const EVENT = 'portal-page-dots';

/** Called by the sidebar when another page is chosen. */
export const showPageDots = () => { window.dispatchEvent(new Event(EVENT)); };

/** The three dots over the page area (not over the sidebar and the header) while another page opens behind them. */
export const PageDots: React.FC<{ sidebarCollapsed: boolean }> = ({ sidebarCollapsed }) => {
  const [round, setRound] = useState(0); // 0 = hidden; a new number starts the dots from the beginning
  useEffect(() => {
    let timer: number | undefined;
    const show = () => {
      window.clearTimeout(timer);
      setRound(n => n + 1);
      timer = window.setTimeout(() => setRound(0), SHOW_MS);
    };
    window.addEventListener(EVENT, show);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(EVENT, show);
    };
  }, []);

  if (!round) return null;
  return (
    // Width from 100vw, not right-0: the dots would jump aside when the new page has a scrollbar and the old one had not
    <div
      key={round}
      role="status"
      aria-label="Loading"
      className={`fixed top-14 bottom-0 z-[35] flex items-center justify-center bg-[#F4F6F8] ${
        sidebarCollapsed ? 'left-16 w-[calc(100vw-4rem)]' : 'left-64 w-[calc(100vw-16rem)]'
      }`}
    >
      <span className="dots fast" aria-hidden="true"><i /><i /><i /></span>
    </div>
  );
};
