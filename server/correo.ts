// Envío de correos del servidor propio (recuperar contraseña) por SMTP.
// Con Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=465, SMTP_USER=tu Gmail y SMTP_PASS=una "contraseña de aplicación".
// @deno-types="npm:@types/nodemailer@6.4.17"
import nodemailer from "npm:nodemailer@6.9.16";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;

export const correoConfigurado = () => Boolean(env("SMTP_HOST") && env("SMTP_USER") && env("SMTP_PASS"));

let transporte: ReturnType<typeof nodemailer.createTransport> | null = null;
function smtp() {
  if (!transporte) {
    const puerto = Number(env("SMTP_PORT", "465"));
    transporte = nodemailer.createTransport({
      host: env("SMTP_HOST"),
      port: puerto,
      secure: puerto === 465,
      auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS") },
    });
  }
  return transporte;
}

const escapar = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function enviarRecuperacion(para: string, enlace: string, minutos: number) {
  const remitente = env("MAIL_FROM") || `Orion Invest <${env("SMTP_USER")}>`;
  const e = escapar(enlace);
  await smtp().sendMail({
    from: remitente,
    to: para,
    subject: "Recupera tu contraseña de Orion Invest",
    text:
      `Hola,\n\nPediste cambiar tu contraseña de Orion Invest. Abre este enlace para crear una nueva:\n\n${enlace}\n\n` +
      `El enlace sirve una sola vez y vence en ${minutos} minutos.\n` +
      `Si no fuiste tú, ignora este correo: tu contraseña no cambia.\n\nOrion Nova Technologies`,
    html: `<div style="font-family:system-ui,Arial,sans-serif;max-width:480px;margin:auto;color:#0b0f17">
  <h2 style="margin:0 0 12px">◆ Orion Invest</h2>
  <p>Pediste cambiar tu contraseña. Toca el botón para crear una nueva:</p>
  <p style="margin:24px 0"><a href="${e}" style="background:#7c8cff;color:#0b0f17;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:700">Crear contraseña nueva</a></p>
  <p style="font-size:13px;color:#555">El enlace sirve una sola vez y vence en ${minutos} minutos.<br>Si no fuiste tú, ignora este correo: tu contraseña no cambia.</p>
  <p style="font-size:12px;color:#888">Orion Nova Technologies</p>
</div>`,
  });
}
