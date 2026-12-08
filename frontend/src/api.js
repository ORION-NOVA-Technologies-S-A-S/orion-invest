// Cliente del frontend. Todo pasa por el backend "invest", que guarda las claves de Alpaca:
// el navegador nunca las ve.
//
// Servidores:
// - "orion" (principal): ORION NOVA CLOUD, el servidor propio de Orion Nova (server/ en este repo).
// - "supabase" (respaldo): la Edge Function de Supabase.
// Para cambiar en este navegador abre la página con ?servidor=supabase (y ?servidor=orion para volver).
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const ORION_API_URL = (import.meta.env.VITE_ORION_API_URL || "https://api-invest.orionnovatechnologies.com").replace(
  /\/+$/,
  ""
);

const SERVER_KEY = "orion-invest-servidor";
export const SERVIDOR = (() => {
  const def = import.meta.env.VITE_SERVIDOR === "supabase" ? "supabase" : "orion";
  try {
    const q = new URLSearchParams(location.search).get("servidor");
    if (q === "orion" || q === "supabase") localStorage.setItem(SERVER_KEY, q);
    const v = localStorage.getItem(SERVER_KEY);
    return v === "orion" || v === "supabase" ? v : def;
  } catch {
    return def;
  }
})();

const FN_URL = SERVIDOR === "orion" ? `${ORION_API_URL}/invest` : `${SUPABASE_URL}/functions/v1/invest`;

