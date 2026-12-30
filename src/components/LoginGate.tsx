import React, { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import loginPicture from '../assets/login-dashboard.svg';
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
    if (!password) return setError('Enter the password.');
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
      className="fixed inset-0 z-[900] overflow-auto bg-[#F4F6F8]"
    >
      <div className="min-h-full grid items-center justify-items-center gap-[clamp(24px,5vw,90px)] px-[clamp(24px,6vw,100px)] py-10 min-[860px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      {/* Only a drawing, no ticket data: this page is seen without the password */}
      <img src={loginPicture} width={680} height={500} alt="" className="hidden min-[860px]:block w-full max-w-[700px] h-auto" />
      <div className="w-full max-w-[360px]">
        <img src="/tactive-logo.png" width={720} height={240} alt="Tactive - Practising Values" className="w-[190px] h-auto mx-auto mix-blend-multiply" />
        <h1 className="portal-name"><em><b>Support</b> <b>Portal</b></em></h1>
        {state === 'offline' ? (
          <div className="mt-6 text-center">
            <p role="alert" className="text-sm text-slate-600">The portal did not answer. Check the network and try again.</p>
            <button type="button" onClick={() => void check()} className="mt-5 w-full h-[46px] rounded-[10px] bg-[#006B81] text-white text-[15px] font-semibold hover:bg-[#005567] transition-colors cursor-pointer">
              Try again
            </button>
          </div>
        ) : (
          <form onSubmit={logIn} className="mt-[30px]" noValidate>
            {idle && <p role="status" className="mb-4 text-center text-sm text-slate-600">{idle}</p>}
            <label htmlFor="portal-password" className="block text-[13px] font-semibold text-slate-700">Password</label>
            <div className="relative mt-[7px]">
              <Lock aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 w-[17px] h-[17px] text-slate-500 pointer-events-none" />
              <input
                id="portal-password"
                type={visible ? 'text' : 'password'}
                value={password}
                onChange={e => { setPassword(e.target.value); setError(''); }}
                placeholder="Enter the team password"
                autoComplete="current-password"
                autoFocus
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'portal-password-error' : undefined}
                className={`w-full h-[46px] pl-[42px] pr-11 rounded-[10px] border bg-white text-[15px] text-slate-900 placeholder:text-slate-500 outline-none transition-shadow focus:ring-4 focus:ring-[#006B81]/15 ${error ? 'border-rose-400' : 'border-slate-300 focus:border-[#006B81]'}`}
              />
              <button
                type="button"
                onClick={() => setVisible(v => !v)}
                aria-label={visible ? 'Hide password' : 'Show password'}
                title={visible ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-[34px] h-[34px] rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                {visible ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
              </button>
            </div>
            {error && <p id="portal-password-error" role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="mt-[18px] w-full h-[46px] rounded-[10px] bg-[#006B81] text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#005567] transition-colors cursor-pointer disabled:opacity-80 disabled:cursor-wait"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {busy ? 'Checking…' : 'Open portal'}
            </button>
          </form>
        )}
        <p className="mt-[22px] text-center text-[12.5px] text-slate-500">For the Tactive team only</p>
      </div>
      </div>
    </main>
  </>;
};
