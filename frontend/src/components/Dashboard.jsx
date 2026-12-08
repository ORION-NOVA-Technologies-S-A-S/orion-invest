import { useCallback, useEffect, useState } from "react";
import { api, cop, pct, usd } from "../api.js";
import Allocation from "./Allocation.jsx";
import ChangePassword from "./ChangePassword.jsx";
import LineChart from "./LineChart.jsx";
import Markets from "./Markets.jsx";
import ModeSwitch from "./ModeSwitch.jsx";
import DemoReset from "./DemoReset.jsx";
import NovaChat from "./NovaChat.jsx";
import Divisas from "./Divisas.jsx";
import Orders from "./Orders.jsx";
import Positions from "./Positions.jsx";
import QuotePanel from "./QuotePanel.jsx";
import Watchlist from "./Watchlist.jsx";

const LIVE_MS = 5000; // portafolio en vivo cada 5 segundos

const PERIODS = [
  { id: "1D", label: "● Hoy" },
  { id: "1W", label: "1S" },
  { id: "1M", label: "1M" },
  { id: "3M", label: "3M" },
  { id: "1A", label: "1A" },
];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

export default function Dashboard({ me, onLogout }) {
  const live = me.environment === "live";
  const userName = (me.email || "").split("@")[0];

  const [view, setView] = useState("portafolio"); // portafolio | invertir
  const [account, setAccount] = useState(null);
  const [positions, setPositions] = useState([]);
  const [orders, setOrders] = useState([]);
  const [history, setHistory] = useState([]);
  const [period, setPeriod] = useState("1D");
  const [selected, setSelected] = useState(null); // activo abierto en "Invertir"
  const [error, setError] = useState("");
  const [fx, setFx] = useState(null);
  const rate = fx?.usd_cop;

  useEffect(() => {
    const load = () => api.fx().then(setFx).catch(() => {});
    load();
    const id = setInterval(load, 3600000);
    return () => clearInterval(id);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [a, p, o] = await Promise.all([api.account(), api.positions(), api.orders()]);
      setAccount(a);
      setPositions(p);
      setOrders(o);
      setError("");
    } catch (e) {
      if (e.status === 401) return onLogout();
      setError(e.message);
    }
  }, [onLogout]);

  // En vivo: saldo, posiciones y órdenes cada 5 s mientras la pestaña está a la vista
  const [updatedAt, setUpdatedAt] = useState(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let busy = false;
    const tick = async () => {
      if (busy || document.hidden) return;
      busy = true;
      await refresh();
      setUpdatedAt(Date.now());
      busy = false;
    };
    tick();
    const id = setInterval(tick, LIVE_MS);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const onShow = () => !document.hidden && tick();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(id);
      clearInterval(clock);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [refresh]);

  // En "Hoy", cada lectura en vivo del saldo se suma a la gráfica
  useEffect(() => {
    if (period !== "1D" || account?.equity == null || !updatedAt) return;
    setHistory((h) => {
      const last = h[h.length - 1];
      const pt = { t: updatedAt, v: account.equity };
      if (last && updatedAt - last.t < 4000) return [...h.slice(0, -1), pt];
      return [...h, pt].slice(-2000);
    });
  }, [account, updatedAt, period]);
  const ago = updatedAt ? Math.max(0, Math.round((now - updatedAt) / 1000)) : null;

  // Gráfica del portafolio; "Hoy" se recarga completa cada minuto y entre medio suma los puntos en vivo
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .history(period)
        .then((h) => alive && setHistory(h.map((x) => ({ t: x.t * 1000, v: x.equity }))))
        .catch(() => alive && setHistory([]));
    load();
    const id = period === "1D" ? setInterval(load, 60000) : null;
    return () => {
      alive = false;
      if (id) clearInterval(id);
    };
  }, [period]);

  // Abrir un activo en la sección Invertir (desde mercados, lista o posiciones)
  const openAsset = (symbol) => {
    setSelected(symbol);
    setView("invertir");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const invested = positions.reduce((s, p) => s + p.market_value, 0);
  const totalPl = positions.reduce((s, p) => s + p.unrealized_pl, 0);
  const cost = invested - totalPl;

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="brand-mark">◆</span>
          <strong>Orion Invest</strong>
        </div>
        <div className="user">
          <span className="avatar">{userName.slice(0, 1).toUpperCase()}</span>
          <ChangePassword />
          <button className="link" onClick={onLogout}>
            Salir
          </button>
        </div>
      </header>

      <ModeSwitch me={me} />
      {live ? (
        <p className="mode-note real">💰 Estás en tu <strong>cuenta real</strong>: las órdenes usan dinero real.</p>
      ) : (
        <p className="mode-note demo">🧪 Estás en <strong>Demo</strong>: practicas con dinero simulado, sin riesgo.</p>
      )}

      <nav className="menu">
        <button className={view === "portafolio" ? "on" : ""} onClick={() => setView("portafolio")}>
          💼 Portafolio
        </button>
        <button
          className={view === "invertir" ? "on" : ""}
          onClick={() => {
            setView("invertir");
            setSelected(null);
          }}
        >
          📈 Invertir
        </button>
        <button className={view === "divisas" ? "on" : ""} onClick={() => setView("divisas")}>
          💱 Divisas
        </button>
        <button className={view === "nova" ? "on" : ""} onClick={() => setView("nova")}>
          🤖 NOVA
        </button>
      </nav>

      {error && <p className="error banner">{error}</p>}

      {/* ---------------- MI PORTAFOLIO ---------------- */}
      {view === "portafolio" && (
        <>
          <p className="hello">
            {greeting()}, <strong>{userName}</strong>
          </p>

          <section className="card summary">
            <div className="live-head">
              <span className="muted">Valor total del portafolio</span>
              <span className={`live-badge ${ago != null && ago < 20 ? "on" : ""}`}>
                {ago == null ? "Conectando…" : ago < 20 ? `EN VIVO · hace ${ago} s` : `Sin conexión · hace ${ago} s`}
              </span>
            </div>
            <div className="big mono">{usd(account?.equity)}</div>
            <div className="mono muted">≈ {cop(account?.equity, rate)}</div>
            <div className={`mono ${account?.day_change >= 0 ? "up" : "down"}`}>
              {usd(account?.day_change)} ({pct(account?.day_change_pct)}) hoy · {cop(account?.day_change, rate)}
            </div>
            <div className="tabs">
              {PERIODS.map((p) => (
                <button key={p.id} className={`${period === p.id ? "on" : ""} ${p.id === "1D" ? "live-tab" : ""}`} onClick={() => setPeriod(p.id)}>
                  {p.label}
                </button>
              ))}
            </div>
            <LineChart
              points={history}
              height={140}
              intraday={period === "1D"}
              markers={orders
                .filter((o) => o.filled_at && o.filled_avg_price)
                .map((o) => ({ t: o.filled_at, v: null, side: o.side }))}
              format={(v) => usd(v)}
            />
            <div className="stats">
              <div>
                <span className="muted">Invertido</span>
                <span className="mono">{usd(invested)}</span>
                <span className="mono muted small">{cop(invested, rate)}</span>
              </div>
              <div>
                <span className="muted">Ganancia total</span>
                <span className={`mono ${totalPl >= 0 ? "up" : "down"}`}>{usd(totalPl)}</span>
                <span className={`mono small ${totalPl >= 0 ? "up" : "down"}`}>
                  {cost > 0 ? pct((totalPl / cost) * 100) : "—"}
                </span>
              </div>
              <div>
                <span className="muted">Efectivo</span>
                <span className="mono">{usd(account?.cash)}</span>
                <span className="mono muted small">{cop(account?.cash, rate)}</span>
              </div>
              <div>
                <span className="muted">Poder de compra</span>
                <span className="mono">{usd(account?.buying_power)}</span>
                <span className="mono muted small">{cop(account?.buying_power, rate)}</span>
              </div>
            </div>
            <p className="muted small">
              {rate
                ? `Tasa de referencia: 1 USD = ${cop(1, rate)} · ${new Date(fx.updated).toLocaleDateString("es-CO")}`
                : "Cargando tasa USD/COP…"}
            </p>
          </section>

          <div className="grid">
            <div className="col">
              <Positions positions={positions} rate={rate} onSelect={openAsset} />
              <Orders orders={orders} rate={rate} onChange={refresh} />
            </div>
            <div className="col">
              <Allocation positions={positions} cash={account?.cash} rate={rate} />
              <section className="card">
                <h2>Límites de seguridad</h2>
                <div className="stats">
                  <div>
                    <span className="muted">Comprado hoy</span>
                    <span className="mono">
                      {usd(account?.spent_today, 0)} / {usd(account?.max_daily_usd, 0)}
                    </span>
                  </div>
                  <div>
                    <span className="muted">Máx. por orden</span>
                    <span className="mono">{usd(me.max_order_usd, 0)}</span>
                  </div>
                </div>
              </section>
              {!live && <DemoReset onDone={refresh} />}
              <button className="btn primary full-btn" onClick={() => setView("invertir")}>
                📈 Ir a invertir
              </button>
            </div>
          </div>
        </>
      )}

      {/* ---------------- INVERTIR ---------------- */}
      {view === "invertir" && (
        <div className="grid">
          <div className="col">
            {selected ? (
              <>
                <button className="link back" onClick={() => setSelected(null)}>
                  ← Volver a mercados
                </button>
                <QuotePanel symbol={selected} me={me} rate={rate} orders={orders} positions={positions} onOrderPlaced={refresh} />
              </>
            ) : (
              <Markets rate={rate} onSelect={openAsset} />
            )}
          </div>
          <div className="col">
            <section className="card mini">
              <span className="muted small">Disponible para invertir</span>
              <div className="mono big-2">{usd(account?.buying_power)}</div>
              <div className="mono muted small">≈ {cop(account?.buying_power, rate)}</div>
            </section>
            <Watchlist selected={selected} onSelect={openAsset} />
          </div>
        </div>
      )}

      {/* ---------------- NOVA ---------------- */}
      {view === "divisas" && <Divisas />}
      {view === "nova" && <NovaChat me={me} onOpenAsset={openAsset} />}

      <footer className="muted small foot">
        Orion Nova Technologies · Operado a través de Alpaca Securities. Invertir implica riesgo de pérdida.
      </footer>
    </div>
  );
}
