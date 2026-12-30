/**
 * Tells when the person has left the computer: Windows was locked, or the computer slept.
 *
 * Locked: only the browser's Idle Detection can tell this (Edge and Chrome), and the person has to allow it once.
 * Without it the page cannot know the difference between a locked screen and another window in front.
 * Slept: a small worker ticks every second; a long gap between two ticks means that the computer stood still. A worker,
 * because the timers of a page in the background, or busy with a large sheet, have such gaps in normal use too.
 */
const SLEPT_MS = 8000;
const TICKER = `let last = Date.now(); setInterval(() => { const now = Date.now(); if (now - last > ${SLEPT_MS}) postMessage('slept'); last = now; }, 1000);`;

const detector = () => (window as any).IdleDetector;

/** The browser's question, once for each computer. To be called right after a click or Enter. */
export const askForLockDetection = async () => {
  try { await detector()?.requestPermission(); } catch { /* not allowed or not known in this browser */ }
};

export const watchAway = (onAway: () => void) => {
  const stop = new AbortController();
  let worker: Worker | undefined;
  try {
    const url = URL.createObjectURL(new Blob([TICKER], { type: 'text/javascript' }));
    worker = new Worker(url);
    worker.onmessage = onAway;
    URL.revokeObjectURL(url);
  } catch { /* no worker: the 3 minutes still count */ }

  const watchScreen = async () => {
    if (!detector()) return;
    const permission = await navigator.permissions.query({ name: 'idle-detection' as PermissionName });
    const start = async () => {
      if (permission.state !== 'granted' || stop.signal.aborted) return;
      const idle = new (detector())();
      idle.addEventListener('change', () => { if (idle.screenState === 'locked') onAway(); }, { signal: stop.signal });
      await idle.start({ threshold: 60_000, signal: stop.signal });
    };
    // The answer to the question can come after the portal has opened
    permission.addEventListener('change', () => { start().catch(() => {}); }, { signal: stop.signal });
    await start();
  };
  watchScreen().catch(() => {});

  return () => {
    stop.abort();
    worker?.terminate();
  };
};
