import React, { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { LOCKED_EVENT } from '../utils/cloudSync';
import { askForLockDetection, watchAway } from '../utils/awayLock';
import { hideSplash, isLoginRemembered, LOCK_AFTER_MS, playSplash, rememberLogin } from '../utils/splash';

type State = 'checking' | 'open' | 'locked' | 'offline';

/** Calls onIdle when nobody has used the mouse, keyboard or touch screen in this tab for LOCK_AFTER_MS. */
const useIdleLock = (active: boolean, onIdle: () => void) => {
  useEffect(() => {
    if (!active) return;
    let last = Date.now();
    let saved = last;
    let at = '';
    const check = () => {
      if (Date.now() - last < LOCK_AFTER_MS) return true;
      onIdle();
      return false;
    };
    const used = (e: Event) => {
      if (e instanceof PointerEvent && e.type === 'pointermove') {
        // Browsers also send a move when only the page under a resting mouse has changed
        const now = `${e.screenX},${e.screenY}`;
        const moved = at !== '' && at !== now;
        at = now;
        if (!moved) return;
      }
      if (!check()) return; // the computer slept: the time was over before this movement
      last = Date.now();
      if (last - saved > 1000) {
        saved = last;
        rememberLogin(true);
      }
    };
    const events = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchmove'];
    events.forEach(name => window.addEventListener(name, used, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', check);
    const timer = window.setInterval(check, 2000);
    return () => {
      events.forEach(name => window.removeEventListener(name, used, { capture: true }));
      document.removeEventListener('visibilitychange', check);
      window.clearInterval(timer);
    };
  }, [active, onIdle]);
};

/** Shows the portal only after the team's common password. The server checks it and gives the data only then (api/_auth.js). */
export const LoginGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<State>('checking');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [idle, setIdle] = useState(''); // why the tab locked itself; the portal then stays as it was behind the password page

  const lock = useCallback(() => {
    rememberLogin(false);
    hideSplash();
    setIdle('');
    setState('locked');
  }, []);
  const lockIdle = useCallback(() => {
    lock();
    setIdle('Locked after 3 minutes without activity.');
  }, [lock]);
  useIdleLock(state === 'open', lockIdle);
  useEffect(() => {
    if (state !== 'open') return;
    return watchAway(() => {
      lock();
      setIdle('Locked because the computer was locked or asleep.');
    });
  }, [state, lock]);
  const open = useCallback(() => {
    rememberLogin(true);
    setIdle('');
    setState('open');
  }, []);

  const check = useCallback(async () => {
    if (!isLoginRemembered()) return lock(); // a new tab always asks for the password
    setState('checking');
    try {
      const res = await fetch('/api/login', { cache: 'no-store' });
      if (!res.ok) throw new Error();
      if (!(await res.json()).loggedIn) return lock();
      open();
    } catch {
      hideSplash();
      setState('offline');
    }
  }, [lock, open]);

  useEffect(() => { void check(); }, [check]);
  useEffect(() => {
    window.addEventListener(LOCKED_EVENT, lock);
    return () => window.removeEventListener(LOCKED_EVENT, lock);
  }, [lock]);

  const logIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        setPassword('');
        void askForLockDetection();
        playSplash();
        open();
      } else {
        setError(res.status === 401 ? 'Wrong password. Try again.' : (await res.json()).error || 'Could not log in. Try again.');
      }
    } catch {
      setError('The portal did not answer. Check the network and try again.');
    }
    setBusy(false);
  };

  // Always at the same place in the tree, so that filters, open popups and a running upload survive the lock
  const portal = (state === 'open' || idle !== '') && (
    <div key="portal" {...(idle ? { inert: '' } : {})} style={idle ? { visibility: 'hidden' } : undefined}>{children}</div>
  );
  if (state === 'open' || state === 'checking') return <>{portal}{null}</>; // checking: the opening screen is shown

  return <>
    {portal}
    <main
      key="login"
      onKeyDown={e => e.stopPropagation()} // not to the shortcuts of the portal behind it
      className="fixed inset-0 z-[900] overflow-auto bg-[#F4F6F8] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-sm px-7 py-8">
        <img src="/tactive-logo.png" width={720} height={240} alt="Tactive - Practising Values" className="w-44 h-auto mx-auto" />
        <h1 className="portal-name"><em><b>Support</b> <b>Portal</b></em></h1>
        {state === 'offline' ? (
          <div className="mt-6 text-center">
            <p role="alert" className="text-sm text-slate-600">The portal did not answer. Check the network and try again.</p>
            <button type="button" onClick={() => void check()} className="mt-5 w-full h-10 rounded-lg bg-[#006B81] text-white text-sm font-semibold hover:bg-[#005567] transition-colors cursor-pointer">
              Try again
            </button>
          </div>
        ) : (
          <form onSubmit={logIn} className="mt-6">
            {idle && <p role="status" className="mb-4 text-center text-sm text-slate-600">{idle}</p>}
            <label htmlFor="portal-password" className="block text-sm font-medium text-slate-700">Password</label>
            <div className="relative mt-1.5">
              <input
                id="portal-password"
                type={visible ? 'text' : 'password'}
                value={password}
                onChange={e => { setPassword(e.target.value); setError(''); }}
                autoComplete="current-password"
                autoFocus
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'portal-password-error' : undefined}
                className={`w-full h-10 pl-3 pr-10 rounded-lg border text-base text-slate-900 outline-none focus:ring-2 focus:ring-[#006B81]/30 ${error ? 'border-rose-400' : 'border-slate-300 focus:border-[#006B81]'}`}
              />
              <button
                type="button"
                onClick={() => setVisible(v => !v)}
                aria-label={visible ? 'Hide password' : 'Show password'}
                title={visible ? 'Hide password' : 'Show password'}
                className="absolute right-1 top-1 w-8 h-8 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {error && <p id="portal-password-error" role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
            <button
              type="submit"
              disabled={!password || busy}
              className="mt-5 w-full h-10 rounded-lg bg-[#006B81] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#005567] transition-colors cursor-pointer disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {busy ? 'Checking…' : 'Open portal'}
            </button>
          </form>
        )}
      </div>
    </main>
  </>;
};
