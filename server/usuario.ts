// Crea un usuario de Orion Invest o le cambia la contraseña, y lo autoriza para operar.
// Uso (en la máquina virtual, dentro de la carpeta server/):
//   docker compose run --rm api usuario tu@correo.com
//   docker compose run --rm api usuario tu@correo.com --id <uuid>   (conserva el id que tenía en Supabase)
// La contraseña se escribe sin que se vea en pantalla y nunca queda en el historial.
import postgres from "npm:postgres@3.4.5";
import { hashClave, problemaClave } from "./auth.ts";

const [emailArg, ...resto] = Deno.args;
const email = String(emailArg ?? "").trim().toLowerCase();
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("Uso: usuario tu@correo.com [--id <uuid>] [--nombre \"Tu nombre\"]");
  Deno.exit(1);
}
const opcion = (n: string) => {
  const i = resto.indexOf(n);
  return i >= 0 ? resto[i + 1] : undefined;
};
const id = opcion("--id");
if (id && !/^[0-9a-f-]{36}$/i.test(id)) {
  console.error("El --id debe ser un UUID.");
  Deno.exit(1);
}
const nombre = opcion("--nombre") ?? null;

async function leerOculto(pregunta: string): Promise<string> {
  const enc = new TextEncoder();
  await Deno.stdout.write(enc.encode(pregunta));
  if (!Deno.stdin.isTerminal()) {
    // Sin terminal (ej. tubería): lee una línea normal
    const buf = new Uint8Array(1024);
    const n = (await Deno.stdin.read(buf)) ?? 0;
    return new TextDecoder().decode(buf.subarray(0, n)).replace(/\r?\n$/, "");
  }
  Deno.stdin.setRaw(true);
  let texto = "";
  const b = new Uint8Array(1);
  try {
    while (true) {
      const n = await Deno.stdin.read(b);
      if (!n) break;
      const c = b[0];
      if (c === 3) Deno.exit(130); // Ctrl+C
      if (c === 13 || c === 10) break;
      if (c === 127 || c === 8) texto = texto.slice(0, -1);
      else texto += String.fromCharCode(c);
    }
  } finally {
    Deno.stdin.setRaw(false);
    await Deno.stdout.write(enc.encode("\n"));
  }
  return texto;
}

const clave = await leerOculto("Nueva contraseña: ");
const problema = problemaClave(clave);
if (problema) {
  console.error(problema);
  Deno.exit(1);
}
if ((await leerOculto("Repítela: ")) !== clave) {
  console.error("Las contraseñas no coinciden.");
  Deno.exit(1);
}

const sql = postgres(Deno.env.get("DATABASE_URL") ?? "", { max: 1 });
try {
  const hash = await hashClave(clave);
  const [u] = id
    ? await sql`insert into invest.users (id, email, nombre, clave_hash) values (${id}, ${email}, ${nombre}, ${hash})
                on conflict (email) do update set clave_hash = excluded.clave_hash,
                  clave_version = invest.users.clave_version + 1, updated_at = now()
                returning id, (xmax = 0) as nuevo`
    : await sql`insert into invest.users (email, nombre, clave_hash) values (${email}, ${nombre}, ${hash})
                on conflict (email) do update set clave_hash = excluded.clave_hash,
                  clave_version = invest.users.clave_version + 1, updated_at = now()
                returning id, (xmax = 0) as nuevo`;
  await sql`insert into invest.allowed_users (user_id, note) values (${u.id}, ${nombre ?? email})
            on conflict (user_id) do nothing`;
  console.log(u.nuevo ? `Usuario creado y autorizado: ${email}` : `Contraseña cambiada: ${email} (se cerraron sus sesiones abiertas)`);
  console.log(`Id: ${u.id}`);
} finally {
  await sql.end();
}
