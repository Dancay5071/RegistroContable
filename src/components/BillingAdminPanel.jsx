import React, { useState, useEffect, useCallback } from "react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  isValidPaymentUrl,
  loadBillingConfig,
  saveBillingConfig,
  listPaymentRequestsAdmin,
  approvePaymentRequestAdmin,
  rejectPaymentRequestAdmin,
  activateUserProManualAdmin
} from "../services/subscriptionService";
import { getUserEmail, isUserAdmin } from "../services/dbService";

export default function BillingAdminPanel({ onDemoActivated }) {
  const { user, isDemo } = useAuth();
  const { showToast } = useToast();

  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState("links");

  const [monthlyLink, setMonthlyLink] = useState("");
  const [annualLink, setAnnualLink] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [contactEmail, setContactEmail] = useState("daniela.cabrera5071@gmail.com");
  const [savingConfig, setSavingConfig] = useState(false);

  const [requests, setRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [processingId, setProcessingId] = useState(null);

  const [manualUid, setManualUid] = useState("");
  const [manualPlan, setManualPlan] = useState("monthly");
  const [activatingManual, setActivatingManual] = useState(false);

  const isAuthorizedAdmin = !isDemo && isUserAdmin(null, user);

  const cargarTodo = useCallback(async () => {
    if (!isAuthorizedAdmin) return;
    setLoadingRequests(true);
    try {
      const cfg = await loadBillingConfig(isDemo, false);
      setMonthlyLink(cfg.monthlyLink || "");
      setAnnualLink(cfg.annualLink || "");
      setWhatsapp(cfg.whatsapp || "");
      setContactEmail(cfg.contactEmail || "daniela.cabrera5071@gmail.com");

      const reqs = await listPaymentRequestsAdmin(isDemo);
      setRequests(reqs || []);
    } catch (err) {
      console.error("Error cargando panel de cobros:", err);
    } finally {
      setLoadingRequests(false);
    }
  }, [isDemo, isAuthorizedAdmin]);

  useEffect(() => {
    if (!isAuthorizedAdmin) return;
    cargarTodo();
    const handleUpdated = () => cargarTodo();
    window.addEventListener("fintrack:paymentRequestsUpdated", handleUpdated);
    return () => window.removeEventListener("fintrack:paymentRequestsUpdated", handleUpdated);
  }, [cargarTodo, isAuthorizedAdmin]);

  const pendingRequests = requests.filter((r) => r.status === "pending");
  const configuredLinksCount = [monthlyLink, annualLink].filter((l) => isValidPaymentUrl(l)).length;

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    if (monthlyLink.trim() && !isValidPaymentUrl(monthlyLink)) {
      showToast("El link de Plan Mensual debe comenzar con https:// y ser válido.", "warning");
      return;
    }
    if (annualLink.trim() && !isValidPaymentUrl(annualLink)) {
      showToast("El link de Plan Anual debe comenzar con https:// y ser válido.", "warning");
      return;
    }

    setSavingConfig(true);
    try {
      await saveBillingConfig({
        monthlyLink,
        annualLink,
        whatsapp,
        contactEmail
      }, isDemo, user?.uid);
      showToast("Links de Mercado Pago y datos de cobro guardados con éxito.", "success");
    } catch (err) {
      console.error("Error guardando cobro:", err);
      const emailInfo = getUserEmail(user) || (isUserAdmin(null, user) ? `Admin UID ${user?.uid}` : "sin email");
      showToast(`Error al guardar (${emailInfo}): ${err.message || "Verifica las reglas de Firestore."}`, "error");
    } finally {
      setSavingConfig(false);
    }
  };

  const handleApprove = async (reqItem) => {
    setProcessingId(reqItem.id);
    try {
      await approvePaymentRequestAdmin(reqItem, user?.uid || "admin", isDemo);
      showToast(
        `¡Plan ${reqItem.planType === "annual" ? "Anual" : "Mensual"} Pro activado para ${reqItem.userEmail || reqItem.userId}!`,
        "success"
      );
      if (isDemo && onDemoActivated) {
        onDemoActivated();
      }
      await cargarTodo();
    } catch (err) {
      console.error("Error aprobando solicitud:", err);
      showToast(`No se pudo activar: ${err.message}`, "error");
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (reqItem) => {
    setProcessingId(reqItem.id);
    try {
      await rejectPaymentRequestAdmin(reqItem.id, user?.uid || "admin", isDemo);
      showToast("Solicitud marcada como rechazada.", "info");
      await cargarTodo();
    } catch (err) {
      showToast(`No se pudo rechazar: ${err.message}`, "error");
    } finally {
      setProcessingId(null);
    }
  };

  const handleManualActivate = async (e) => {
    e.preventDefault();
    if (!manualUid.trim()) {
      showToast("Ingresa el ID de usuario (UID) para activar Pro.", "warning");
      return;
    }
    setActivatingManual(true);
    try {
      await activateUserProManualAdmin(manualUid, manualPlan, user?.uid || "admin", isDemo);
      showToast(`Plan ${manualPlan === "annual" ? "Anual (365 días)" : "Mensual (30 días)"} activado manualmente.`, "success");
      setManualUid("");
      if (isDemo && onDemoActivated) {
        onDemoActivated();
      }
    } catch (err) {
      showToast(`Error en activación manual: ${err.message}`, "error");
    } finally {
      setActivatingManual(false);
    }
  };

  if (!isAuthorizedAdmin) {
    return null;
  }

  return (
    <div className="p-3 p-md-4 rounded-4 border bg-card mb-3">
      <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap">
        <div className="d-flex align-items-center gap-2">
          <div
            className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
            style={{ width: "36px", height: "36px", backgroundColor: "rgba(0, 158, 227, 0.14)", color: "#009ee3" }}
          >
            <i className="bi bi-credit-card-2-back-fill fs-5"></i>
          </div>
          <div>
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <strong className="small text-dark">Cobros FinTrack Pro (Mercado Pago Directo)</strong>
              <span className={`badge rounded-pill ${configuredLinksCount > 0 ? "bg-primary text-white" : "bg-secondary bg-opacity-25 text-secondary"}`} style={{ fontSize: "0.68rem" }}>
                {configuredLinksCount} / 2 links
              </span>
              {pendingRequests.length > 0 && (
                <span className="badge rounded-pill bg-warning text-dark" style={{ fontSize: "0.68rem" }}>
                  {pendingRequests.length} {pendingRequests.length === 1 ? "pago pendiente" : "pagos pendientes"}
                </span>
              )}
            </div>
            <span className="small text-muted d-block" style={{ fontSize: "0.75rem" }}>
              Cobra sin plan Blaze: configura tus links de Mercado Pago y activa usuarios Pro con 1 clic.
            </span>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-sm btn-outline-primary rounded-pill px-3 fw-semibold"
          onClick={() => setExpanded((prev) => !prev)}
        >
          <i className={`bi ${expanded ? "bi-chevron-up" : "bi-gear-fill"} me-1`}></i>
          {expanded ? "Ocultar" : "Administrar"}
        </button>
      </div>

      {expanded && (
        <div className="mt-3 pt-3 border-top">
          <div className="btn-group btn-group-sm w-100 mb-3" role="group">
            <button
              type="button"
              className={`btn fw-semibold ${activeTab === "links" ? "btn-primary" : "btn-outline-secondary"}`}
              onClick={() => setActiveTab("links")}
            >
              <i className="bi bi-link-45deg me-1"></i> Links de Mercado Pago
            </button>
            <button
              type="button"
              className={`btn fw-semibold ${activeTab === "requests" ? "btn-primary" : "btn-outline-secondary"}`}
              onClick={() => {
                setActiveTab("requests");
                cargarTodo();
              }}
            >
              <i className="bi bi-patch-check me-1"></i> Activar Pagos ({pendingRequests.length})
            </button>
          </div>

          {activeTab === "links" && (
            <form onSubmit={handleSaveConfig} className="d-flex flex-column gap-3">
              <div className="p-2 p-sm-3 rounded-3 border bg-card-alt">
                <label htmlFor="mp-monthly-link" className="form-label small fw-bold text-dark mb-1 d-flex justify-content-between">
                  <span>Link Plan Mensual ($3.900 ARS)</span>
                  <span className={`badge rounded-pill ${isValidPaymentUrl(monthlyLink) ? "bg-success bg-opacity-10 text-success" : "bg-secondary bg-opacity-10 text-muted"}`} style={{ fontSize: "0.68rem" }}>
                    {isValidPaymentUrl(monthlyLink) ? "Configurado" : "Sin link"}
                  </span>
                </label>
                <input
                  id="mp-monthly-link"
                  type="url"
                  className={`form-control form-control-sm ${monthlyLink.trim() && !isValidPaymentUrl(monthlyLink) ? "is-invalid" : ""}`}
                  placeholder="https://mpago.la/... o link de suscripción mensual"
                  value={monthlyLink}
                  onChange={(e) => setMonthlyLink(e.target.value)}
                  disabled={savingConfig}
                />
                <div className="text-muted mt-1" style={{ fontSize: "0.72rem" }}>
                  App Mercado Pago → Cobrar con link de pago (o Suscripciones) → Monto $3.900 → Copiar link.
                </div>
              </div>

              <div className="p-2 p-sm-3 rounded-3 border bg-card-alt">
                <label htmlFor="mp-annual-link" className="form-label small fw-bold text-dark mb-1 d-flex justify-content-between">
                  <span>Link Plan Anual ($32.000 ARS)</span>
                  <span className={`badge rounded-pill ${isValidPaymentUrl(annualLink) ? "bg-success bg-opacity-10 text-success" : "bg-secondary bg-opacity-10 text-muted"}`} style={{ fontSize: "0.68rem" }}>
                    {isValidPaymentUrl(annualLink) ? "Configurado" : "Sin link"}
                  </span>
                </label>
                <input
                  id="mp-annual-link"
                  type="url"
                  className={`form-control form-control-sm ${annualLink.trim() && !isValidPaymentUrl(annualLink) ? "is-invalid" : ""}`}
                  placeholder="https://mpago.la/... o link de plan anual"
                  value={annualLink}
                  onChange={(e) => setAnnualLink(e.target.value)}
                  disabled={savingConfig}
                />
                <div className="text-muted mt-1" style={{ fontSize: "0.72rem" }}>
                  App Mercado Pago → Cobrar con link de pago → Monto $32.000 → Copiar link.
                </div>
              </div>

              <div className="row g-2">
                <div className="col-12 col-sm-6">
                  <label htmlFor="mp-whatsapp" className="form-label small fw-bold text-dark mb-1">
                    WhatsApp para comprobantes (opcional)
                  </label>
                  <input
                    id="mp-whatsapp"
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="Ej. 5491122334455"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    disabled={savingConfig}
                  />
                  <div className="text-muted mt-1" style={{ fontSize: "0.7rem" }}>
                    Solo números con código de país (sin + ni espacios).
                  </div>
                </div>
                <div className="col-12 col-sm-6">
                  <label htmlFor="mp-email" className="form-label small fw-bold text-dark mb-1">
                    Email para comprobantes
                  </label>
                  <input
                    id="mp-email"
                    type="email"
                    className="form-control form-control-sm"
                    placeholder="tu-correo@gmail.com"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    disabled={savingConfig}
                  />
                </div>
              </div>

              <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
                <span className="text-muted" style={{ fontSize: "0.72rem" }}>
                  Sesión: <strong>{getUserEmail(user) || (isUserAdmin(null, user) ? "Admin verificado (sin correo en token)" : "sin correo")}</strong>
                  {user?.uid && (
                    <span className="ms-2">
                      • UID: <code className="user-select-all">{user.uid}</code>
                    </span>
                  )}
                </span>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm rounded-pill px-4 fw-semibold shadow-sm"
                  disabled={savingConfig}
                >
                  {savingConfig ? "Guardando..." : "Guardar Links de Cobro"}
                </button>
              </div>
            </form>
          )}

          {activeTab === "requests" && (
            <div className="d-flex flex-column gap-3">
              {loadingRequests ? (
                <div className="text-center py-3 text-muted small">
                  <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                  Buscando solicitudes de pago...
                </div>
              ) : requests.length === 0 ? (
                <div className="text-center py-3 text-muted small border rounded-3 bg-card-alt">
                  <i className="bi bi-inbox fs-4 d-block mb-1 opacity-50"></i>
                  Todavía no hay solicitudes de activación pendientes.
                </div>
              ) : (
                <div className="d-flex flex-column gap-2">
                  {requests.slice(0, 15).map((req) => {
                    const isPending = req.status === "pending";
                    return (
                      <div key={req.id} className="p-2 p-sm-3 rounded-3 border bg-card-alt d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-2">
                        <div>
                          <div className="d-flex align-items-center gap-2 flex-wrap">
                            <strong className="small text-dark">{req.userEmail || req.userId}</strong>
                            <span className={`badge rounded-pill ${req.planType === "annual" ? "bg-success bg-opacity-10 text-success" : "bg-primary bg-opacity-10 text-primary"}`} style={{ fontSize: "0.68rem" }}>
                              {req.planType === "annual" ? "Anual ($32.000)" : "Mensual ($3.900)"}
                            </span>
                            <span className={`badge rounded-pill ${isPending ? "bg-warning text-dark" : (req.status === "approved" ? "bg-success text-white" : "bg-danger text-white")}`} style={{ fontSize: "0.66rem" }}>
                              {isPending ? "Pendiente" : (req.status === "approved" ? "Aprobado" : "Rechazado")}
                            </span>
                          </div>
                          {req.referenceNote && (
                            <div className="small text-muted mt-1" style={{ fontSize: "0.74rem" }}>
                              Comprobante / Nota: <strong>{req.referenceNote}</strong>
                            </div>
                          )}
                          <div className="text-muted" style={{ fontSize: "0.7rem" }}>
                            UID: {req.userId}
                          </div>
                        </div>

                        {isPending && (
                          <div className="d-flex align-items-center gap-2 flex-shrink-0">
                            <button
                              type="button"
                              className="btn btn-success btn-sm rounded-pill px-3 fw-semibold"
                              onClick={() => handleApprove(req)}
                              disabled={processingId === req.id}
                            >
                              <i className="bi bi-check2-circle me-1"></i>
                              Activar Pro
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline-danger btn-sm rounded-pill px-2"
                              onClick={() => handleReject(req)}
                              disabled={processingId === req.id}
                              title="Rechazar solicitud"
                            >
                              <i className="bi bi-x-lg"></i>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <form onSubmit={handleManualActivate} className="p-2 p-sm-3 rounded-3 border bg-card-alt">
                <div className="small fw-bold text-dark mb-2">
                  <i className="bi bi-lightning-charge-fill text-warning me-1"></i>
                  Activación rápida manual (por ID de usuario)
                </div>
                <div className="row g-2 align-items-center">
                  <div className="col-12 col-sm-5">
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="Pega el UID del usuario..."
                      value={manualUid}
                      onChange={(e) => setManualUid(e.target.value)}
                      disabled={activatingManual}
                    />
                  </div>
                  <div className="col-6 col-sm-4">
                    <select
                      className="form-select form-select-sm"
                      value={manualPlan}
                      onChange={(e) => setManualPlan(e.target.value)}
                      disabled={activatingManual}
                    >
                      <option value="monthly">Mensual (30 días)</option>
                      <option value="annual">Anual (365 días)</option>
                    </select>
                  </div>
                  <div className="col-6 col-sm-3">
                    <button
                      type="submit"
                      className="btn btn-success btn-sm w-100 rounded-pill fw-semibold"
                      disabled={activatingManual}
                    >
                      {activatingManual ? "..." : "Activar"}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
