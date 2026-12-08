// Orion Invest en ORION NOVA CLOUD (servidor propio de Orion Nova, sin Supabase).
// Corre en la máquina virtual con Docker (ver server/README.md) y se publica con Cloudflare Tunnel en
// https://api-invest.orionnovatechnologies.com
//
// Rutas:
//   GET  /salud                  estado del servidor (sin sesión)
//   POST /auth/login             { email, clave } -> { token, usuario }
//   POST /auth/cambiar-clave     { clave_actual, clave_nueva } (con sesión) -> { token, usuario }
//   POST /auth/recuperar         { email } -> envía un enlace al correo (responde igual exista o no la cuenta)
//   POST /auth/restablecer       { token, clave } -> { token, usuario }
//   *    /invest/...             las mismas rutas que la Edge Function de Supabase (app.ts)
import postgres from "npm:postgres@3.4.5";
import { createInvest, json } from "../supabase/functions/invest/app.ts";
import { HttpError } from "../supabase/functions/invest/risk.ts";
import {
  anotarFallo,
  bloqueado,
  firmarToken,
  hashClave,
  limpiarFallos,
  problemaClave,
  verificarClave,
  verificarToken,
} from "./auth.ts";
import { correoConfigurado, enviarRecuperacion } from "./correo.ts";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;

const JWT_SECRET = env("JWT_SECRET");
if (JWT_SECRET.length < 32) {
  console.error("Falta JWT_SECRET (mínimo 32 caracteres) en server/.env");
  Deno.exit(1);
}
if (!env("DATABASE_URL")) {
  console.error("Falta DATABASE_URL en server/.env");
  Deno.exit(1);
}

const sql = postgres(env("DATABASE_URL"), { max: 5, idle_timeout: 20, onnotice: () => {} });
const invest = createInvest(sql);

const APP_URL = env("APP_URL", "https://orion-nova-technologies-s-a-s.github.io/orion-invest/");
const MINUTOS_ENLACE = 30;

// Tablas agregadas después de la instalación inicial (schema.sql solo corre la primera vez)
await sql`
  create table if not exists invest.password_resets (
    id bigint generated always as identity primary key,
    user_id uuid not null references invest.users(id) on delete cascade,
    token_hash text not null unique,
    expires_at timestamptz not null,
    used_at timestamptz,
    created_at timestamptz not null default now()
  )`;
if (!correoConfigurado()) console.warn("Sin SMTP en .env: \"¿Olvidaste tu contraseña?\" no podrá enviar correos.");

async function sha256(texto: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}

// deno-lint-ignore no-explicit-any
type Any = any;
const usuarioPublico = (u: Any) => ({ id: u.id, email: u.email, nombre: u.nombre ?? "" });

async function emitir(u: Any) {
  return {
    token: await firmarToken({ sub: u.id, email: u.email, ver: u.clave_version }, JWT_SECRET),
    usuario: usuarioPublico(u),
  };
}

async function leerJson(req: Request): Promise<Any> {
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") throw new HttpError(400, "Datos no válidos.");
  return b;
}

/** Verifica el token y que la contraseña no haya cambiado desde que se emitió. */
async function usuarioDeSesion(req: Request): Promise<Any> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "Inicia sesión.");
  const d = await verificarToken(token, JWT_SECRET);
  if (!d) throw new HttpError(401, "Sesión no válida. Inicia sesión de nuevo.");
  const [u] = await sql`select id, email, nombre, clave_hash, clave_version from invest.users where id = ${d.sub}`;
  if (!u || u.clave_version !== d.ver) throw new HttpError(401, "Tu sesión terminó. Inicia sesión de nuevo.");
  return u;
}

const ip = (req: Request, info: Deno.ServeHandlerInfo) =>
  req.headers.get("CF-Connecting-IP") ?? (info.remoteAddr as Deno.NetAddr).hostname;

