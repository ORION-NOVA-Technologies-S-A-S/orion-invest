// Inicio de sesión propio del servidor ORION NOVA CLOUD (sin Supabase, sin dependencias externas).
// - Contraseñas: PBKDF2-SHA256 con sal aleatoria (Web Crypto)
// - Sesión: token JWT HS256 firmado con JWT_SECRET, con la "versión de clave" del usuario:
//   al cambiar la contraseña, todos los tokens anteriores dejan de servir.

const enc = new TextEncoder();
const ITERACIONES = 310_000;

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deB64url = (s: string) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const deHex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));

function igualSeguro(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

async function pbkdf2(clave: string, sal: Uint8Array<ArrayBuffer>, iter: number): Promise<Uint8Array<ArrayBuffer>> {
  const base = await crypto.subtle.importKey("raw", enc.encode(clave), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: iter }, base, 256);
  return new Uint8Array(bits);
}

/** Reglas mínimas de una contraseña nueva. Devuelve el problema o null si sirve. */
export function problemaClave(clave: string): string | null {
  if (typeof clave !== "string" || clave.length < 10) return "La contraseña debe tener al menos 10 caracteres.";
  if (clave.length > 200) return "La contraseña es demasiado larga.";
  if (!/[a-zA-Z]/.test(clave) || !/[0-9]/.test(clave)) return "La contraseña debe tener letras y números.";
  return null;
}

/** Formato guardado: pbkdf2$<iteraciones>$<sal hex>$<hash hex> */
export async function hashClave(clave: string): Promise<string> {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERACIONES}$${hex(sal)}$${hex(await pbkdf2(clave, sal, ITERACIONES))}`;
}

export async function verificarClave(clave: string, guardado: string): Promise<boolean> {
  const [tipo, iter, sal, hash] = String(guardado).split("$");
  if (tipo !== "pbkdf2" || !iter || !sal || !hash) return false;
  return igualSeguro(await pbkdf2(clave, deHex(sal), Number(iter)), deHex(hash));
}

// ---------------- Tokens de sesión (JWT HS256) ----------------
export interface Datos {
  sub: string; // id del usuario
  email: string;
  ver: number; // versión de la contraseña
  iat: number;
  exp: number;
}

async function llave(secreto: string) {
  return await crypto.subtle.importKey("raw", enc.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

export async function firmarToken(
  datos: Omit<Datos, "iat" | "exp">,
  secreto: string,
  duracionSeg = 12 * 3600,
): Promise<string> {
  const ahora = Math.floor(Date.now() / 1000);
  const cab = b64url(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const cuerpo = b64url(enc.encode(JSON.stringify({ ...datos, iat: ahora, exp: ahora + duracionSeg })));
  const firma = await crypto.subtle.sign("HMAC", await llave(secreto), enc.encode(`${cab}.${cuerpo}`));
  return `${cab}.${cuerpo}.${b64url(new Uint8Array(firma))}`;
}

/** Devuelve los datos si la firma y la fecha son válidas; si no, null. */
export async function verificarToken(token: string, secreto: string): Promise<Datos | null> {
  const partes = String(token).split(".");
  if (partes.length !== 3) return null;
  const [cab, cuerpo, firma] = partes;
  try {
    const h = JSON.parse(new TextDecoder().decode(deB64url(cab)));
    if (h.alg !== "HS256") return null;
    const ok = await crypto.subtle.verify("HMAC", await llave(secreto), deB64url(firma), enc.encode(`${cab}.${cuerpo}`));
    if (!ok) return null;
    const d = JSON.parse(new TextDecoder().decode(deB64url(cuerpo))) as Datos;
    if (!d.sub || typeof d.exp !== "number" || d.exp * 1000 < Date.now()) return null;
    return d;
  } catch {
    return null;
  }
}

// ---------------- Freno a intentos de adivinar la contraseña ----------------
const fallos = new Map<string, { n: number; hasta: number }>();
const MAX_FALLOS = 5;
const BLOQUEO_MS = 15 * 60_000;

export function bloqueado(clave: string): boolean {
  const f = fallos.get(clave);
  if (!f) return false;
  if (Date.now() > f.hasta) {
    fallos.delete(clave);
    return false;
  }
  return f.n >= MAX_FALLOS;
}
export function anotarFallo(clave: string) {
  const f = fallos.get(clave);
  const vigente = f && Date.now() <= f.hasta;
  fallos.set(clave, { n: vigente ? f!.n + 1 : 1, hasta: Date.now() + BLOQUEO_MS });
}
export function limpiarFallos(clave: string) {
  fallos.delete(clave);
}
