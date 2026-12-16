import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useBalance } from "../context/BalanceContext";
import { usePrivacy } from "../context/PrivacyContext";
import { useQuickMovement } from "../context/QuickMovementContext";
import { useVencimientos } from "../context/VencimientosContext";
import { usePowerBiExport } from "../context/PowerBiExportContext";
import { useSubscription } from "../context/SubscriptionContext";
import { useSecurity } from "../context/SecurityContext";
import { useCurrency } from "../context/CurrencyContext";
import { getFechaHoy, formatoMoneda, MESES } from "../utils/formatters";
import { resetDemoData, getDemoUltimasTransacciones, getDemoGastos, getDemoResumenAnual } from "../services/demoData";
import { getUltimasTransaccionesUser, getGastosUser, getResumenAnualUser } from "../services/dbService";
import { getCategoriaGasto, getCategoriaIngreso } from "../utils/categories";
import { useToast } from "../context/ToastContext";
import ExpenseCategoryChart from "../components/charts/ExpenseCategoryChart";
import MonthlyComparisonChart from "../components/charts/MonthlyComparisonChart";
import SponsorBanner from "../components/SponsorBanner";
import FinTrackLogo from "../components/FinTrackLogo";
import MonthlyClosingAdviceCard from "../components/MonthlyClosingAdviceCard";