function rutasPropias(info: Deno.ServeHandlerInfo) {
  return async (req: Request, origin: string | null): Promise<Response | null> => {
    const ruta = new URL(req.url).pathname.replace(/\/+$/, "");

    if (ruta === "/salud" && req.method === "GET") {
      await sql`select 1`;
      return json({ ok: true, servidor: "orion-nova-cloud", app: "orion-invest" }, 200, origin);
    }

    if (ruta === "/auth/login" && req.method === "POST") {
      const b = await leerJson(req);
      const email = String(b.email ?? "").trim().toLowerCase();
      const clave = String(b.clave ?? b.password ?? "");
      const freno = `${ip(req, info)}|${email}`;
      if (bloqueado(freno)) throw new HttpError(429, "Demasiados intentos. Espera 15 minutos.");
      const [u] = await sql`select id, email, nombre, clave_hash, clave_version from invest.users where email = ${email}`;
      if (!u || !(await verificarClave(clave, u.clave_hash))) {
        anotarFallo(freno);
        throw new HttpError(400, "Correo o contraseña incorrectos.");
      }
      limpiarFallos(freno);
      return json(await emitir(u), 200, origin);
    }

    if (ruta === "/auth/cambiar-clave" && req.method === "POST") {
      const u = await usuarioDeSesion(req);
      const b = await leerJson(req);
      const freno = `clave|${u.id}`;
      if (bloqueado(freno)) throw new HttpError(429, "Demasiados intentos. Espera 15 minutos.");
      if (!(await verificarClave(String(b.clave_actual ?? ""), u.clave_hash))) {
        anotarFallo(freno);
        throw new HttpError(400, "La contraseña actual no es correcta.");
      }
      limpiarFallos(freno);
      const nueva = String(b.clave_nueva ?? "");
      const problema = problemaClave(nueva);
      if (problema) throw new HttpError(400, problema);
      // Sube la versión: cierra todas las demás sesiones abiertas con la clave anterior
      const [n] = await sql`
        update invest.users set clave_hash = ${await hashClave(nueva)}, clave_version = clave_version + 1, updated_at = now()
        where id = ${u.id}
        returning id, email, nombre, clave_version`;
      return json(await emitir(n), 200, origin);
    }

    if (ruta === "/auth/recuperar" && req.method === "POST") {
      const b = await leerJson(req);
      const email = String(b.email ?? "").trim().toLowerCase();
      const freno = `recuperar|${ip(req, info)}`;
      if (bloqueado(freno)) throw new HttpError(429, "Demasiadas solicitudes. Espera 15 minutos.");
      anotarFallo(freno); // máximo 5 solicitudes cada 15 minutos por conexión
      if (!correoConfigurado()) throw new HttpError(503, "El envío de correos no está configurado en el servidor.");
      const [u] = await sql`select id, email from invest.users where email = ${email}`;
      if (u) {
        const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) => x.toString(16).padStart(2, "0")).join("");
        await sql`update invest.password_resets set used_at = now() where user_id = ${u.id} and used_at is null`;
        await sql`insert into invest.password_resets (user_id, token_hash, expires_at)
                  values (${u.id}, ${await sha256(token)}, now() + ${MINUTOS_ENLACE + " minutes"}::interval)`;
        try {
          await enviarRecuperacion(u.email, `${APP_URL}#orion_recovery=${token}`, MINUTOS_ENLACE);
        } catch (e) {
          console.error("No se pudo enviar el correo de recuperación", e);
          throw new HttpError(502, "No se pudo enviar el correo. Intenta más tarde.");
        }
      }
      // Misma respuesta exista o no la cuenta: así nadie averigua qué correos están registrados
      return json({ ok: true }, 200, origin);
    }

    if (ruta === "/auth/restablecer" && req.method === "POST") {
      const b = await leerJson(req);
      const nueva = String(b.clave ?? "");
      const problema = problemaClave(nueva);
      if (problema) throw new HttpError(400, problema);
      const [r] = await sql`
        update invest.password_resets set used_at = now()
        where token_hash = ${await sha256(String(b.token ?? ""))} and used_at is null and expires_at > now()
        returning user_id`;
      if (!r) throw new HttpError(400, "El enlace ya se usó o venció. Pide uno nuevo.");
      const [n] = await sql`
        update invest.users set clave_hash = ${await hashClave(nueva)}, clave_version = clave_version + 1, updated_at = now()
        where id = ${r.user_id}
        returning id, email, nombre, clave_version`;
      limpiarFallos(`clave|${n.id}`);
      return json(await emitir(n), 200, origin);
    }

    if (ruta.startsWith("/invest")) return null; // la atiende app.ts (con sesión)
    throw new HttpError(404, "Ruta no encontrada.");
  };
}

async function autenticar(req: Request): Promise<string> {
  return (await usuarioDeSesion(req)).id;
}

const puerto = Number(env("PORT", "8080"));
Deno.serve({ hostname: "0.0.0.0", port: puerto }, (req, info) => invest.handler(autenticar, rutasPropias(info))(req));
console.log(`Orion Invest (ORION NOVA CLOUD) escuchando en el puerto ${puerto}`);
