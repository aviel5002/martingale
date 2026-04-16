import { useCallback, useEffect, useState } from 'react';
import { fetchJson } from './api.js';

function LoginForm({ onLoggedIn }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await fetchJson('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      onLoggedIn();
    } catch (err) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-950">
      <div className="w-full max-w-sm rounded-xl border border-slate-800 bg-slate-900/80 p-6 shadow-xl">
        <h1 className="text-lg font-semibold text-white text-center mb-1">Martingale Automator</h1>
        <p className="text-xs text-slate-500 text-center mb-6">Sign in to continue</p>
        {error && (
          <div className="mb-4 rounded-lg bg-rose-950/50 border border-rose-800 text-rose-200 px-3 py-2 text-sm">
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Username</label>
            <input
              type="text"
              autoComplete="username"
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Password</label>
            <input
              type="password"
              autoComplete="current-password"
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 py-2 text-sm font-medium text-white"
          >
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}

export function AuthGate({ children }) {
  const [state, setState] = useState({ loading: true, ok: false, authDisabled: false });

  const refresh = useCallback(async () => {
    try {
      const me = await fetchJson('/api/auth/me');
      setState({
        loading: false,
        ok: Boolean(me.authenticated),
        authDisabled: Boolean(me.authDisabled),
      });
    } catch {
      setState({ loading: false, ok: false, authDisabled: false });
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (state.loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-400 text-sm">
        Loading…
      </div>
    );
  }

  if (!state.ok) {
    return <LoginForm onLoggedIn={() => refresh()} />;
  }

  return (
    <>
      {state.authDisabled && (
        <div className="bg-amber-950/40 border-b border-amber-900/60 text-amber-200/90 text-center text-xs py-1.5 px-2">
          Dashboard login is off (set DASHBOARD_USERNAME and DASHBOARD_PASSWORD on the server to
          require sign-in).
        </div>
      )}
      {children}
    </>
  );
}
