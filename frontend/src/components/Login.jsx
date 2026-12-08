import { useState } from "react";
import { api } from "../api.js";

// Tres pantallas: iniciar sesión, pedir el correo de recuperación y crear la contraseña nueva
// (esta última se abre sola al entrar desde el enlace del correo).
export default function Login({ onLogin, notice }) {
  const [mode, setMode] = useState(() => (api.hasRecoveryLink() ? "nueva" : "login"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  function go(next) {
    setMode(next);
    setError("");
    setInfo("");
    setPassword("");
    setRepeat("");
  }

  async function run(fn) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function submitLogin(e) {
    e.preventDefault();
    run(async () => {
      await api.login(email.trim(), password);
      setPassword("");
      await onLogin();
    });
  }

  function submitForgot(e) {
    e.preventDefault();
    run(async () => {
      await api.requestPasswordReset(email.trim());
      setInfo(
        "Si ese correo tiene cuenta, te llegó un enlace para crear una contraseña nueva. Revisa también Spam. El enlace vence en 30 minutos."
      );
    });
  }

  function submitNew(e) {
    e.preventDefault();
    if (password !== repeat) return setError("Las contraseñas no coinciden.");
    run(async () => {
      await api.resetPassword(password);
      setPassword("");
      setRepeat("");
      await onLogin();
    });
  }

  const passwordInput = (value, onChange, autoComplete) => (
    <div className="pass">
      <input
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        minLength={autoComplete === "new-password" ? 10 : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
      />
      <button type="button" className="link" onClick={() => setShow((s) => !s)}>
        {show ? "Ocultar" : "Ver"}
      </button>
    </div>
  );

  return (
    <main className="login">
      <div className="login-wrap">
        <div className="login-hero">
          <span className="brand-mark big-mark">◆</span>
          <h1>Orion Invest</h1>
          <p className="muted">Invierte en Wall Street, bolsas del mundo y cripto, en pesos o dólares.</p>
        </div>

        {mode === "login" && (
          <form className="card login-card" onSubmit={submitLogin}>
            <h2>Iniciar sesión</h2>
            <label>
              Correo electrónico
              <input
                type="email"
                autoComplete="username"
                placeholder="tu@correo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            <label>
              Contraseña
              {passwordInput(password, setPassword, "current-password")}
            </label>
            {(error || notice) && <p className="error">{error || notice}</p>}
            <button className="btn primary" disabled={busy}>
              {busy ? "Entrando…" : "Entrar"}
            </button>
            {api.canRecoverPassword && (
              <button type="button" className="link center" onClick={() => go("olvido")}>
                ¿Olvidaste tu contraseña?
              </button>
            )}
            <p className="muted small center">
              🔒 Acceso solo para cuentas autorizadas. La sesión se cierra sola tras 15 minutos sin uso.
            </p>
          </form>
        )}

        {mode === "olvido" && (
          <form className="card login-card" onSubmit={submitForgot}>
            <h2>Recuperar contraseña</h2>
            <p className="muted small">Escribe tu correo y te enviamos un enlace para crear una contraseña nueva.</p>
            <label>
              Correo electrónico
              <input
                type="email"
                autoComplete="username"
                placeholder="tu@correo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            {error && <p className="error">{error}</p>}
            {info && <p className="muted small">✅ {info}</p>}
            <button className="btn primary" disabled={busy}>
              {busy ? "Enviando…" : info ? "Enviar otra vez" : "Enviar enlace"}
            </button>
            <button type="button" className="link center" onClick={() => go("login")}>
              ← Volver a iniciar sesión
            </button>
          </form>
        )}

        {mode === "nueva" && (
          <form className="card login-card" onSubmit={submitNew}>
            <h2>Crea tu contraseña nueva</h2>
            <label>
              Contraseña nueva
              {passwordInput(password, setPassword, "new-password")}
            </label>
            <label>
              Repite la contraseña nueva
              {passwordInput(repeat, setRepeat, "new-password")}
            </label>
            <p className="muted small">Mínimo 10 caracteres, con letras y números.</p>
            {error && <p className="error">{error}</p>}
            <button className="btn primary" disabled={busy}>
              {busy ? "Guardando…" : "Guardar y entrar"}
            </button>
            <button type="button" className="link center" onClick={() => go("olvido")}>
              Pedir otro enlace
            </button>
          </form>
        )}

        <p className="muted small center">Orion Nova Technologies</p>
      </div>
    </main>
  );
}
