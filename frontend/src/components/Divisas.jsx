import { useEffect, useMemo, useState } from "react";
import { api, pct } from "../api.js";
import LineChart from "./LineChart.jsx";

// Divisas del mundo: conversor, lista de todas las monedas y gráfica de cada par.
// Solo para ver y convertir: Alpaca no permite comprar ni vender divisas.

const FAVORITAS = ["USD", "EUR", "GBP", "JPY", "CNY", "CAD", "CHF", "MXN", "BRL", "ARS", "CLP", "PEN", "AUD"];
const ESPECIALES = { EUR: "🇪🇺", ANG: "🇨🇼", XCD: "🌎", XAF: "🌍", XOF: "🌍", XPF: "🌏", XDR: "🌐" };
// ETF de EE. UU. que siguen a cada moneda: estos SÍ se compran en Alpaca
const ETF_DIVISA = {
  EUR: { symbol: "FXE", name: "Invesco CurrencyShares Euro" },
  JPY: { symbol: "FXY", name: "Invesco CurrencyShares Yen japonés" },
  GBP: { symbol: "FXB", name: "Invesco CurrencyShares Libra esterlina" },
  CHF: { symbol: "FXF", name: "Invesco CurrencyShares Franco suizo" },
  CAD: { symbol: "FXC", name: "Invesco CurrencyShares Dólar canadiense" },
  AUD: { symbol: "FXA", name: "Invesco CurrencyShares Dólar australiano" },
  USD: { symbol: "UUP", name: "Invesco DB Índice del dólar (sube si el dólar se fortalece)" },
};

const PERIODOS = [
  { id: "live", label: "● Hoy", dias: 1 },
  { id: "1M", label: "1M", dias: 30 },
  { id: "6M", label: "6M", dias: 183 },
  { id: "1A", label: "1A", dias: 365 },
  { id: "5A", label: "5A", dias: 1825 },
];

let nombres = null;
try {
  nombres = new Intl.DisplayNames(["es"], { type: "currency" });
} catch {
  nombres = null;
}
const nombre = (c) => {
  try {
    return nombres?.of(c) ?? c;
  } catch {
    return c;
  }
};
const bandera = (c) =>
  ESPECIALES[c] ??
  (/^[A-Z]{3}$/.test(c) && !c.startsWith("X")
    ? String.fromCodePoint(...[...c.slice(0, 2)].map((l) => 0x1f1a5 + l.charCodeAt(0)))
    : "💱");

// Pocos decimales para montos grandes (pesos) y más para montos pequeños (1 COP en USD)
function monto(v, codigo) {
  if (v == null || !Number.isFinite(v)) return "—";
  const digitos = v >= 100 ? 0 : v >= 1 ? 2 : v >= 0.01 ? 4 : 6;
  try {
    return new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency: codigo,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: digitos,
      maximumFractionDigits: digitos,
    }).format(v);
  } catch {
    return `${v.toLocaleString("es-CO", { maximumFractionDigits: digitos })} ${codigo}`;
  }
}

