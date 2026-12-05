import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useSecurity } from "../context/SecurityContext";
import { useFocusTrap } from "../hooks/useFocusTrap";
import FinTrackLogo from "./FinTrackLogo";

export default function ScreenLockModal() {
  const { user, isDemo, logout } = useAuth();
  const { isLocked, unlockScreen, quickPin } = useSecurity();
  const [pinInput, setPinInput] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [imgError, setImgError] = useState(false);
  const modalRef = useFocusTrap(Boolean(isLocked && user));

  if (!isLocked || !user) return null;

  const nombreUsuario = user?.displayName || (isDemo ? "Daniela" : (user?.email?.split("@")[0] || "Usuario"));
  const inicial = nombreUsuario.charAt(0).toUpperCase();
  const userPhoto = !isDemo ? user?.photoURL : null;

  const handleUnlock = (e) => {
    if (e) e.preventDefault();
    setErrorMsg("");

    const success = unlockScreen(pinInput || (isDemo ? "demo" : "1234"));
    if (success) {
      setPinInput("");
      setErrorMsg("");
    } else {
      setErrorMsg("Código o PIN incorrecto. Inténtalo nuevamente.");
      setPinInput("");
    }
  };

  return (
    <div 
      ref={modalRef}
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="screenlock-modal-title"
      className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3"
      style={{
        zIndex: 9999,
        backgroundColor: "rgba(15, 23, 42, 0.88)",
        backdropFilter: "blur(14px)",
        WebkitBackdropFilter: "blur(14px)"
      }}
    >
      <div 
        className="principal text-center p-4 p-md-5 rounded-4 shadow-lg border w-100" 
        style={{ maxWidth: "400px" }}
      >
        <div className="d-flex justify-content-center mb-4">
          <FinTrackLogo size={42} showText={true} />
        </div>

        <div className="d-flex flex-column align-items-center mb-4">
          {userPhoto && !imgError ? (
            <img 
              src={userPhoto} 
              alt={nombreUsuario} 
              referrerPolicy="no-referrer"
              className="user-avatar-img-lg mb-2 shadow"
              onError={() => setImgError(true)}
            />
          ) : (
            <div 
              className="user-avatar-badge mb-2 shadow"
              style={{ width: "54px", height: "54px", fontSize: "1.4rem" }}
            >
              {inicial}
            </div>
          )}
          <h4 id="screenlock-modal-title" className="fw-bold mb-0 fs-5">{nombreUsuario}</h4>
          <span className="text-muted small">Sesión protegida por inactividad</span>
        </div>

        <form onSubmit={handleUnlock}>
          <div className="mb-3">
            <label htmlFor="screenlock-pin-input" className="form-label small text-muted mb-1 fw-semibold">
              {quickPin ? "Ingresa tu PIN de 4 dígitos" : "Código de desbloqueo"}
            </label>
            <input 
              id="screenlock-pin-input"
              type="password"
              className="form-control text-center fs-4 fw-bold tracking-widest rounded-3 py-2"
              placeholder={quickPin ? "••••" : (isDemo ? "Modo Demo" : "Contraseña o PIN")}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              aria-invalid={Boolean(errorMsg)}
              aria-describedby={errorMsg ? "screenlock-error-msg" : undefined}
              autoFocus
              maxLength={quickPin ? 6 : 40}
            />
            {errorMsg && (
              <div id="screenlock-error-msg" role="alert" aria-live="assertive" className="text-danger small mt-2 fw-semibold">
                <i className="bi bi-exclamation-triangle-fill me-1" aria-hidden="true"></i>
                {errorMsg}
              </div>
            )}
          </div>

          <div className="d-flex flex-column gap-2 mt-4">
            <button 
              type="submit" 
              className="btn btn-success rounded-pill py-2 fw-bold shadow-sm d-flex align-items-center justify-content-center gap-2"
            >
              <i className="bi bi-unlock-fill" aria-hidden="true"></i>
              <span>Desbloquear sesión</span>
            </button>

            <button 
              type="button" 
              className="btn btn-outline-danger btn-sm rounded-pill py-2 mt-1"
              onClick={logout}
            >
              <i className="bi bi-box-arrow-right me-1" aria-hidden="true"></i>
              <span>Cerrar sesión</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

