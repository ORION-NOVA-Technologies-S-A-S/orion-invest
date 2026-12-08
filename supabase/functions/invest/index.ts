// Edge Function "invest" en Supabase (servidor de respaldo).
// El servidor principal es ORION NOVA CLOUD (server/main.ts); ambos usan la misma lógica de app.ts.
// - Verifica la sesión de Supabase; app.ts revisa que el usuario esté en invest.allowed_users
// - Guarda las claves de Alpaca como secretos (nunca llegan al navegador)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import postgres from "npm:postgres@3.4.5";
import { setVaultLoader } from "./alpaca.ts";
import { createInvest } from "./app.ts";
import { HttpError } from "./risk.ts";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;

// Conexión directa al esquema privado (SUPABASE_DB_URL la provee Supabase)
const sql = postgres(env("SUPABASE_DB_URL"), { prepare: false, max: 3, idle_timeout: 20 });
// Claves de Alpaca guardadas cifradas en Supabase Vault (respaldo si no hay secretos de la función)
setVaultLoader(async () => {
  const rows = await sql`select name, decrypted_secret from vault.decrypted_secrets
                         where name in ('alpaca_key_id', 'alpaca_secret_key', 'alpaca_live_key_id', 'alpaca_live_secret_key')`;
  return Object.fromEntries(rows.map((r) => [r.name, r.decrypted_secret ?? ""]));
});

const supabase = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function authenticate(req: Request): Promise<string> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "Inicia sesión.");
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Sesión no válida. Inicia sesión de nuevo.");
  return data.user.id;
}

Deno.serve(createInvest(sql).handler(authenticate));
