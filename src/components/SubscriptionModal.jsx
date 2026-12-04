import React, { useState, useEffect } from "react";
import { useSubscription } from "../context/SubscriptionContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useFocusTrap } from "../hooks/useFocusTrap";
import {
  loadBillingConfig,
  getCachedBillingConfig,
  submitPaymentRequest,
  getUserPendingRequests,
  buildWhatsappProofUrl,
  buildEmailProofUrl,
  cancelSubscriptionAutoRenew
} from "../services/subscriptionService";
import BillingAdminPanel from "./BillingAdminPanel";
import AffiliateAdminPanel from "./AffiliateAdminPanel";
import FinTrackLogo from "./FinTrackLogo";
import { isUserAdmin } from "../services/dbService";

export default function SubscriptionModal() {
  const { 
    subscription, 
    isSubscriptionModalOpen, 
    closeSubscriptionModal,
    changeDemoSubscriptionMode
  } = useSubscription();
  const { user, isDemo } = useAuth();
  const { showToast } = useToast();

  const [billingCycle, setBillingCycle] = useState("annual");
  const [selectedPlan, setSelectedPlan] = useState("annual");
  const [isProcessing, setIsProcessing] = useState(false);
  const [billingConfig, setBillingConfig] = useState(() => getCachedBillingConfig(isDemo));
  const [checkoutStepPlan, setCheckoutStepPlan] = useState(null);
  const [referenceNote, setReferenceNote] = useState("");
  const [submittingProof, setSubmittingProof] = useState(false);
  const [pendingUserRequests, setPendingUserRequests] = useState([]);
  const modalRef = useFocusTrap(isSubscriptionModalOpen);

  useEffect(() => {
    if (!isSubscriptionModalOpen) return;
    let mounted = true;

    const refreshBilling = async () => {
      const cfg = await loadBillingConfig(isDemo, false);
      if (mounted) setBillingConfig(cfg);
      if (user?.uid) {
        const pending = await getUserPendingRequests(user.uid, isDemo);
        if (mounted) setPendingUserRequests(pending);
      }
    };

    refreshBilling();

    const handleBillingUpdated = (e) => {
      if (mounted && e?.detail) setBillingConfig(e.detail);
    };
    window.addEventListener("fintrack:billingUpdated", handleBillingUpdated);

    return () => {
      mounted = false;
      window.removeEventListener("fintrack:billingUpdated", handleBillingUpdated);
    };
  }, [isSubscriptionModalOpen, isDemo, user?.uid]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && isSubscriptionModalOpen) {
        closeSubscriptionModal();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSubscriptionModalOpen, closeSubscriptionModal]);

  if (!isSubscriptionModalOpen) return null;

  const handleCheckout = async (planKey) => {
    setSelectedPlan(planKey);
    const link = planKey === "annual" ? billingConfig?.annualLink : billingConfig?.monthlyLink;

    if (!user && !isDemo) {
      showToast("Debes iniciar sesión para suscribirte", "warning");
      return;
    }

    if (link) {
      window.open(link, "_blank", "noopener,noreferrer");
      setCheckoutStepPlan(planKey);
      showToast("Se abrió Mercado Pago en una nueva pestaña. Al finalizar, confirma tu pago aquí.", "info");
      return;
    }

    setCheckoutStepPlan(planKey);
    if (isDemo) {
      showToast("Modo Demo: prueba enviar una solicitud de activación o configura un link en Cobros FinTrack Pro.", "info");
    } else {
      showToast("Envía tu comprobante o solicita el link de Mercado Pago para activar FinTrack Pro.", "info");
    }
  };

  const handleConfirmPaymentRequest = async (e) => {
    e.preventDefault();
    if (!checkoutStepPlan) return;
    setSubmittingProof(true);
    try {
      const created = await submitPaymentRequest({
        userId: user?.uid || "demo_user",
        userEmail: user?.email || (isDemo ? "demo@fintrack.app" : ""),
        userName: user?.displayName || "",
        planType: checkoutStepPlan,
        referenceNote
      }, isDemo);

      setPendingUserRequests((prev) => [created, ...prev]);
      setReferenceNote("");
      setCheckoutStepPlan(null);
      showToast(
        isDemo
          ? "Solicitud registrada en Modo Demo. Puedes aprobarla ahora desde el panel 'Cobros FinTrack Pro' arriba."
          : "¡Solicitud enviada! Apenas verifiquemos tu pago en Mercado Pago, tu Plan Pro se activará automáticamente.",
        "success"
      );
    } catch (err) {
      console.error("Error enviando solicitud de pago:", err);
      showToast(`No se pudo enviar la solicitud: ${err.message}`, "error");
    } finally {
      setSubmittingProof(false);
    }
  };

  const handleCancelAutoRenew = async () => {
    if (isDemo) {
      changeDemoSubscriptionMode("trial_45");
      showToast("Cancelación de renovación simulada. Tu cuenta volvió al periodo de prueba en Modo Demo.", "info");
      return;
    }

    if (!user) return;
    setIsProcessing(true);
    try {
      const res = await cancelSubscriptionAutoRenew(user.uid);
      showToast(res.message || "Renovación automática cancelada.", "info");
    } catch (err) {
      showToast(err.message || "Error al solicitar cancelación.", "warning");
    } finally {
      setIsProcessing(false);
    }
  };

  const isExpired = subscription?.isExpired;
  const hasAds = subscription?.hasAds;
  const isFreeAds = subscription?.status === "free_ads" || hasAds;
  const isTrial = subscription?.status === "trial";
  const isActive = subscription?.status === "active";
  const daysLeft = subscription?.daysLeft ?? 60;
  const percentUsed = subscription?.percentUsed ?? 0;

  return (
    <div 
      ref={modalRef}
      className="modal fade show d-block" 
      tabIndex="-1" 
      role="dialog" 
      aria-modal="true"
      aria-labelledby="subscription-modal-title"
      style={{ 
        position: "fixed", 
        top: 0, 
        left: 0, 
        right: 0, 
        bottom: 0, 
        width: "100vw", 
        height: "100vh", 
        zIndex: 2000, 
        backgroundColor: "rgba(15, 23, 42, 0.75)", 
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
        overflowY: "auto"
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeSubscriptionModal();
      }}
    >
      <div className="modal-dialog modal-dialog-centered modal-lg my-4" style={{ maxWidth: "800px" }}>
        <div 
          className="modal-content border-0 rounded-4 shadow-lg p-4 p-md-5 position-relative"
          style={{ 
            backgroundColor: "var(--bg-card)",
            color: "var(--text-main)"
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="btn-close position-absolute top-0 end-0 m-3 m-md-4"
            onClick={closeSubscriptionModal}
            aria-label="Cerrar ventana"
          ></button>

        <div className="text-center mb-4">
          <div className="d-inline-flex align-items-center justify-content-center gap-2 mb-3">
            <FinTrackLogo size={40} showText={true} textClass="fs-3" />
          </div>
          <div className="d-flex justify-content-center mb-2">
            <span className="badge rounded-pill bg-success bg-opacity-10 text-success border border-success border-opacity-25 px-3 py-1 fw-bold" style={{ letterSpacing: "0.08em", fontSize: "0.76rem" }}>
              PLANES Y SUSCRIPCIÓN
            </span>
          </div>
          <h2 className="fw-bold mb-2" id="subscription-modal-title">Tu tranquilidad financiera comienza aquí</h2>
          <p className="text-muted small mx-auto" style={{ maxWidth: "540px" }}>
            Controla cada peso, anticipa vencimientos y visualiza tu patrimonio con análisis inteligentes.
          </p>
        </div>

        <div className={`p-3 rounded-4 mb-4 border ${isFreeAds ? 'subscription-status-expired' : (isActive ? 'subscription-status-active' : 'subscription-status-trial')}`}>
          <div className="d-flex align-items-center justify-content-between mb-2">
            <div className="d-flex align-items-center gap-2">
              <i className={`bi ${isFreeAds ? 'bi-megaphone-fill text-warning' : (isExpired ? 'bi-exclamation-triangle-fill text-danger' : (isActive ? 'bi-patch-check-fill text-success' : 'bi-clock-history text-primary'))} fs-5`}></i>
              <span className="fw-bold small">{subscription?.label || "Estado de Suscripción"}</span>
            </div>
            <span className={`badge rounded-pill ${isFreeAds ? 'bg-secondary text-white' : (isExpired ? 'bg-danger text-white' : (isActive ? 'bg-success text-white' : (daysLeft <= 7 ? 'bg-warning text-dark' : 'bg-primary text-white')))}`}>
              {subscription?.badgeText}
            </span>
          </div>

          {isTrial && (
            <div>
              <div className="d-flex justify-content-between text-muted small mb-1" style={{ fontSize: "0.78rem" }}>
                <span>60 días de prueba gratuita</span>
                <span>{daysLeft} {daysLeft === 1 ? "día restante" : "días restantes"}</span>
              </div>
              <div className="progress subscription-progress" style={{ height: "6px" }}>
                <div 
                  className={`progress-bar rounded-pill ${daysLeft <= 7 ? 'bg-warning' : 'bg-primary'}`} 
                  style={{ width: `${percentUsed}%` }}
                ></div>
              </div>
            </div>
          )}

          {isFreeAds && (
            <p className="small text-muted mb-0 mt-1">
              Estás en el <strong>Plan Gratuito con anuncios</strong>. Puedes continuar registrando tus movimientos y consultando saldos libremente. Suscríbete a FinTrack Pro para navegar 100% sin publicidad y desbloquear el Power BI & Analytics Hub.
            </p>
          )}

          {isExpired && !isFreeAds && (
            <p className="small text-danger mb-0 mt-1">
              Tu periodo de prueba ha expirado. Tus datos continúan seguros y accesibles para consulta o descarga. Activa un plan para habilitar la carga de nuevos movimientos.
            </p>
          )}

          {isActive && (
            <p className="small text-success mb-0 mt-1">
              Tu suscripción está al día. Tienes acceso completo e ilimitado a todas las herramientas profesionales.
            </p>
          )}

          {isDemo && (
            <div className="mt-3 pt-2 border-top d-flex align-items-center justify-content-between flex-wrap gap-2">
              <span className="small text-muted" style={{ fontSize: "0.75rem" }}>
                <i className="bi bi-gear me-1"></i> Simulador de planes (Modo Demo):
              </span>
              <div className="btn-group btn-group-sm">
                <button 
                  className={`btn btn-xs ${daysLeft === 45 && isTrial ? 'btn-primary' : 'btn-outline-secondary'}`}
                  onClick={() => changeDemoSubscriptionMode("trial_45")}
                >
                  45 días
                </button>
                <button 
                  className={`btn btn-xs ${daysLeft === 5 && isTrial ? 'btn-warning' : 'btn-outline-secondary'}`}
                  onClick={() => changeDemoSubscriptionMode("expiring_5")}
                >
                  5 días
                </button>
                <button 
                  className={`btn btn-xs ${isFreeAds ? 'btn-secondary text-white' : 'btn-outline-secondary'}`}
                  onClick={() => changeDemoSubscriptionMode("free_ads")}
                >
                  Gratis (Ads)
                </button>
                <button 
                  className={`btn btn-xs ${isActive ? 'btn-success' : 'btn-outline-secondary'}`}
                  onClick={() => changeDemoSubscriptionMode("active")}
                >
                  Pro Activo
                </button>
              </div>
            </div>
          )}
        </div>

        {!isDemo && subscription?.isAdmin && isUserAdmin(null, user) && (
          <>
            <BillingAdminPanel />
            <AffiliateAdminPanel />
          </>
        )}

        {isActive ? (
          <div>
            <div className="p-4 rounded-4 border bg-card mb-4">
              <div className="d-flex align-items-center justify-content-between mb-3 border-bottom pb-3 flex-wrap gap-2">
                <div>
                  <span className="badge rounded-pill bg-success text-white mb-1">
                    <i className="bi bi-patch-check-fill me-1"></i> {subscription?.isAdmin ? "CUENTA ADMINISTRADOR PRO" : "FINTRACK PRO ACTIVO"}
                  </span>
                  <h4 className="fw-bold mb-0 text-dark">
                    {subscription?.isAdmin ? "Acceso vitalicio ilimitado" : (subscription?.plan === "pro_annual" ? "Plan anual Pro" : "Plan mensual Pro")}
                  </h4>
                </div>
                <div className="text-sm-end">
                  <div className="fs-4 fw-bold text-success">
                    {subscription?.isAdmin ? "Gratis de por vida" : (subscription?.plan === "pro_annual" ? "$32.000 ARS" : "$3.900 ARS")}
                  </div>
                  <span className="small text-muted">
                    {subscription?.isAdmin ? "Permisos de propietario / Admin" : (subscription?.plan === "pro_annual" ? "Facturación anual (-32% OFF)" : "Facturación mensual")}
                  </span>
                </div>
              </div>

              <div className="row g-3 mb-3">
                <div className="col-12 col-sm-6">
                  <div className="p-3 rounded-3 border bg-card-alt">
                    <span className="small text-muted d-block">Estado de la suscripción</span>
                    <strong className="text-success small d-flex align-items-center gap-1 mt-1">
                      <span className="dot dot-dolar-pulse"></span> {subscription?.isAdmin ? "Activa permanente (Sin vencimiento)" : "Activa y al día"}
                    </strong>
                  </div>
                </div>
                <div className="col-12 col-sm-6">
                  <div className="p-3 rounded-3 border bg-card-alt">
                    <span className="small text-muted d-block">Próxima renovación</span>
                    <strong className="text-dark small d-block mt-1">
                      {subscription?.isAdmin ? "Vitalicio (No requiere pagos)" : (subscription?.nextBillingDate 
                        ? new Date(subscription.nextBillingDate).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" })
                        : "Automática con Mercado Pago")}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="border-top pt-3">
                <span className="small text-muted fw-bold d-block mb-2">Herramientas profesionales activas:</span>
                <div className="row g-2 small text-muted">
                  <div className="col-12 col-sm-6 d-flex align-items-center gap-2">
                    <i className="bi bi-check-circle-fill text-success"></i>
                    <span>Carga ilimitada de movimientos y gastos</span>
                  </div>
                  <div className="col-12 col-sm-6 d-flex align-items-center gap-2">
                    <i className="bi bi-check-circle-fill text-success"></i>
                    <span>Multidivisa en tiempo real (ARS, USD, EUR)</span>
                  </div>
                  <div className="col-12 col-sm-6 d-flex align-items-center gap-2">
                    <i className="bi bi-check-circle-fill text-success"></i>
                    <span>Exportación Power BI y Excel Hub</span>
                  </div>
                  <div className="col-12 col-sm-6 d-flex align-items-center gap-2">
                    <i className="bi bi-check-circle-fill text-success"></i>
                    <span>Auditoría de datos y respaldos continuos</span>
                  </div>
                </div>
              </div>
            </div>

            {!subscription?.isAdmin && subscription?.plan !== "pro_annual" && (
              <div className="p-3 rounded-4 border border-warning bg-card mb-4 d-flex align-items-center justify-content-between flex-wrap gap-2">
                <div>
                  <strong className="small d-block text-dark">¿Deseas ahorrar con el plan anual?</strong>
                  <span className="small text-muted">Paga $32.000 al año (equivale a $2.666/mes) y obtén 2 meses gratis.</span>
                </div>
                <button
                  className="btn btn-warning text-dark btn-sm rounded-pill px-3 fw-bold shadow-sm"
                  onClick={() => handleCheckout("annual")}
                  disabled={isProcessing}
                >
                  Mejorar a plan anual
                </button>
              </div>
            )}

            <div className="d-flex justify-content-between align-items-center pt-2 border-top flex-wrap gap-2">
              {!subscription?.isAdmin ? (
                <button
                  type="button"
                  className="btn btn-link text-muted small p-0 text-decoration-none"
                  onClick={handleCancelAutoRenew}
                  disabled={isProcessing}
                >
                  <i className="bi bi-x-circle me-1"></i> Cancelar renovación automática
                </button>
              ) : (
                <span className="small text-muted">
                  <i className="bi bi-shield-lock-fill text-success me-1"></i> Cuenta de Administrador autorizada
                </span>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-sm rounded-pill px-4"
                onClick={closeSubscriptionModal}
              >
                Cerrar
              </button>
            </div>
          </div>
        ) : (
          <>
            {pendingUserRequests.length > 0 && (
              <div className="alert alert-info rounded-4 border d-flex align-items-start gap-2 small mb-4">
                <i className="bi bi-hourglass-split fs-5 text-primary flex-shrink-0"></i>
                <div>
                  <strong className="d-block">Tienes una solicitud de activación Pro en revisión</strong>
                  <span>
                    Plan solicitado: <strong>{pendingUserRequests[0].planType === "annual" ? "Anual ($32.000)" : "Mensual ($3.900)"}</strong>. Apenas confirmemos tu pago en Mercado Pago se activará automáticamente en esta cuenta.
                  </span>
                </div>
              </div>
            )}

            {checkoutStepPlan && (
              <div className="p-3 p-md-4 rounded-4 border border-primary bg-card mb-4 shadow-sm">
                <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
                  <div className="d-flex align-items-center gap-2">
                    <i className="bi bi-check2-square text-primary fs-5"></i>
                    <strong className="small text-dark">
                      Confirmar pago — {checkoutStepPlan === "annual" ? "Plan Anual Pro ($32.000 ARS)" : "Plan Mensual Pro ($3.900 ARS)"}
                    </strong>
                  </div>
                  <button
                    type="button"
                    className="btn-close btn-sm"
                    aria-label="Cerrar confirmación"
                    onClick={() => setCheckoutStepPlan(null)}
                  ></button>
                </div>

                <p className="small text-muted mb-3">
                  {(checkoutStepPlan === "annual" ? billingConfig?.annualLink : billingConfig?.monthlyLink)
                    ? "Una vez completado el pago en Mercado Pago, registra tu confirmación aquí (y opcionalmente envía tu comprobante por WhatsApp o email) para activar tu Plan Pro."
                    : "Envía tu solicitud o contáctanos por WhatsApp/Email para recibir el enlace de pago de Mercado Pago y activar tu Plan Pro."}
                </p>

                <div className="d-flex flex-wrap gap-2 mb-3">
                  {(checkoutStepPlan === "annual" ? billingConfig?.annualLink : billingConfig?.monthlyLink) && (
                    <a
                      href={checkoutStepPlan === "annual" ? billingConfig.annualLink : billingConfig.monthlyLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-primary btn-sm rounded-pill px-3 fw-semibold d-inline-flex align-items-center gap-1"
                    >
                      <i className="bi bi-box-arrow-up-right"></i>
                      <span>Abrir Mercado Pago</span>
                    </a>
                  )}
                  {billingConfig?.whatsapp && (
                    <a
                      href={buildWhatsappProofUrl(billingConfig.whatsapp, {
                        userEmail: user?.email || (isDemo ? "demo@fintrack.app" : ""),
                        userId: user?.uid || "demo",
                        planType: checkoutStepPlan
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-success btn-sm rounded-pill px-3 fw-semibold d-inline-flex align-items-center gap-1"
                    >
                      <i className="bi bi-whatsapp"></i>
                      <span>Enviar comprobante por WhatsApp</span>
                    </a>
                  )}
                  <a
                    href={buildEmailProofUrl(billingConfig?.contactEmail, {
                      userEmail: user?.email || (isDemo ? "demo@fintrack.app" : ""),
                      userId: user?.uid || "demo",
                      planType: checkoutStepPlan
                    })}
                    className="btn btn-outline-secondary btn-sm rounded-pill px-3 fw-semibold d-inline-flex align-items-center gap-1"
                  >
                    <i className="bi bi-envelope"></i>
                    <span>Enviar por Email</span>
                  </a>
                </div>

                <form onSubmit={handleConfirmPaymentRequest} className="d-flex flex-column flex-sm-row gap-2">
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="N° de operación de Mercado Pago o nombre del titular (opcional)"
                    value={referenceNote}
                    onChange={(e) => setReferenceNote(e.target.value)}
                    disabled={submittingProof}
                  />
                  <button
                    type="submit"
                    className="btn btn-success btn-sm rounded-pill px-3 fw-semibold text-nowrap"
                    disabled={submittingProof}
                  >
                    {submittingProof ? "Enviando..." : "Ya pagué — Solicitar Activación"}
                  </button>
                </form>

                {isDemo && (
                  <div className="mt-2 pt-2 border-top d-flex align-items-center justify-content-between flex-wrap gap-2">
                    <span className="small text-muted" style={{ fontSize: "0.74rem" }}>
                      Atajo Modo Demo: también puedes activar Pro al instante.
                    </span>
                    <button
                      type="button"
                      className="btn btn-outline-success btn-sm rounded-pill py-0 px-2"
                      style={{ fontSize: "0.74rem" }}
                      onClick={() => {
                        changeDemoSubscriptionMode("active");
                        setCheckoutStepPlan(null);
                        showToast("Plan Pro simulado activado en Modo Demo.", "success");
                      }}
                    >
                      Simular Pro Activo ahora
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="d-flex justify-content-center mb-4">
              <div className="subscription-billing-switch p-1 rounded-pill d-inline-flex border">
                <button
                  className={`btn btn-sm rounded-pill px-3 py-1 fw-semibold ${billingCycle === "monthly" ? "btn-primary shadow-sm" : "text-muted"}`}
                  onClick={() => setBillingCycle("monthly")}
                  type="button"
                >
                  Facturación mensual
                </button>
                <button
                  className={`btn btn-sm rounded-pill px-3 py-1 fw-semibold position-relative ${billingCycle === "annual" ? "btn-primary shadow-sm" : "text-muted"}`}
                  onClick={() => setBillingCycle("annual")}
                  type="button"
                >
                  Facturación anual
                  <span className="badge rounded-pill bg-warning text-dark ms-1" style={{ fontSize: "0.68rem" }}>
                    -32% OFF
                  </span>
                </button>
              </div>
            </div>

            <div className="row g-3 mb-4">
              <div className="col-12 col-md-6">
                <div 
                  className={`pricing-card p-4 rounded-4 h-100 border position-relative d-flex flex-column ${billingCycle === "monthly" || selectedPlan === "monthly" ? "border-primary active-plan" : ""}`}
                  onClick={() => setSelectedPlan("monthly")}
                >
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <span className="fw-bold text-muted small">PLAN MENSUAL</span>
                    <span className="badge bg-secondary bg-opacity-25 text-secondary rounded-pill small">Flexible</span>
                  </div>
                  <div className="d-flex align-items-baseline gap-1 mb-2">
                    <span className="fs-1 fw-bold">$3.900</span>
                    <span className="text-muted small">ARS / mes</span>
                  </div>
                  <p className="text-muted small mb-4">
                    Máxima libertad mes a mes. Cancela cuando quieras sin contratos ni penalidades.
                  </p>
                  <ul className="list-unstyled d-flex flex-column gap-2 small mb-4 flex-grow-1">
                    <li className="d-flex align-items-center gap-2">
                      <i className="bi bi-check2-circle text-success fs-5"></i>
                      <span>Movimientos y gastos ilimitados</span>
                    </li>
                    <li className="d-flex align-items-center gap-2">
                      <i className="bi bi-check2-circle text-success fs-5"></i>
                      <span>Multidivisa (ARS, USD Blue, Oficial, MEP, EUR)</span>
                    </li>
                    <li className="d-flex align-items-center gap-2">
                      <i className="bi bi-check2-circle text-success fs-5"></i>
                      <span>Alertas y calendario de vencimientos</span>
                    </li>
                    <li className="d-flex align-items-center gap-2">
                      <i className="bi bi-check2-circle text-success fs-5"></i>
                      <span>Exportación a Power BI y Excel Hub</span>
                    </li>
                    <li className="d-flex align-items-center gap-2">
                      <i className="bi bi-check2-circle text-success fs-5"></i>
                      <span>Modo privacidad y bloqueo de pantalla</span>
                    </li>
                  </ul>
                  <button
                    className={`btn w-100 rounded-pill py-2 fw-semibold d-flex align-items-center justify-content-center gap-2 ${selectedPlan === "monthly" ? "btn-primary" : "btn-outline-primary"}`}
                    onClick={() => handleCheckout("monthly")}
                    disabled={isProcessing}
                  >
                    {isProcessing && selectedPlan === "monthly" ? (
                      <>
                        <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                        <span>Procesando...</span>
                      </>
                    ) : (
                      <span>Elegir plan mensual</span>
                    )}
                  </button>
                </div>
              </div>

              <div className="col-12 col-md-6">
                <div 
                  className={`pricing-card p-4 rounded-4 h-100 border position-relative d-flex flex-column popular-plan ${billingCycle === "annual" || selectedPlan === "annual" ? "border-primary active-plan" : ""}`}
                  onClick={() => setSelectedPlan("annual")}
                >
                  <div className="position-absolute top-0 end-0 m-3">
                    <span className="badge rounded-pill bg-warning text-dark fw-bold px-2 py-1 shadow-sm" style={{ fontSize: "0.72rem" }}>
                      MÁS POPULAR • 2 MESES GRATIS
                    </span>
                  </div>
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <span className="fw-bold text-primary small">PLAN ANUAL PRO</span>
                  </div>
                  <div className="d-flex align-items-baseline gap-1 mb-1">
                    <span className="fs-1 fw-bold">$32.000</span>
                    <span className="text-muted small">ARS / año</span>
                  </div>
                  <div className="text-success small fw-semibold mb-2">
                    Equivale a solo $2.666 / mes (Ahorras $14.800)
                  </div>
                  <p className="text-muted small mb-4">
                    El plan favorito para quienes buscan orden patrimonial continuo al mejor costo.
                  </p>
                  <ul className="list-unstyled d-flex flex-column gap-2 small mb-4 flex-grow-1">
                    <li className="d-flex align-items-center gap-2">
                      <i className="bi bi-check2-circle text-success fs-5"></i>
                      <span><strong>Todo lo del Plan mensual</strong></span>
                    </li>
                    <li className="d-flex align-items-center gap-2">
                      <i className="bi bi-check2-circle text-success fs-5"></i>
                      <span>Ahorro asegurado de 2 meses de suscripción</span>
                    </li>
                    <li className="d-flex align-items-center gap-2">
                      <i className="bi bi-check2-circle text-success fs-5"></i>
                      <span>Auditoría de datos y respaldos continuos</span>
                    </li>
                    <li className="d-flex align-items-center gap-2">
                      <i className="bi bi-check2-circle text-success fs-5"></i>
                      <span>Acceso anticipado a nuevas herramientas</span>
                    </li>
                    <li className="d-flex align-items-center gap-2">
                      <i className="bi bi-check2-circle text-success fs-5"></i>
                      <span>Soporte prioritario directo</span>
                    </li>
                  </ul>
                  <button
                    className={`btn w-100 rounded-pill py-2 fw-semibold d-flex align-items-center justify-content-center gap-2 ${selectedPlan === "annual" ? "btn-success" : "btn-outline-success"}`}
                    onClick={() => handleCheckout("annual")}
                    disabled={isProcessing}
                  >
                    {isProcessing && selectedPlan === "annual" ? (
                      <>
                        <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                        <span>Procesando...</span>
                      </>
                    ) : (
                      <span>Comenzar con Plan anual</span>
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="subscription-guarantee p-3 rounded-4 border d-flex flex-wrap align-items-center justify-content-around gap-3 text-center">
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-shield-check text-success fs-4"></i>
                <span className="small text-muted">Pago 100% protegido por Mercado Pago</span>
              </div>
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-x-circle text-primary fs-4"></i>
                <span className="small text-muted">Cancela cuando quieras con 1 clic</span>
              </div>
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-cloud-arrow-down text-info fs-4"></i>
                <span className="small text-muted">Tus datos siempre disponibles para exportar</span>
              </div>
            </div>

            <div className="text-center mt-4">
              <button
                type="button"
                className="btn btn-link text-muted small text-decoration-none"
                onClick={closeSubscriptionModal}
              >
                Continuar usando FinTrack
              </button>
            </div>
          </>
        )}
        </div>
      </div>
    </div>
  );
}