// Sesión con el servidor propio. Imita la parte de supabase.auth que usa la app.
function orionAuth() {
  const KEY = "orion-invest-sesion";
  const listeners = new Set();
  let session = null;
  try {
    session = JSON.parse(localStorage.getItem(KEY) || "null");
  } catch {
    session = null;
  }
  if (session && session.expires_at * 1000 < Date.now()) session = null;

  // Enlace del correo "recuperar contraseña": ...#orion_recovery=<token>
  let recoveryToken = null;
  try {
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get("orion_recovery")) {
      recoveryToken = h.get("orion_recovery");
      history.replaceState(null, "", location.pathname + location.search);
    }
  } catch {
    /* sin hash */
  }

  const save = (s) => {
    session = s;
    try {
      s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY);
    } catch {
      /* navegación privada */
    }
  };
  const emit = (event) => listeners.forEach((cb) => cb(event, session));
  const toSession = (d) => {
    const b64 = d.token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(b64 + "===".slice((b64.length + 3) % 4)));
    return {
      access_token: d.token,
      expires_at: payload.exp,
      user: { id: d.usuario.id, email: d.usuario.email },
    };
  };
  async function post(path, body, token) {
    let res;
    try {
      res = await fetch(`${ORION_API_URL}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      });
    } catch {
      return { data: null, error: { message: "No se pudo conectar con el servidor ORION NOVA CLOUD." } };
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) return { data: null, error: { message: data?.detail ?? `Error ${res.status}`, status: res.status } };
    return { data, error: null };
  }

  return {
    async signInWithPassword({ email, password }) {
      const { data, error } = await post("/auth/login", { email, clave: password });
      if (error) return { data: { session: null }, error };
      save(toSession(data));
      emit("SIGNED_IN");
      return { data: { session }, error: null };
    },
    async changePassword(current, next) {
      const { data, error } = await post(
        "/auth/cambiar-clave",
        { clave_actual: current, clave_nueva: next },
        session?.access_token
      );
      if (error) return { error };
      save(toSession(data)); // el servidor entrega una sesión nueva; las demás quedan cerradas
      return { error: null };
    },
    hasRecoveryToken: () => Boolean(recoveryToken),
    async requestReset(email) {
      const { error } = await post("/auth/recuperar", { email });
      return { error };
    },
    async resetPassword(next) {
      const { data, error } = await post("/auth/restablecer", { token: recoveryToken, clave: next });
      if (error) return { error };
      recoveryToken = null;
      save(toSession(data));
      emit("SIGNED_IN");
      return { error: null };
    },
    async signOut() {
      save(null);
      emit("SIGNED_OUT");
      return { error: null };
    },
    async getSession() {
      if (session && session.expires_at * 1000 < Date.now()) save(null);
      return { data: { session } };
    },
    async getUser() {
      return { data: { user: session?.user ?? null } };
    },
    onAuthStateChange(cb) {
      listeners.add(cb);
      return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } };
    },
  };
}

// Mantiene el nombre "supabase" para no cambiar el resto de la app: aquí solo se usa .auth
export const supabase =
  SERVIDOR === "orion"
    ? { auth: orionAuth() }
    : createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, storageKey: "orion-invest-auth" },
      });

// Cuenta elegida: "paper" (Demo) o "live" (Cuenta real). Se recuerda en este navegador.
const MODE_KEY = "orion-invest-mode";
export function getMode() {
  try {
    return localStorage.getItem(MODE_KEY) === "live" ? "live" : "paper";
  } catch {
    return "paper";
  }
}
export function setMode(mode) {
  try {
    localStorage.setItem(MODE_KEY, mode === "live" ? "live" : "paper");
  } catch {
    /* sin almacenamiento: se queda en Demo */
  }
}

async function request(method, path, body) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    const err = new Error("Inicia sesión.");
    err.status = 401;
    throw err;
  }
  let res;
  try {
    res = await fetch(`${FN_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(SERVIDOR === "supabase" ? { apikey: SUPABASE_KEY } : {}),
        "Content-Type": "application/json",
        "x-orion-mode": getMode(),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    // Sin respuesta (servidor apagado, reiniciándose o sin internet): mensaje claro en vez de "Failed to fetch"
    const err = new Error(
      SERVIDOR === "orion"
        ? "No hay conexión con el servidor ORION NOVA CLOUD. Revisa que la máquina virtual esté prendida y vuelve a intentar."
        : "No hay conexión con el servidor. Revisa tu internet y vuelve a intentar."
    );
    err.status = 0;
    throw err;
  }
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    /* respuesta vacía */
  }
  if (!res.ok) {
    const err = new Error(payload?.detail ?? payload?.msg ?? `Error ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return payload;
}

const q = (s) => encodeURIComponent(s);

export const api = {
  async login(email, password) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(["Invalid login credentials", "Correo o contraseña incorrectos."].includes(error.message) ? "Correo o contraseña incorrectos." : error.message);
  },
  logout: () => supabase.auth.signOut(),
  // Cambiar la contraseña (solo en el servidor propio; en Supabase se hace desde su panel)
  canChangePassword: SERVIDOR === "orion",
  // "¿Olvidaste tu contraseña?": correo con enlace (solo en el servidor propio)
  canRecoverPassword: SERVIDOR === "orion",
  hasRecoveryLink: () => SERVIDOR === "orion" && supabase.auth.hasRecoveryToken(),
  async requestPasswordReset(email) {
    const { error } = await supabase.auth.requestReset(email);
    if (error) throw new Error(error.message);
  },
  async resetPassword(next) {
    const { error } = await supabase.auth.resetPassword(next);
    if (error) throw new Error(error.message);
  },
  async changePassword(current, next) {
    if (SERVIDOR !== "orion") throw new Error("En el servidor Supabase la contraseña se cambia desde su panel.");
    const { error } = await supabase.auth.changePassword(current, next);
    if (error) throw new Error(error.message);
  },
  me: () => request("GET", "/me"),

  account: () => request("GET", "/account"),
  positions: () => request("GET", "/positions"),
  history: (period) => request("GET", `/history?period=${period}`),
  orders: () => request("GET", "/orders"),
  placeOrder: (order) => request("POST", "/orders", order),
  cancelOrder: (id) => request("DELETE", `/orders/${q(id)}`),

  quote: (symbol) => request("GET", `/quote?symbol=${q(symbol)}`),
  bars: (symbol, days) => request("GET", `/bars?symbol=${q(symbol)}&days=${days}`),
  liveBars: (symbol) => request("GET", `/bars?symbol=${q(symbol)}&live=1`),
  asset: (symbol) => request("GET", `/asset?symbol=${q(symbol)}`),
  watchlist: () => request("GET", "/watchlist"),
  addWatch: (symbol) => request("POST", `/watchlist?symbol=${q(symbol)}`),
  removeWatch: (symbol) => request("DELETE", `/watchlist?symbol=${q(symbol)}`),
  fx: () => request("GET", "/fx"),
  divisas: () => request("GET", "/divisas"),
  divisa: (de, a, dias, live = false) =>
    request("GET", `/divisa?de=${q(de)}&a=${q(a)}&dias=${dias}${live ? "&live=1" : ""}`),
  clock: () => request("GET", "/clock"),
  nova: (message) => request("POST", "/nova", { message }),
  novaBrain: () => request("GET", "/nova/brain"),
  novaTrain: () => request("POST", "/nova/train"),
  novaProfile: () => request("GET", "/nova/profile"),
  saveNovaProfile: (p) => request("POST", "/nova/profile", p),
  resetDemo: () => request("POST", "/demo-reset"),
  quotes: (symbols) => request("GET", `/quotes?symbols=${symbols.map(q).join(",")}`),
  indices: (symbols) => request("GET", `/indices?symbols=${symbols.map(q).join(",")}`),
};

// Pesos colombianos sin decimales. rate = cuántos COP vale 1 USD.
export const cop = (usdValue, rate) =>
  usdValue == null || !rate || Number.isNaN(usdValue)
    ? "—"
    : new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(
        usdValue * rate
      );

export const usd = (n, digits = 2) =>
  n == null || Number.isNaN(n)
    ? "—"
    : new Intl.NumberFormat("es-CO", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }).format(n);

export const pct = (n) => (n == null || Number.isNaN(n) ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`);

export const num = (n, max = 6) =>
  n == null ? "—" : new Intl.NumberFormat("es-CO", { maximumFractionDigits: max }).format(Number(n));