export default function Divisas({ embedded = false, onSelect }) {
  // Dentro de "Invertir" va sin tarjetas propias (ya está dentro de la tarjeta de mercados)
  const box = embedded ? "fx-block" : "card";
  const [tasas, setTasas] = useState(null); // cuánto vale 1 USD en cada moneda
  const [actualizado, setActualizado] = useState("");
  const [error, setError] = useState("");
  const [base, setBase] = useState("COP");
  const [buscar, setBuscar] = useState("");
  const [cantidad, setCantidad] = useState("100");
  const [de, setDe] = useState("USD");
  const [a, setA] = useState("COP");
  const [abierta, setAbierta] = useState(null);

  useEffect(() => {
    let vivo = true;
    const cargar = () =>
      api
        .divisas()
        .then((d) => {
          if (!vivo) return;
          setTasas(d.rates);
          setActualizado(d.updated);
          setError("");
        })
        .catch((e) => vivo && setError(e.message));
    cargar();
    const id = setInterval(cargar, 30 * 60000);
    return () => {
      vivo = false;
      clearInterval(id);
    };
  }, []);

  const codigos = useMemo(() => (tasas ? Object.keys(tasas).sort() : []), [tasas]);
  const valorEn = (codigo, enBase) => (tasas ? tasas[enBase] / tasas[codigo] : null); // 1 codigo = X enBase

  const lista = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    const todas = codigos.filter((c) => c !== base);
    const filtradas = q
      ? todas.filter((c) => c.toLowerCase().includes(q) || nombre(c).toLowerCase().includes(q))
      : todas;
    const fav = FAVORITAS.filter((c) => filtradas.includes(c));
    return [...fav, ...filtradas.filter((c) => !FAVORITAS.includes(c))];
  }, [codigos, buscar, base]);

  const convertido = (() => {
    const n = Number(String(cantidad).replace(/\./g, "").replace(",", "."));
    return tasas && Number.isFinite(n) ? n * valorEn(de, a) : null;
  })();

  const selector = (valor, cambiar, etiqueta) => (
    <label>
      {etiqueta}
      <select value={valor} onChange={(e) => cambiar(e.target.value)}>
        {codigos.map((c) => (
          <option key={c} value={c}>
            {bandera(c)} {c} · {nombre(c)}
          </option>
        ))}
      </select>
    </label>
  );

  if (abierta) return <ParDivisa de={abierta} a={base} box={box} onSelect={onSelect} onVolver={() => setAbierta(null)} />;

  return (
    <>
      <section className={box}>
        <h2>💱 Conversor de divisas</h2>
        {!tasas && !error && <p className="muted">Cargando tasas…</p>}
        {error && <p className="error banner">{error}</p>}
        {tasas && (
          <div className="fx-conv">
            <label>
              Cantidad
              <input inputMode="decimal" value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
            </label>
            <div className="fx-pair">
              {selector(de, setDe, "De")}
              <button
                type="button"
                className="btn fx-swap"
                aria-label="Intercambiar"
                onClick={() => {
                  setDe(a);
                  setA(de);
                }}
              >
                ⇄
              </button>
              {selector(a, setA, "A")}
            </div>
            <div className="fx-result">
              <span className="muted small">
                {cantidad || 0} {de} =
              </span>
              <strong className="mono">{monto(convertido, a)}</strong>
              <span className="muted small mono">
                1 {de} = {monto(valorEn(de, a), a)} · 1 {a} = {monto(valorEn(a, de), de)}
              </span>
            </div>
          </div>
        )}
      </section>

      <section className={box}>
        <div className="fx-head">
          <h2>🌍 Todas las divisas ({codigos.length})</h2>
          {tasas && (
            <label className="fx-base">
              Ver precios en
              <select value={base} onChange={(e) => setBase(e.target.value)}>
                {codigos.map((c) => (
                  <option key={c} value={c}>
                    {bandera(c)} {c}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {onSelect && (
          <div className="fx-etf">
            <span className="muted small">Invertir en divisas con ETF (se compran en Alpaca):</span>
            <div className="mk-actions">
              {Object.entries(ETF_DIVISA).map(([c, e]) => (
                <button key={c} className="chip-btn ghost" onClick={() => onSelect(e.symbol)}>
                  {bandera(c)} {c} · {e.symbol}
                </button>
              ))}
            </div>
          </div>
        )}
        <input placeholder="Buscar: euro, yen, MXN…" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        <ul className="fx-list">
          {lista.map((c) => (
            <li key={c} onClick={() => setAbierta(c)}>
              <span className="fx-flag">{bandera(c)}</span>
              <span className="fx-name">
                <strong>
                  {c}
                  {ETF_DIVISA[c] && <span className="tag">ETF {ETF_DIVISA[c].symbol}</span>}
                </strong>
                <span className="muted small">{nombre(c)}</span>
              </span>
              <span className="mono fx-val">{monto(valorEn(c, base), base)}</span>
              <span className="chev">›</span>
            </li>
          ))}
          {tasas && lista.length === 0 && <li className="muted">No encontré esa divisa.</li>}
        </ul>
        <p className="muted small">
          Tasas de referencia de {"open.er-api.com"}
          {actualizado ? ` · ${new Date(actualizado).toLocaleString("es-CO")}` : ""}. Solo para ver y convertir: Alpaca
          no opera divisas directamente; para invertir usa los ETF de divisas.
        </p>
      </section>
    </>
  );
}

function ParDivisa({ de, a, box = "card", onSelect, onVolver }) {
  const etf = ETF_DIVISA[de];
  const [periodo, setPeriodo] = useState("1M");
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const p = PERIODOS.find((x) => x.id === periodo);

  useEffect(() => {
    let vivo = true;
    const cargar = () =>
      api
        .divisa(de, a, p.dias, p.id === "live")
        .then((d) => {
          if (!vivo) return;
          setDatos(d);
          setError("");
        })
        .catch((e) => vivo && setError(e.message));
    setDatos(null);
    cargar();
    const id = p.id === "live" ? setInterval(cargar, 60000) : null;
    return () => {
      vivo = false;
      if (id) clearInterval(id);
    };
  }, [de, a, p.dias, p.id]);

  const q = datos?.quote;
  const puntos = (datos?.bars ?? []).map((b) => ({ t: b.t, v: b.c }));
  const sube = (q?.change_pct ?? 0) >= 0;

  return (
    <section className={box}>
      <button className="link back" onClick={onVolver}>
        ← Todas las divisas
      </button>
      <div className="quote-head">
        <div className="with-ic">
          <span className="fx-flag big">{bandera(de)}</span>
          <div>
            <h2 className="sym-title">
              {de} → {a}
            </h2>
            <span className="muted small">
              {nombre(de)} en {nombre(a)}
            </span>
          </div>
        </div>
        <div className="right">
          <div className="price mono">{q ? monto(q.price, a) : "—"}</div>
          {q?.change_pct != null && <div className={`mono small ${sube ? "up" : "down"}`}>{pct(q.change_pct)} hoy</div>}
        </div>
      </div>
      <div className="tabs">
        {PERIODOS.map((x) => (
          <button
            key={x.id}
            className={`${periodo === x.id ? "on" : ""} ${x.id === "live" ? "live-tab" : ""}`}
            onClick={() => setPeriodo(x.id)}
          >
            {x.label}
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {!datos && !error && <p className="muted chart-empty">Cargando gráfica…</p>}
      {datos && puntos.length < 2 && (
        <p className="muted chart-empty">No hay historia para este par. Prueba con otra divisa o periodo.</p>
      )}
      {puntos.length >= 2 && (
        <LineChart points={puntos} intraday={p.id === "live"} format={(v) => monto(v, a)} />
      )}
      {etf && onSelect ? (
        <div className="fx-invest">
          <div>
            <strong>Invertir en {nombre(de)}</strong>
            <p className="muted small">
              Con el ETF <b>{etf.symbol}</b> ({etf.name}). {de === "USD"
                ? "Sube cuando el dólar se fortalece frente a otras monedas"
                : `Sube cuando el ${nombre(de)} se fortalece frente al dólar`}
              . Se compra en dólares, con tus límites y la confirmación de siempre.
            </p>
          </div>
          <button className="btn primary" onClick={() => onSelect(etf.symbol)}>
            Invertir en esta moneda
          </button>
        </div>
      ) : (
        <p className="muted small">
          No hay un ETF de {nombre(de)} en Alpaca. Puedes invertir en euro, yen, libra, franco suizo, dólar canadiense,
          dólar australiano o en el índice del dólar.
        </p>
      )}
      <p className="muted small">Gráfica de Yahoo Finance.</p>
    </section>
  );
}
