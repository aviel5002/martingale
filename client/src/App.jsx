import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchJson, logoutDashboard, logoutWhatsapp } from './api.js';
import { formatKickoffIsrael } from './utils/time.js';

function statusBadge(status) {
  const colors = {
    idle: 'bg-slate-600',
    running: 'bg-emerald-600',
    paused: 'bg-amber-600',
    completed: 'bg-sky-600',
    failed: 'bg-rose-700',
  };
  const c = colors[status] || 'bg-slate-600';
  return (
    <span className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${c}`}>{status}</span>
  );
}

function ChainCard({
  chain,
  loading,
  onPause,
  onCancel,
  formatKickoffIsrael: fmt,
}) {
  const sortedFixtures = useMemo(() => {
    const list = chain?.fixtures || [];
    return [...list].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [chain?.fixtures]);

  const currentFixtureId =
    chain?.status === 'running' ? chain?.fixtures?.[chain?.currentIndex]?.id : null;

  const canPause = chain?.status === 'running';
  const canCancel =
    chain &&
    (chain.status === 'running' ||
      chain.status === 'paused' ||
      chain.status === 'completed' ||
      chain.status === 'failed' ||
      (chain.fixtures && chain.fixtures.length > 0));

  const title =
    chain.name?.trim() ||
    `${chain.leagueName || 'Chain'} · ${chain.betTypeLabel || ''}`.slice(0, 72);

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-slate-200 font-medium text-sm truncate" title={title}>
            {title}
          </h3>
          <p className="text-xs text-slate-500 font-mono truncate mt-0.5" title={chain.id}>
            {chain.id}
          </p>
        </div>
        {statusBadge(chain.status)}
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-400">
        <div>
          Sport:{' '}
          <span className="text-slate-200">
            {chain.sport === 'basketball' ? 'Basketball' : 'Football'}
          </span>
        </div>
        <div>
          League: <span className="text-slate-200">{chain.leagueName || '—'}</span>
        </div>
        <div className="col-span-2">
          Round: <span className="text-slate-200">{chain.roundLabel || '—'}</span>
        </div>
        <div className="col-span-2">
          Bet: <span className="text-slate-200">{chain.betTypeLabel || '—'}</span>
        </div>
        <div>
          Base stake: <span className="text-slate-200">{chain.baseStake ?? '—'}</span>
        </div>
        <div>
          Current stake:{' '}
          <span className="text-emerald-400 font-medium">{chain.currentStake ?? '—'}</span>
        </div>
        <div>
          Last result: <span className="text-slate-200">{chain.lastResult ?? '—'}</span>
        </div>
      </div>

      {chain.error && (
        <p className="text-rose-400 text-xs break-all">Error: {chain.error}</p>
      )}
      {chain.lastMessageAt && (
        <p className="text-xs text-slate-500">Last WhatsApp: {chain.lastMessageAt}</p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onPause(chain.id)}
          disabled={loading || !canPause}
          className="rounded-lg bg-amber-700/90 hover:bg-amber-600 disabled:opacity-40 disabled:pointer-events-none px-3 py-1.5 text-xs font-medium"
        >
          Pause
        </button>
        <button
          type="button"
          onClick={() => onCancel(chain.id)}
          disabled={loading || !canCancel}
          className="rounded-lg border border-rose-900/80 bg-rose-950/40 text-rose-100 hover:bg-rose-900/30 disabled:opacity-40 disabled:pointer-events-none px-3 py-1.5 text-xs font-medium"
        >
          Cancel chain
        </button>
      </div>

      <ul className="divide-y divide-slate-800 border border-slate-800 rounded-lg overflow-hidden max-h-64 overflow-y-auto">
        {sortedFixtures.map((f) => {
          const current = currentFixtureId != null && f.id === currentFixtureId;
          return (
            <li
              key={f.id}
              className={`px-2 py-1.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 ${
                current ? 'bg-emerald-950/40' : 'bg-slate-950/30'
              }`}
            >
              <div className="text-slate-200 text-xs min-w-0">
                {f.home} <span className="text-slate-500">vs</span> {f.away}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] shrink-0">
                <span className="text-sky-300/90 tabular-nums">{fmt(f.date)}</span>
                <span className="text-slate-500">{f.statusShort}</span>
                {current && (
                  <span className="text-emerald-400 font-medium">current</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {chain.fixtures?.length === 0 && (
        <p className="text-slate-500 text-xs">No fixtures in this chain.</p>
      )}
    </div>
  );
}

const SPORT_STORAGE_KEY = 'martingale_active_sport';

function readStoredSport() {
  try {
    const v = sessionStorage.getItem(SPORT_STORAGE_KEY);
    return v === 'basketball' ? 'basketball' : 'football';
  } catch {
    return 'football';
  }
}

export default function App() {
  const [activeSport, setActiveSport] = useState(readStoredSport);
  const [leagues, setLeagues] = useState([]);
  const [betTypes, setBetTypes] = useState([]);
  const [wa, setWa] = useState(null);
  const [chains, setChains] = useState([]);
  const [leagueId, setLeagueId] = useState('');
  const [betTypeId, setBetTypeId] = useState('');
  const [startingStake, setStartingStake] = useState('50');
  const [chainName, setChainName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [waNotice, setWaNotice] = useState(null);
  const [waQrDataUrl, setWaQrDataUrl] = useState(null);

  const anyRunning = chains.some((c) => c.status === 'running');

  const loadSportMeta = useCallback(async (sport) => {
    const sp = encodeURIComponent(sport);
    const [l, b] = await Promise.all([
      fetchJson(`/api/meta/leagues?sport=${sp}`),
      fetchJson(`/api/meta/bet-types?sport=${sp}`),
    ]);
    setLeagues(Array.isArray(l) ? l : []);
    setBetTypes(Array.isArray(b) ? b : []);
    setLeagueId(l[0] ? String(l[0].id) : '');
    const preferredBetType = Array.isArray(b)
      ? b.find((item) => item?.label === 'תיקו' || item?.id === 'draw_result')
      : null;
    setBetTypeId(preferredBetType?.id || (b[0] ? b[0].id : ''));
  }, []);

  const loadCore = useCallback(async () => {
    const [w, c] = await Promise.all([
      fetchJson('/api/whatsapp/status'),
      fetchJson('/api/chains'),
    ]);
    setWa(w);
    setChains(Array.isArray(c) ? c : []);
  }, []);

  const loadMeta = useCallback(async () => {
    await loadCore();
    await loadSportMeta(activeSport);
  }, [loadCore, loadSportMeta, activeSport]);

  useEffect(() => {
    loadCore().catch((e) => setError(e.message));
  }, [loadCore]);

  useEffect(() => {
    try {
      sessionStorage.setItem(SPORT_STORAGE_KEY, activeSport);
    } catch {
      /* ignore */
    }
    loadSportMeta(activeSport).catch((e) => setError(e.message));
  }, [activeSport, loadSportMeta]);

  useEffect(() => {
    const t = setInterval(() => {
      Promise.all([fetchJson('/api/chains'), fetchJson('/api/whatsapp/status')])
        .then(([c, w]) => {
          setChains(Array.isArray(c) ? c : []);
          setWa(w);
        })
        .catch(() => {});
    }, anyRunning ? 3000 : 8000);
    return () => clearInterval(t);
  }, [anyRunning]);

  const pollWhatsappQr =
    wa?.state === 'qr' || (wa && !wa.ready && wa.clientState === 'initializing');
  useEffect(() => {
    if (!pollWhatsappQr) {
      setWaQrDataUrl(null);
      return;
    }
    let cancelled = false;
    async function pull() {
      try {
        const res = await fetch('/api/whatsapp/qr', { credentials: 'include' });
        const j = await res.json();
        if (!cancelled && j.dataUrl) setWaQrDataUrl(j.dataUrl);
      } catch {
        /* ignore */
      }
    }
    pull();
    const t = setInterval(pull, 1500);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [pollWhatsappQr]);

  async function handleStart(e) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await fetchJson('/api/chains/start', {
        method: 'POST',
        body: JSON.stringify({
          sport: activeSport,
          leagueId,
          betTypeId,
          startingStake: Number(startingStake),
          name: chainName.trim() || undefined,
        }),
      });
      const list = await fetchJson('/api/chains');
      setChains(Array.isArray(list) ? list : []);
      setChainName('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handlePause(id) {
    setError(null);
    setLoading(true);
    try {
      const list = await fetchJson(`/api/chains/${encodeURIComponent(id)}/stop`, {
        method: 'POST',
      });
      setChains(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleCancel(id) {
    if (!window.confirm('Remove this chain from the list? Its automation stops.')) return;
    setError(null);
    setLoading(true);
    try {
      const list = await fetchJson(`/api/chains/${encodeURIComponent(id)}/cancel`, {
        method: 'POST',
      });
      setChains(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteAllChains() {
    if (
      !window.confirm(
        'Delete every chain (football and basketball)? All automations stop and the list is cleared.'
      )
    ) {
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const list = await fetchJson('/api/chains/clear-all', { method: 'POST' });
      setChains(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const sortedChains = useMemo(() => {
    return [...chains].sort((a, b) => {
      const ta = new Date(a.updatedAt || 0).getTime();
      const tb = new Date(b.updatedAt || 0).getTime();
      return tb - ta;
    });
  }, [chains]);

  const chainCounts = useMemo(() => {
    let football = 0;
    let basketball = 0;
    for (const c of chains) {
      if (c.sport === 'basketball') basketball += 1;
      else football += 1;
    }
    return { football, basketball };
  }, [chains]);

  const visibleChains = useMemo(() => {
    return sortedChains.filter((c) => (c.sport === 'basketball' ? 'basketball' : 'football') === activeSport);
  }, [sortedChains, activeSport]);

  return (
    <div className="min-h-screen p-6 max-w-4xl mx-auto">
      <header className="mb-8 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Martingale Automator
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Football (football-data.org) and basketball (balldontlie NBA) · WhatsApp · run both sports
            at once — use the tabs below
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            try {
              await logoutDashboard();
            } catch {
              /* still leave */
            }
            window.location.reload();
          }}
          className="shrink-0 rounded-lg border border-slate-600 bg-slate-800/50 hover:bg-slate-800 text-slate-200 text-sm px-3 py-2"
        >
          Log out
        </button>
      </header>

      {error && (
        <div className="mb-4 rounded-lg bg-rose-950/50 border border-rose-800 text-rose-200 px-4 py-2 text-sm">
          {error}
        </div>
      )}

      <div
        className="mb-6 flex flex-wrap gap-2 border-b border-slate-800 pb-3"
        role="tablist"
        aria-label="Sport"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSport === 'football'}
          onClick={() => {
            setError(null);
            setActiveSport('football');
          }}
          className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            activeSport === 'football'
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
          }`}
        >
          Football
          <span className="ml-1.5 text-xs opacity-80 tabular-nums">({chainCounts.football})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSport === 'basketball'}
          onClick={() => {
            setError(null);
            setActiveSport('basketball');
          }}
          className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            activeSport === 'basketball'
              ? 'bg-sky-600 text-white'
              : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
          }`}
        >
          Basketball (NBA)
          <span className="ml-1.5 text-xs opacity-80 tabular-nums">({chainCounts.basketball})</span>
        </button>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
          <h2 className="text-sm font-medium text-slate-300 mb-1">
            Start new chain · {activeSport === 'basketball' ? 'NBA' : 'Football'}
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            New chains use the sport for this tab. Other tab keeps its own running chains.
          </p>
          <form onSubmit={handleStart} className="space-y-4">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Label (optional, for WhatsApp)</label>
              <input
                type="text"
                maxLength={80}
                placeholder="e.g. PL corners"
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                value={chainName}
                onChange={(e) => setChainName(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">League</label>
              <select
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                value={leagueId}
                onChange={(e) => setLeagueId(e.target.value)}
              >
                {leagues.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Bet type</label>
              <select
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                value={betTypeId}
                onChange={(e) => setBetTypeId(e.target.value)}
              >
                {betTypes.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Starting stake</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                value={startingStake}
                onChange={(e) => setStartingStake(e.target.value)}
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:pointer-events-none px-4 py-2 text-sm font-medium"
            >
              Start chain
            </button>
            <p className="text-xs text-slate-500">
              You can run several chains at once; each has its own stake, fixtures, and timer.
            </p>
          </form>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
          <h2 className="text-sm font-medium text-slate-300 mb-4">WhatsApp</h2>
          {pollWhatsappQr && (
            <div className="mb-4 space-y-3 rounded-lg border border-amber-700/60 bg-amber-950/35 px-3 py-3 text-sm text-amber-100">
              <p>
                <strong className="font-medium">Link WhatsApp:</strong> scan the code below with
                your phone — <em>Settings → Linked devices → Link a device</em>. When linked,{' '}
                <strong>Ready</strong> becomes <strong className="text-emerald-400">yes</strong>.
              </p>
              <div className="flex flex-col items-center gap-2 rounded-lg bg-white p-4">
                {waQrDataUrl ? (
                  <img
                    src={waQrDataUrl}
                    alt="WhatsApp Web QR code"
                    className="max-w-[min(280px,100%)] h-auto"
                  />
                ) : (
                  <p className="text-slate-600 text-sm text-center py-8 px-2">
                    Generating QR… refresh if this stays empty (check the server is running).
                  </p>
                )}
              </div>
              <p className="text-xs text-amber-200/80">
                QR refreshes periodically; keep this page open until you scan. Optional: set{' '}
                <code className="text-amber-100/90">WHATSAPP_QR_IN_TERMINAL=true</code> in{' '}
                <code>.env</code> to also print a terminal QR.
              </p>
            </div>
          )}
          {wa ? (
            <ul className="text-sm text-slate-400 space-y-2">
              <li>
                State: <span className="text-slate-200">{wa.state}</span>
              </li>
              <li>
                Ready:{' '}
                <span className={wa.ready ? 'text-emerald-400' : 'text-amber-400'}>
                  {wa.ready ? 'yes' : 'no'}
                </span>
              </li>
              <li>Target number configured: {wa.targetConfigured ? 'yes' : 'no'}</li>
              {wa.diagnostics && (
                <li className="text-slate-500 text-xs space-y-1 border-t border-slate-800 pt-2 mt-2">
                  <div>
                    API sees number on WhatsApp:{' '}
                    <span className="text-slate-300">
                      {wa.diagnostics.numberRegistered === null
                        ? '— (log in first)'
                        : wa.diagnostics.numberRegistered
                          ? 'yes'
                          : 'no'}
                    </span>
                  </div>
                  {wa.diagnostics.lastError && (
                    <div className="text-rose-400 break-all">{wa.diagnostics.lastError}</div>
                  )}
                </li>
              )}
              {wa.lastError && (
                <li className="text-rose-400 break-all">Error: {wa.lastError}</li>
              )}
            </ul>
          ) : (
            <p className="text-slate-500 text-sm">Loading…</p>
          )}
          <p className="text-xs text-slate-600 mt-4">
            QR appears above while linking. <code className="text-slate-400">WHATSAPP_HEADLESS</code>{' '}
            in <code>.env</code> controls the hidden browser. Target format:{' '}
            <code className="text-slate-400">972501234567</code> (digits, country code, no leading 0
            after 972).
          </p>
          <button
            type="button"
            disabled={loading || !wa?.ready}
            onClick={async () => {
              setError(null);
              setWaNotice(null);
              setLoading(true);
              try {
                await fetchJson('/api/whatsapp/test', { method: 'POST' });
                setWaNotice('Test message sent — check the target phone.');
              } catch (err) {
                setError(err.message);
              } finally {
                setLoading(false);
                loadMeta().catch(() => {});
              }
            }}
            className="mt-3 w-full rounded-lg border border-slate-600 bg-slate-800/50 hover:bg-slate-800 disabled:opacity-40 text-sm py-2"
          >
            Send test WhatsApp
          </button>
          <button
            type="button"
            disabled={loading || !wa}
            onClick={async () => {
              if (
                !window.confirm(
                  'Log out the current WhatsApp session? You will need to scan a new QR code to link another number.'
                )
              ) {
                return;
              }
              setError(null);
              setWaNotice(null);
              setLoading(true);
              try {
                await logoutWhatsapp();
                setWaNotice('WhatsApp logged out. A new QR code should appear shortly.');
              } catch (err) {
                setError(err.message);
              } finally {
                setLoading(false);
                loadMeta().catch(() => {});
              }
            }}
            className="mt-3 w-full rounded-lg border border-amber-700 bg-amber-950/35 text-amber-100 hover:bg-amber-900/30 disabled:opacity-40 text-sm py-2"
          >
            Log out WhatsApp
          </button>
          {waNotice && <p className="text-xs text-emerald-400 mt-2">{waNotice}</p>}
        </section>
      </div>

      <section className="mt-6 rounded-xl border border-slate-800 bg-slate-900/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-sm font-medium text-slate-300">
            Chains · {activeSport === 'basketball' ? 'Basketball' : 'Football'}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">
              {visibleChains.length} on this tab · {chains.length} all sports
            </span>
            <button
              type="button"
              onClick={handleDeleteAllChains}
              disabled={loading || chains.length === 0}
              className="rounded-lg border border-rose-900/80 bg-rose-950/50 text-rose-100 hover:bg-rose-900/40 disabled:opacity-40 disabled:pointer-events-none text-xs px-2.5 py-1.5 font-medium"
            >
              Delete all chains
            </button>
          </div>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          Times in <span className="text-slate-400">Israel time</span> (Asia/Jerusalem). Pause stops
          polling for that chain only; Cancel removes it from the list. Switch tabs to manage the
          other sport — both can run together.
        </p>
        {visibleChains.length === 0 ? (
          <p className="text-slate-500 text-sm">
            No {activeSport === 'basketball' ? 'basketball' : 'football'} chains yet. Start one above
            or switch tabs.
          </p>
        ) : (
          <div className="space-y-4">
            {visibleChains.map((c) => (
              <ChainCard
                key={c.id}
                chain={c}
                loading={loading}
                onPause={handlePause}
                onCancel={handleCancel}
                formatKickoffIsrael={formatKickoffIsrael}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
