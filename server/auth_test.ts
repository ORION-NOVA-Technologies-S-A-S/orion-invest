import { assert, assertEquals } from "jsr:@std/assert@1";
import { firmarToken, hashClave, problemaClave, verificarClave, verificarToken } from "./auth.ts";

const SECRETO = "x".repeat(40);

Deno.test("la contraseña correcta se acepta y la incorrecta no", async () => {
  const h = await hashClave("ClaveSegura123");
  assert(h.startsWith("pbkdf2$"));
  assert(await verificarClave("ClaveSegura123", h));
  assert(!(await verificarClave("ClaveSegura124", h)));
});

Deno.test("dos hashes de la misma clave son distintos (sal)", async () => {
  assert((await hashClave("ClaveSegura123")) !== (await hashClave("ClaveSegura123")));
});

Deno.test("reglas de contraseña", () => {
  assert(problemaClave("corta1"));
  assert(problemaClave("sololetrasaqui"));
  assertEquals(problemaClave("Orion2026Invest"), null);
});

Deno.test("token válido, alterado y vencido", async () => {
  const t = await firmarToken({ sub: "u1", email: "a@b.co", ver: 1 }, SECRETO);
  assertEquals((await verificarToken(t, SECRETO))?.sub, "u1");
  assertEquals(await verificarToken(t, "y".repeat(40)), null);
  const [c, , f] = t.split(".");
  const falso = btoa(JSON.stringify({ sub: "admin", email: "x", ver: 1, iat: 0, exp: 9999999999 })).replace(/=+$/, "");
  assertEquals(await verificarToken(`${c}.${falso}.${f}`, SECRETO), null);
  const viejo = await firmarToken({ sub: "u1", email: "a@b.co", ver: 1 }, SECRETO, -10);
  assertEquals(await verificarToken(viejo, SECRETO), null);
});
