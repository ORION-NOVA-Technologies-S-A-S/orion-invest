import { useState } from "react";
import { api } from "../api.js";

// Cambiar la contraseña desde la app (servidor propio ORION NOVA CLOUD).
// Al cambiarla, se cierran las sesiones abiertas en otros dispositivos.
export default function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!api.canChangePassword) return null;

  function close() {
    if (busy) return;
    setOpen(false);
    setCurrent("");
    setNext("");
    setRepeat("");
    setError("");
    setDone(false);
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (next !== repeat) return setError("Las contraseñas nuevas no coinciden.");
    setBusy(true);
    try {
      await api.changePassword(current, next);
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className="link" onClick={() => setOpen(true)}>
        Contraseña
      </button>
      {open && (
        <div className="modal-bg" onClick={close}>
          <form className="modal card" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
            <h3>Cambiar contraseña</h3>
            {done ? (
              <>
                <p>✅ Listo. Tu contraseña cambió y se cerraron tus sesiones en otros dispositivos.</p>
                <div className="row">
                  <button type="button" className="btn primary" onClick={close}>
                    Cerrar
                  </button>
                </div>
              </>
            ) : (
              <>
                <label>
                  Contraseña actual
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={current}
                    onChange={(e) => setCurrent(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Contraseña nueva
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={10}
                    value={next}
                    onChange={(e) => setNext(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Repite la contraseña nueva
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={10}
                    value={repeat}
                    onChange={(e) => setRepeat(e.target.value)}
                    required
                  />
                </label>
                <p className="muted small">Mínimo 10 caracteres, con letras y números.</p>
                {error && <p className="error">{error}</p>}
                <div className="row">
                  <button type="button" className="btn" onClick={close} disabled={busy}>
                    Cancelar
                  </button>
                  <button className="btn primary" disabled={busy}>
                    {busy ? "Guardando…" : "Cambiar"}
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      )}
    </>
  );
}
