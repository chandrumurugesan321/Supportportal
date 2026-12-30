import React, { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { LOCKED_EVENT } from '../utils/cloudSync';
import { hideSplash, isLoginRemembered, playSplash, rememberLogin } from '../utils/splash';

type State = 'checking' | 'open' | 'locked' | 'offline';

/** Shows the portal only after the team's common password. The server checks it and gives the data only then (api/_auth.js). */
export const LoginGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<State>('checking');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const lock = useCallback(() => {
    rememberLogin(false);
    hideSplash();
    setState('locked');
  }, []);
  const open = useCallback(() => {
    rememberLogin(true);
    setState('open');
  }, []);

  const check = useCallback(async () => {
    setState('checking');
    try {
      const res = await fetch('/api/login', { cache: 'no-store' });
      if (!res.ok) throw new Error();
      if (!(await res.json()).loggedIn) return lock();
      if (!isLoginRemembered()) playSplash(); // not shown yet by index.html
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

  if (state === 'open') return <>{children}</>;
  if (state === 'checking') return null; // the opening screen, or an empty page before the password page

  return (
    <main className="min-h-screen bg-[#F4F6F8] flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-sm px-7 py-8">
        <img src="/tactive-logo.png" width={720} height={240} alt="Tactive - Practising Values" className="w-44 h-auto mx-auto" />
        <h1 className="mt-5 text-center text-xl font-bold text-slate-900">Support Portal</h1>
        {state === 'offline' ? (
          <div className="mt-6 text-center">
            <p role="alert" className="text-sm text-slate-600">The portal did not answer. Check the network and try again.</p>
            <button type="button" onClick={() => void check()} className="mt-5 w-full h-10 rounded-lg bg-[#006B81] text-white text-sm font-semibold hover:bg-[#005567] transition-colors cursor-pointer">
              Try again
            </button>
          </div>
        ) : (
          <form onSubmit={logIn} className="mt-6">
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
  );
};