export default function Home() {
  const { user, isDemo, openLoginModal, loginAsDemo } = useAuth();
  const { montoActual, totalAhorros } = useBalance();
  const { isPrivate, togglePrivacy, maskAmount } = usePrivacy();
  const { openQuickModal, movementCounter } = useQuickMovement();
  const { vencimientos, vencidos, totalPendiente, totalVencido, openVencimientosModal } = useVencimientos();
  const { openPowerBiExport } = usePowerBiExport();
  const { subscription, openSubscriptionModal } = useSubscription();
  const { requestConfirmation } = useSecurity();
  const { showToast } = useToast();
  const { monedaPrincipal } = useCurrency();
  const [fecha, setFecha] = useState(getFechaHoy(window.innerWidth < 768));
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  const [isDesktop, setIsDesktop] = useState(() => window.innerWidth >= 992);
  const [mobileChartTab, setMobileChartTab] = useState("gastos");
  const [ultimasTransacciones, setUltimasTransacciones] = useState([]);
  const [gastosMes, setGastosMes] = useState([]);
  const [resumenAnual, setResumenAnual] = useState(null);
  const [loadingRecientes, setLoadingRecientes] = useState(false);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  const mesIdxActual = new Date().getMonth();
  const mesActual = MESES[mesIdxActual];
  const anioActual = new Date().getFullYear();
  const adviceDismissKey = `fintrack_eom_advice_dismissed_${mesActual}_${anioActual}`;
  const [adviceDismissed, setAdviceDismissed] = useState(() => {
    try {
      return localStorage.getItem(`fintrack_eom_advice_dismissed_${MESES[new Date().getMonth()]}_${new Date().getFullYear()}`) === "true";
    } catch {
      return false;
    }
  });

  const handleDismissAdvice = () => {
    setAdviceDismissed(true);
    try {
      localStorage.setItem(adviceDismissKey, "true");
    } catch {
      // Ignorar si localStorage no está disponible
    }
  };

  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      setIsDesktop(window.innerWidth >= 992);
      setFecha(getFechaHoy(mobile));
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    const cargarDashboard = async () => {
      setLoadingRecientes(true);
      setLoadingAnalytics(true);
      try {
        if (isDemo) {
          const recientes = getDemoUltimasTransacciones(5);
          const gastos = getDemoGastos(mesActual, anioActual);
          const anual = getDemoResumenAnual(anioActual);
          if (!cancelled) {
            setUltimasTransacciones(recientes);
            setGastosMes(gastos);
            setResumenAnual(anual);
          }
        } else {
          const [recientes, gastos, anual] = await Promise.all([
            getUltimasTransaccionesUser(user.uid, 5),
            getGastosUser(user.uid, mesActual, anioActual),
            getResumenAnualUser(user.uid, anioActual)
          ]);
          if (!cancelled) {
            setUltimasTransacciones(recientes);
            setGastosMes(gastos);
            setResumenAnual(anual);
          }
        }
      } catch (err) {
        console.error("Error al cargar datos del dashboard:", err);
      } finally {
        if (!cancelled) {
          setLoadingRecientes(false);
          setLoadingAnalytics(false);
        }
      }
    };

    cargarDashboard();
    return () => {
      cancelled = true;
    };
  }, [user, isDemo, movementCounter, mesActual, anioActual]);

  const handleResetDemo = () => {
    requestConfirmation({
      title: "¿Reiniciar Modo Demo?",
      message: "Se restablecerán todos los saldos, gastos, ingresos y ahorros de demostración a sus valores iniciales.",
      impact: "Los datos locales guardados en el navegador durante la prueba se reemplazarán por el escenario inicial.",
      confirmText: "Sí, reiniciar demo",
      danger: true,
      onConfirm: () => {
        resetDemoData();
        showToast("Datos del modo demo restablecidos.", "info");
        if (isDemo) {
          setUltimasTransacciones(getDemoUltimasTransacciones(5));
          setGastosMes(getDemoGastos(mesActual, anioActual));
          setResumenAnual(getDemoResumenAnual(anioActual));
        }
      }
    });
  };

  return (
    <div className="home-page fade-in d-flex flex-column align-items-center justify-content-center flex-grow-1 p-2 p-sm-3">
      {!user ? (
        <div className="principal text-center p-4 p-md-5 rounded-4 shadow-sm border" style={{ maxWidth: "560px", width: "100%" }}>
          <div className="d-flex justify-content-center mb-3">
            <FinTrackLogo size={56} showText={true} textClass="h2" />
          </div>
          <h1 className="h4 fw-bold mb-3">Control financiero simple y eficiente</h1>
          <p className="text-muted mb-4 small">
            Gestiona tus ingresos, gastos diarios y metas de ahorro con balances en tiempo real y estadísticas mensuales organizadas.
          </p>

          <div className="d-flex flex-column flex-sm-row justify-content-center gap-3">
            <button 
              className="btn btn-success btn-lg px-4 shadow-sm d-flex align-items-center justify-content-center gap-2 fw-semibold" 
              type="button" 
              onClick={openLoginModal}
            >
              Iniciar sesión
            </button>
            <button 
              className="btn btn-warning btn-lg px-4 fw-semibold text-white shadow-sm d-flex align-items-center justify-content-center gap-2" 
              type="button" 
              onClick={loginAsDemo}
            >
              Probar Modo demo
            </button>
          </div>
        </div>
      ) : (
        <div className="w-100" style={{ maxWidth: "1020px" }}>
          {subscription?.isExpired && (
            <div className="alert alert-warning border-0 rounded-4 shadow-sm mb-3 mb-md-4 d-flex align-items-center justify-content-between flex-wrap gap-2 p-2 p-sm-3">
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-shield-exclamation text-warning fs-4 fs-md-3"></i>
                <div>
                  <div className="fw-bold small text-dark">Modo Solo Lectura Activo</div>
                  <div className="small text-muted d-none d-sm-block">
                    Tu periodo de prueba de 60 días ha concluido. Tus datos y reportes continúan seguros y accesibles.
                  </div>
                </div>
              </div>
              <button 
                className="btn btn-warning text-dark btn-sm rounded-pill px-3 fw-bold shadow-sm"
                onClick={openSubscriptionModal}
              >
                <i className="bi bi-stars me-1"></i> Activar Pro
              </button>
            </div>
          )}

          {subscription?.status === "trial" && subscription?.daysLeft <= 7 && subscription?.daysLeft > 0 && (
            <div className="alert alert-warning border-0 rounded-4 shadow-sm mb-3 mb-md-4 d-flex align-items-center justify-content-between flex-wrap gap-2 p-2 p-sm-3">
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-hourglass-split text-warning fs-4 fs-md-3"></i>
                <div>
                  <div className="fw-bold small text-dark">
                    Prueba finaliza en {subscription.daysLeft} {subscription.daysLeft === 1 ? "día" : "días"}
                  </div>
                  <div className="small text-muted d-none d-sm-block">
                    Elige tu plan para continuar sin interrupciones cuando terminen tus 60 días de prueba.
                  </div>
                </div>
              </div>
              <button 
                className="btn btn-warning text-dark btn-sm rounded-pill px-3 fw-bold shadow-sm"
                onClick={openSubscriptionModal}
              >
                <i className="bi bi-stars me-1"></i> Ver Planes
              </button>
            </div>
          )}

          <div className="d-flex align-items-center justify-content-between gap-2 mb-3 mb-md-4">
            <div className="min-width-0">
              <h1 className="h4 fw-bold text-dark mb-0 mb-md-1 text-truncate">
                {user?.displayName ? `Hola, ${user.displayName.split(" ")[0]}` : (
                  user?.email ? (() => {
                    const raw = user.email.split("@")[0].split(".")[0].replace(/[0-9]/g, "");
                    return raw ? `Hola, ${raw.charAt(0).toUpperCase() + raw.slice(1)}` : "Panel Financiero";
                  })() : (isDemo ? "Hola, Daniela" : "Panel Financiero")
                )}
              </h1>
              <p className="text-muted small mb-0 d-none d-md-block">Resumen de tus saldos y actividad mensual</p>
            </div>
            <div className="d-flex align-items-center gap-2 flex-shrink-0">
              <Link 
                to="/calendario" 
                className="btn btn-sm btn-primary rounded-pill px-3 shadow-sm d-none d-md-flex align-items-center gap-1 fw-semibold"
                title="Abrir vista de calendario financiero"
              >
                <i className="bi bi-calendar3"></i>
                <span>Calendario</span>
              </Link>
              <div 
                className="badge shadow-sm border px-2 px-md-3 py-2 fw-medium rounded-pill d-flex align-items-center gap-1" 
                style={{ backgroundColor: "var(--bg-card)", color: "var(--text-main)", borderColor: "var(--border-subtle)" }}
              >
                <i className="bi bi-calendar-check text-muted"></i>
                <span>{fecha}</span>
              </div>
            </div>
          </div>

          {isDemo && (
            <div className="alert bg-warning bg-opacity-10 border border-warning text-dark d-flex align-items-center justify-content-between gap-2 p-2 p-md-3 rounded-3 mb-3 mb-md-4 shadow-sm">
              <div className="d-flex align-items-center gap-2 min-width-0">
                <i className="bi bi-info-circle-fill text-warning fs-5 flex-shrink-0"></i>
                <span className="small text-truncate">
                  <strong>Modo Demo</strong>
                  <span className="d-none d-sm-inline"> (los cambios se guardan localmente)</span>
                </span>
              </div>
              <button 
                type="button" 
                className="btn btn-sm btn-outline-dark flex-shrink-0"
                onClick={handleResetDemo}
              >
                <i className="bi bi-arrow-counterclockwise me-1"></i> Reiniciar
              </button>
            </div>
          )}

          <div className="row g-2 g-md-3 mb-3 mb-md-4">
            <div className="col-6">
              <div className="hero-balance-card hero-saldo p-3 p-md-4 rounded-4 shadow-sm h-100">
                <div className="d-flex align-items-center justify-content-between mb-1 mb-md-2">
                  <div className="kpi-title text-success mb-0">Saldo Disponible</div>
                  <button 
                    type="button" 
                    className="btn btn-sm btn-link text-muted p-0 text-decoration-none"
                    onClick={togglePrivacy}
                    title={isPrivate ? "Mostrar saldos" : "Ocultar saldos"}
                    aria-label={isPrivate ? "Mostrar saldos (Modo Privacidad activo)" : "Ocultar saldos (Modo Privacidad desactivado)"}
                  >
                    <i className={`bi ${isPrivate ? "bi-eye-slash-fill text-warning" : "bi-eye"}`}></i>
                  </button>
                </div>
                <div className={`kpi-amount tabular-nums mb-0 mb-md-2 ${isPrivate ? "privacy-masked" : ""}`}>
                  {maskAmount(formatoMoneda(montoActual))}
                </div>
                <div className="d-none d-sm-flex align-items-center gap-2">
                  <span className="dot dot-green"></span>
                  <span className="text-muted small">Actualizado en tiempo real</span>
                </div>
              </div>
            </div>

            <div className="col-6">
              <div className="hero-balance-card hero-ahorro p-3 p-md-4 rounded-4 shadow-sm h-100">
                <div className="d-flex align-items-center justify-content-between mb-1 mb-md-2">
                  <div className="kpi-title text-warning mb-0">Total Ahorrado</div>
                  <button 
                    type="button" 
                    className="btn btn-sm btn-link text-muted p-0 text-decoration-none"
                    onClick={togglePrivacy}
                    title={isPrivate ? "Mostrar saldos" : "Ocultar saldos"}
                    aria-label={isPrivate ? "Mostrar saldos (Modo Privacidad activo)" : "Ocultar saldos (Modo Privacidad desactivado)"}
                  >
                    <i className={`bi ${isPrivate ? "bi-eye-slash-fill text-warning" : "bi-eye"}`}></i>
                  </button>
                </div>
                <div className={`kpi-amount tabular-nums mb-0 mb-md-2 ${isPrivate ? "privacy-masked" : ""}`}>
                  {maskAmount(formatoMoneda(totalAhorros))}
                </div>
                <div className="d-none d-sm-flex align-items-center gap-2">
                  <span className="dot dot-amber"></span>
                  <span className="text-muted small">Fondo acumulado en ARS</span>
                </div>
              </div>
            </div>
          </div>

          <div className="row g-2 mb-3 d-md-none">
            <div className="col-3">
              <button
                type="button"
                className="mobile-quick-action-btn w-100"
                onClick={() => openQuickModal("gasto")}
              >
                <span className="mobile-quick-action-icon bg-danger bg-opacity-10 text-danger">
                  <i className="bi bi-dash-circle-fill"></i>
                </span>
                <span>Gasto</span>
              </button>
            </div>
            <div className="col-3">
              <button
                type="button"
                className="mobile-quick-action-btn w-100"
                onClick={() => openQuickModal("ingreso")}
              >
                <span className="mobile-quick-action-icon bg-success bg-opacity-10 text-success">
                  <i className="bi bi-plus-circle-fill"></i>
                </span>
                <span>Ingreso</span>
              </button>
            </div>
            <div className="col-3">
              <Link to="/ahorros" className="mobile-quick-action-btn w-100 text-decoration-none">
                <span className="mobile-quick-action-icon bg-warning bg-opacity-10 text-warning">
                  <i className="bi bi-piggy-bank-fill"></i>
                </span>
                <span>Ahorrar</span>
              </Link>
            </div>
            <div className="col-3">
              <Link to="/calendario" className="mobile-quick-action-btn w-100 text-decoration-none">
                <span className="mobile-quick-action-icon bg-primary bg-opacity-10 text-primary">
                  <i className="bi bi-calendar3"></i>
                </span>
                <span>Agenda</span>
              </Link>
            </div>
          </div>

          {vencimientos.length > 0 && (
            <div 
              className={`p-3 p-md-4 rounded-4 border shadow-sm mb-3 mb-md-4 d-flex align-items-center justify-content-between gap-2 gap-md-3 ${vencidos.length > 0 ? 'border-danger' : 'border-warning'}`}
              style={{ 
                backgroundColor: vencidos.length > 0 ? "var(--badge-danger-bg)" : "var(--badge-warning-bg)",
                borderColor: vencidos.length > 0 ? "var(--badge-danger-border)" : "var(--badge-warning-border)"
              }}
            >
              <div className="d-flex align-items-center gap-2 gap-md-3 min-width-0">
                <div 
                  className="rounded-circle d-none d-sm-flex align-items-center justify-content-center flex-shrink-0"
                  style={{ 
                    width: "42px", 
                    height: "42px", 
                    backgroundColor: vencidos.length > 0 ? "#ef4444" : "#f59e0b", 
                    color: "#ffffff" 
                  }}
                >
                  <i className={`bi ${vencidos.length > 0 ? "bi-exclamation-triangle-fill" : "bi-clock-history"} fs-5`}></i>
                </div>
                <div className="min-width-0">
                  <div className="d-flex align-items-center gap-2 mb-1 flex-wrap">
                    <h2 className="h6 fw-bold mb-0 text-dark small">
                      {vencidos.length > 0 ? "Pagos vencidos" : "Próximos vencimientos"}
                    </h2>
                    <span className={`badge rounded-pill ${vencidos.length > 0 ? 'bg-danger text-white' : 'bg-warning text-dark'}`} style={{ fontSize: "0.7rem" }}>
                      {vencimientos.length} {vencimientos.length === 1 ? 'pendiente' : 'pendientes'}
                    </span>
                  </div>
                  <p className="small text-muted mb-0 text-truncate">
                    {vencidos.length > 0 
                      ? `${maskAmount(formatoMoneda(totalVencido))} vencido.`
                      : `${maskAmount(formatoMoneda(totalPendiente))} por pagar este mes.`}
                    <span className="d-none d-md-inline">
                      {vencidos.length > 0 ? " Evita recargos e interrupción de servicios." : " Mantén tus cuentas al día."}
                    </span>
                  </p>
                </div>
              </div>

              <div className="d-flex align-items-center flex-shrink-0">
                <button 
                  type="button" 
                  className="btn btn-sm btn-dark rounded-pill px-3 fw-semibold shadow-sm text-nowrap"
                  onClick={openVencimientosModal}
                >
                  <i className="bi bi-eye me-1"></i>
                  <span className="d-none d-sm-inline">Ver Pagos ({vencimientos.length})</span>
                  <span className="d-sm-none">Ver ({vencimientos.length})</span>
                </button>
              </div>
            </div>
          )}

          {!loadingAnalytics && (
            <MonthlyClosingAdviceCard
              mesActual={mesActual}
              anioActual={anioActual}
              mesIdx={mesIdxActual}
              gastosMes={gastosMes}
              resumenAnual={resumenAnual}
              monedaPrincipal={monedaPrincipal || "ARS"}
              isPrivate={isPrivate}
              maskAmount={maskAmount}
              dismissed={adviceDismissed}
              onDismiss={handleDismissAdvice}
              onOpenQuickAhorro={() => openQuickModal("ahorro")}
              onOpenVencimientos={openVencimientosModal}
            />
          )}

          {!isDesktop && (
            <div className="mobile-chart-tabs d-flex p-1 rounded-pill border mb-2" role="tablist" aria-label="Selector de gráfico">
              <button
                id="mobile-tab-gastos"
                type="button"
                role="tab"
                aria-selected={mobileChartTab === "gastos"}
                aria-controls="home-chart-panel-gastos"
                className={`btn btn-sm flex-fill rounded-pill fw-semibold ${mobileChartTab === "gastos" ? "mobile-chart-tab-active" : "text-muted"}`}
                onClick={() => setMobileChartTab("gastos")}
              >
                <i className="bi bi-pie-chart text-danger me-1" aria-hidden="true"></i> Gastos ({mesActual})
              </button>
              <button
                id="mobile-tab-evolucion"
                type="button"
                role="tab"
                aria-selected={mobileChartTab === "evolucion"}
                aria-controls="home-chart-panel-evolucion"
                className={`btn btn-sm flex-fill rounded-pill fw-semibold ${mobileChartTab === "evolucion" ? "mobile-chart-tab-active" : "text-muted"}`}
                onClick={() => setMobileChartTab("evolucion")}
              >
                <i className="bi bi-bar-chart-line text-success me-1" aria-hidden="true"></i> Evolución {anioActual}
              </button>
            </div>
          )}

          <div className="row g-3 mb-3 mb-md-4">
            {(isDesktop || mobileChartTab === "gastos") && (
              <div
                id="home-chart-panel-gastos"
                role={!isDesktop ? "tabpanel" : undefined}
                aria-labelledby={!isDesktop ? "mobile-tab-gastos" : undefined}
                className="col-12 col-lg-5"
              >
                <div className="principal p-3 p-md-4 rounded-4 shadow-sm border h-100 d-flex flex-column">
                  <div className="d-flex align-items-center justify-content-between mb-2 mb-md-3 border-bottom pb-2">
                    <h2 className="h6 text-muted text-uppercase fw-bold mb-0 tracking-wider d-flex align-items-center gap-2">
                      <i className="bi bi-pie-chart text-danger" aria-hidden="true"></i> Gastos de {mesActual}
                    </h2>
                    <Link to="/gastos/consultar" className="small text-decoration-none fw-semibold text-primary">
                      Detalle <i className="bi bi-arrow-right" aria-hidden="true"></i>
                    </Link>
                  </div>

                  <div
                    className={`flex-grow-1 d-flex align-items-center justify-content-center ${isPrivate ? "privacy-blur" : ""}`}
                    style={{ minHeight: isDesktop ? "260px" : "215px" }}
                  >
                    {loadingAnalytics ? (
                      <div className="text-center text-muted small py-4">
                        <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                        Cargando gráfico...
                      </div>
                    ) : (
                      <ExpenseCategoryChart gastos={gastosMes} mes={mesActual} anio={anioActual} />
                    )}
                  </div>
                </div>
              </div>
            )}

            {(isDesktop || mobileChartTab === "evolucion") && (
              <div
                id="home-chart-panel-evolucion"
                role={!isDesktop ? "tabpanel" : undefined}
                aria-labelledby={!isDesktop ? "mobile-tab-evolucion" : undefined}
                className="col-12 col-lg-7"
              >
                <div className="principal p-3 p-md-4 rounded-4 shadow-sm border h-100 d-flex flex-column">
                  <div className="d-flex align-items-center justify-content-between mb-2 mb-md-3 border-bottom pb-2">
                    <h2 className="h6 text-muted text-uppercase fw-bold mb-0 tracking-wider d-flex align-items-center gap-2">
                      <i className="bi bi-bar-chart-line text-success" aria-hidden="true"></i> Evolución Mensual — {anioActual}
                    </h2>
                    <Link to="/resumen" className="small text-decoration-none fw-semibold text-primary">
                      Matriz Anual <i className="bi bi-arrow-right" aria-hidden="true"></i>
                    </Link>
                  </div>

                  <div
                    className={`flex-grow-1 ${isPrivate ? "privacy-blur" : ""}`}
                    style={{ minHeight: isDesktop ? "260px" : "215px" }}
                  >
                    {loadingAnalytics ? (
                      <div className="text-center text-muted small py-4">
                        <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                        Cargando comparativa...
                      </div>
                    ) : (
                      <MonthlyComparisonChart 
                        ingresosMensuales={resumenAnual?.ingresosMensuales || []}
                        gastosMensuales={resumenAnual?.gastosMensuales || []}
                        ahorrosMensuales={resumenAnual?.ahorrosMensuales || []}
                        anio={anioActual}
                      />
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <SponsorBanner placement="dashboard" />

          <div className="principal p-3 p-md-4 rounded-4 shadow-sm border mb-3 mb-md-4">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2 mb-md-3 border-bottom pb-2">
              <h2 className="h6 text-muted text-uppercase fw-bold mb-0 tracking-wider d-flex align-items-center gap-2 text-nowrap">
                <i className="bi bi-clock-history text-primary" aria-hidden="true"></i> Últimos Movimientos
              </h2>
              <button 
                type="button" 
                className="btn btn-sm btn-outline-success rounded-pill px-3 fw-semibold shadow-sm text-nowrap flex-shrink-0"
                onClick={() => openQuickModal("gasto")}
              >
                <i className="bi bi-plus-lg me-1"></i> Movimiento
              </button>
            </div>

            {loadingRecientes ? (
              <div className="text-center py-4 text-muted small">
                <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                Cargando movimientos...
              </div>
            ) : ultimasTransacciones.length === 0 ? (
              <div className="d-flex flex-column align-items-center justify-content-center py-4 text-center">
                <i className="bi bi-inbox fs-1 mb-2 opacity-75" style={{ color: "var(--text-muted)" }}></i>
                <p className="small mb-3" style={{ color: "var(--text-muted)" }}>
                  Aún no hay movimientos registrados este mes.
                </p>
                <button 
                  type="button" 
                  className="btn btn-sm btn-success rounded-pill px-3 shadow-sm"
                  onClick={() => openQuickModal("gasto")}
                >
                  Registrar primer movimiento
                </button>
              </div>
            ) : (
              <div className="list-group list-group-flush">
                {(isMobile ? ultimasTransacciones.slice(0, 4) : ultimasTransacciones).map((tx, idx) => {
                  const esIngreso = tx.tipo === "ingreso";
                  const cat = esIngreso ? getCategoriaIngreso(tx.categoria) : getCategoriaGasto(tx.categoria);
                  return (
                    <div 
                      key={tx.id || idx}
                      className="list-group-item d-flex align-items-center justify-content-between gap-2 px-0 py-2 border-bottom"
                      style={{ backgroundColor: "transparent" }}
                    >
                      <div className="d-flex align-items-center gap-2 gap-sm-3 min-width-0">
                        <div 
                          className="rounded-circle d-flex align-items-center justify-content-center shadow-sm flex-shrink-0"
                          style={{ width: isMobile ? "34px" : "38px", height: isMobile ? "34px" : "38px", backgroundColor: cat.bg, color: cat.color }}
                        >
                          <i className={`bi ${cat.icon} fs-6`}></i>
                        </div>
                        <div className="min-width-0">
                          <div className="fw-semibold text-dark small text-truncate">{tx.descripcion}</div>
                          <div className="d-flex align-items-center gap-2 flex-wrap">
                            <span 
                              className="badge px-2 py-0 rounded-pill"
                              style={{ backgroundColor: cat.bg, color: cat.color, border: `1px solid ${cat.border}`, fontSize: "0.7rem" }}
                            >
                              {cat.nombre}
                            </span>
                            <span className="text-muted small" style={{ fontSize: "0.72rem" }}>
                              {isMobile && tx.anio === anioActual ? tx.mes : `${tx.mes} ${tx.anio}`}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className={`fw-bold tabular-nums text-nowrap flex-shrink-0 ${esIngreso ? "text-success" : "text-danger"} ${isPrivate ? "privacy-masked" : ""}`}>
                        {maskAmount(`${esIngreso ? "+" : "-"}${formatoMoneda(tx.monto)}`)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="d-none d-md-flex flex-wrap justify-content-center gap-3 pt-3 mt-2 border-top">
              <Link to="/gastos/consultar" className="btn btn-sm btn-outline-secondary rounded-pill px-3">
                <i className="bi bi-receipt me-1"></i> Ver todos los Gastos
              </Link>
              <Link to="/ingresos/consultar" className="btn btn-sm btn-outline-secondary rounded-pill px-3">
                <i className="bi bi-cash-coin me-1"></i> Ver todos los Ingresos
              </Link>
              <Link to="/ahorros" className="btn btn-sm btn-outline-secondary rounded-pill px-3">
                <i className="bi bi-piggy-bank me-1"></i> Administrar Ahorros
              </Link>
              <button
                type="button"
                className="btn btn-sm btn-accent-pro rounded-pill px-3 fw-semibold d-flex align-items-center gap-1"
                onClick={openPowerBiExport}
              >
                <i className="bi bi-file-earmark-bar-graph-fill text-warning"></i> Power BI Hub
              </button>
            </div>

            <div className="row g-2 pt-3 mt-2 border-top d-md-none">
              <div className="col-6">
                <Link to="/gastos/consultar" className="btn btn-sm btn-outline-secondary rounded-pill w-100">
                  <i className="bi bi-receipt me-1"></i> Gastos
                </Link>
              </div>
              <div className="col-6">
                <Link to="/ingresos/consultar" className="btn btn-sm btn-outline-secondary rounded-pill w-100">
                  <i className="bi bi-cash-coin me-1"></i> Ingresos
                </Link>
              </div>
              <div className="col-6">
                <Link to="/resumen" className="btn btn-sm btn-outline-secondary rounded-pill w-100">
                  <i className="bi bi-bar-chart me-1"></i> Resumen
                </Link>
              </div>
              <div className="col-6">
                <Link to="/ahorros" className="btn btn-sm btn-outline-secondary rounded-pill w-100">
                  <i className="bi bi-piggy-bank me-1"></i> Ahorros
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
