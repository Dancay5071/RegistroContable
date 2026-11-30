import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useBalance } from "../context/BalanceContext";
import { usePrivacy } from "../context/PrivacyContext";
import { useQuickMovement } from "../context/QuickMovementContext";
import { useVencimientos } from "../context/VencimientosContext";
import { usePowerBiExport } from "../context/PowerBiExportContext";
import { useSubscription } from "../context/SubscriptionContext";
import { getFechaHoy, formatoMoneda, MESES } from "../utils/formatters";
import { resetDemoData, getDemoUltimasTransacciones, getDemoGastos, getDemoResumenAnual } from "../services/demoData";
import { getUltimasTransaccionesUser, getGastosUser, getResumenAnualUser } from "../services/dbService";
import { getCategoriaGasto, getCategoriaIngreso } from "../utils/categories";
import { useToast } from "../context/ToastContext";
import ExpenseCategoryChart from "../components/charts/ExpenseCategoryChart";
import MonthlyComparisonChart from "../components/charts/MonthlyComparisonChart";
import SponsorBanner from "../components/SponsorBanner";
import FinTrackLogo from "../components/FinTrackLogo";

export default function Home() {
  const { user, isDemo, openLoginModal, loginAsDemo } = useAuth();
  const { montoActual, totalAhorros } = useBalance();
  const { isPrivate, togglePrivacy, maskAmount } = usePrivacy();
  const { openQuickModal, movementCounter } = useQuickMovement();
  const { vencimientos, vencidos, porVencer, totalPendiente, totalVencido, openVencimientosModal } = useVencimientos();
  const { openPowerBiExport } = usePowerBiExport();
  const { subscription, openSubscriptionModal } = useSubscription();
  const { showToast } = useToast();
  const [fecha, setFecha] = useState(getFechaHoy(window.innerWidth < 768));
  const [ultimasTransacciones, setUltimasTransacciones] = useState([]);
  const [gastosMes, setGastosMes] = useState([]);
  const [resumenAnual, setResumenAnual] = useState(null);
  const [loadingRecientes, setLoadingRecientes] = useState(false);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  const mesActual = MESES[new Date().getMonth()];
  const anioActual = new Date().getFullYear();

  useEffect(() => {
    const handleResize = () => {
      setFecha(getFechaHoy(window.innerWidth < 768));
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (!user) return;

    const cargarDashboard = async () => {
      setLoadingRecientes(true);
      setLoadingAnalytics(true);
      try {
        if (isDemo) {
          const recientes = getDemoUltimasTransacciones(5);
          const gastos = getDemoGastos(mesActual, anioActual);
          const anual = getDemoResumenAnual(anioActual);
          setUltimasTransacciones(recientes);
          setGastosMes(gastos);
          setResumenAnual(anual);
        } else {
          const [recientes, gastos, anual] = await Promise.all([
            getUltimasTransaccionesUser(user.uid, 5),
            getGastosUser(user.uid, mesActual, anioActual),
            getResumenAnualUser(user.uid, anioActual)
          ]);
          setUltimasTransacciones(recientes);
          setGastosMes(gastos);
          setResumenAnual(anual);
        }
      } catch (err) {
        console.error("Error al cargar datos del dashboard:", err);
      } finally {
        setLoadingRecientes(false);
        setLoadingAnalytics(false);
      }
    };

    cargarDashboard();
  }, [user, isDemo, movementCounter, mesActual, anioActual]);

  const handleResetDemo = () => {
    if (window.confirm("¿Deseas reiniciar los datos del Modo Demo a los valores por defecto?")) {
      resetDemoData();
      showToast("Datos del modo demo restablecidos.", "info");
      if (isDemo) {
        setUltimasTransacciones(getDemoUltimasTransacciones(5));
        setGastosMes(getDemoGastos(mesActual, anioActual));
        setResumenAnual(getDemoResumenAnual(anioActual));
      }
    }
  };

  return (
    <div className="home-page fade-in d-flex flex-column align-items-center justify-content-center flex-grow-1 p-2 p-sm-3">
      {!user ? (
        <div className="principal text-center p-4 p-md-5 rounded-4 shadow-sm border" style={{ maxWidth: "560px", width: "100%" }}>
          <div className="d-flex justify-content-center mb-3">
            <FinTrackLogo size={56} showText={true} textClass="h2" />
          </div>
          <h2 className="h4 fw-bold mb-3">Control financiero simple y eficiente</h2>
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
            <div className="alert alert-warning border-0 rounded-4 shadow-sm mb-4 d-flex align-items-center justify-content-between flex-wrap gap-2 p-3">
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-shield-exclamation text-warning fs-3"></i>
                <div>
                  <div className="fw-bold small text-dark">Modo Solo Lectura Activo</div>
                  <div className="small text-muted">
                    Tu periodo de prueba de 60 días ha concluido. Tus datos y reportes continúan seguros y accesibles.
                  </div>
                </div>
              </div>
              <button 
                className="btn btn-warning text-dark btn-sm rounded-pill px-3 fw-bold shadow-sm"
                onClick={openSubscriptionModal}
              >
                <i className="bi bi-stars me-1"></i> Activar FinTrack Pro
              </button>
            </div>
          )}

          {subscription?.status === "trial" && subscription?.daysLeft <= 7 && subscription?.daysLeft > 0 && (
            <div className="alert alert-warning border-0 rounded-4 shadow-sm mb-4 d-flex align-items-center justify-content-between flex-wrap gap-2 p-3">
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-hourglass-split text-warning fs-3"></i>
                <div>
                  <div className="fw-bold small text-dark">Tu prueba gratuita finaliza pronto</div>
                  <div className="small text-muted">
                    Te quedan {subscription.daysLeft} {subscription.daysLeft === 1 ? "día" : "días"} de tus 60 días de prueba. Elige tu plan para continuar sin interrupciones.
                  </div>
                </div>
              </div>
              <button 
                className="btn btn-warning text-dark btn-sm rounded-pill px-3 fw-bold shadow-sm"
                onClick={openSubscriptionModal}
              >
                <i className="bi bi-stars me-1"></i> Ver Planes Pro
              </button>
            </div>
          )}

          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
            <div>
              <h1 className="h4 fw-bold text-dark mb-1">
                {user?.displayName ? `Hola, ${user.displayName.split(" ")[0]}` : (
                  user?.email ? (() => {
                    const raw = user.email.split("@")[0].split(".")[0].replace(/[0-9]/g, "");
                    return raw ? `Hola, ${raw.charAt(0).toUpperCase() + raw.slice(1)}` : "Panel Financiero";
                  })() : (isDemo ? "Hola, Daniela" : "Panel Financiero")
                )}
              </h1>
              <p className="text-muted small mb-0">Resumen de tus saldos y actividad mensual</p>
            </div>
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <Link 
                to="/calendario" 
                className="btn btn-sm btn-primary rounded-pill px-3 shadow-sm d-flex align-items-center gap-1 fw-semibold"
                title="Abrir vista de calendario financiero"
              >
                <i className="bi bi-calendar3"></i>
                <span>Calendario</span>
              </Link>
              <div 
                className="badge shadow-sm border px-3 py-2 fw-medium rounded-pill d-flex align-items-center gap-1" 
                style={{ backgroundColor: "var(--bg-card)", color: "var(--text-main)", borderColor: "var(--border-subtle)" }}
              >
                <i className="bi bi-calendar-check text-muted"></i>
                <span>{fecha}</span>
              </div>
            </div>
          </div>

          {isDemo && (
            <div className="alert bg-warning bg-opacity-10 border border-warning text-dark d-flex align-items-center justify-content-between p-3 rounded-3 mb-4 shadow-sm">
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-info-circle-fill text-warning fs-5"></i>
                <span className="small">Estás explorando en <strong>Modo Demo</strong> (los cambios se guardan localmente).</span>
              </div>
              <button 
                type="button" 
                className="btn btn-sm btn-outline-dark"
                onClick={handleResetDemo}
              >
                <i className="bi bi-arrow-counterclockwise me-1"></i> Reiniciar
              </button>
            </div>
          )}

          <div className="row g-3 mb-4">
            <div className="col-12 col-md-6">
              <div className="hero-balance-card hero-saldo p-4 rounded-4 shadow-sm">
                <div className="d-flex align-items-center justify-content-between mb-2">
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
                <div className={`kpi-amount mb-2 ${isPrivate ? "privacy-masked" : ""}`}>
                  {maskAmount(formatoMoneda(montoActual))}
                </div>
                <div className="d-flex align-items-center gap-2">
                  <span className="dot dot-green"></span>
                  <span className="text-muted small">Actualizado en tiempo real</span>
                </div>
              </div>
            </div>

            <div className="col-12 col-md-6">
              <div className="hero-balance-card hero-ahorro p-4 rounded-4 shadow-sm">
                <div className="d-flex align-items-center justify-content-between mb-2">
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
                <div className={`kpi-amount mb-2 ${isPrivate ? "privacy-masked" : ""}`}>
                  {maskAmount(formatoMoneda(totalAhorros))}
                </div>
                <div className="d-flex align-items-center gap-2">
                  <span className="dot dot-amber"></span>
                  <span className="text-muted small">Fondo acumulado en ARS</span>
                </div>
              </div>
            </div>
          </div>

          {vencimientos.length > 0 && (
            <div 
              className={`p-3 p-md-4 rounded-4 border shadow-sm mb-4 d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 ${vencidos.length > 0 ? 'border-danger' : 'border-warning'}`}
              style={{ 
                backgroundColor: vencidos.length > 0 ? "var(--badge-danger-bg)" : "var(--badge-warning-bg)",
                borderColor: vencidos.length > 0 ? "var(--badge-danger-border)" : "var(--badge-warning-border)"
              }}
            >
              <div className="d-flex align-items-start gap-3">
                <div 
                  className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                  style={{ 
                    width: "44px", 
                    height: "44px", 
                    backgroundColor: vencidos.length > 0 ? "#ef4444" : "#f59e0b", 
                    color: "#ffffff" 
                  }}
                >
                  <i className={`bi ${vencidos.length > 0 ? "bi-exclamation-triangle-fill" : "bi-clock-history"} fs-5`}></i>
                </div>
                <div>
                  <div className="d-flex align-items-center gap-2 mb-1 flex-wrap">
                    <h6 className="fw-bold mb-0 text-dark">
                      {vencidos.length > 0 ? "¡Atención! Tienes pagos vencidos" : "Vencimientos y facturas próximas"}
                    </h6>
                    <span className={`badge rounded-pill ${vencidos.length > 0 ? 'bg-danger text-white' : 'bg-warning text-dark'}`}>
                      {vencimientos.length} {vencimientos.length === 1 ? 'pendiente' : 'pendientes'}
                    </span>
                  </div>
                  <p className="small text-muted mb-0">
                    {vencidos.length > 0 
                      ? `${vencidos.length} ${vencidos.length === 1 ? 'pago vencido' : 'pagos vencidos'} por ${maskAmount(formatoMoneda(totalVencido))}. Evita recargos e interrupción de servicios.`
                      : `Total de ${maskAmount(formatoMoneda(totalPendiente))} a pagar este mes. Mantén tus cuentas al día.`}
                  </p>
                </div>
              </div>

              <div className="d-flex align-items-center gap-2 flex-shrink-0">
                <button 
                  type="button" 
                  className="btn btn-sm btn-dark rounded-pill px-3 fw-semibold shadow-sm"
                  onClick={openVencimientosModal}
                >
                  <i className="bi bi-eye me-1"></i> Ver Pagos ({vencimientos.length})
                </button>
              </div>
            </div>
          )}

          <div className="row g-3 mb-4">
            <div className="col-12 col-lg-5">
              <div className="principal p-3 p-md-4 rounded-4 shadow-sm border h-100 d-flex flex-column">
                <div className="d-flex align-items-center justify-content-between mb-3 border-bottom pb-2">
                  <h5 className="h6 text-muted text-uppercase fw-bold mb-0 tracking-wider d-flex align-items-center gap-2">
                    <i className="bi bi-pie-chart text-danger"></i> Gastos de {mesActual}
                  </h5>
                  <Link to="/gastos/consultar" className="small text-decoration-none fw-semibold text-primary">
                    Detalle <i className="bi bi-arrow-right"></i>
                  </Link>
                </div>

                <div className={`flex-grow-1 d-flex align-items-center justify-content-center ${isPrivate ? "privacy-blur" : ""}`} style={{ minHeight: "260px" }}>
                  {loadingAnalytics ? (
                    <div className="text-center text-muted small py-4">
                      <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                      Cargando gráfico...
                    </div>
                  ) : (
                    <ExpenseCategoryChart gastos={gastosMes} mes={mesActual} anio={anioActual} />
                  )}
                </div>
              </div>
            </div>

            <div className="col-12 col-lg-7">
              <div className="principal p-3 p-md-4 rounded-4 shadow-sm border h-100 d-flex flex-column">
                <div className="d-flex align-items-center justify-content-between mb-3 border-bottom pb-2">
                  <h5 className="h6 text-muted text-uppercase fw-bold mb-0 tracking-wider d-flex align-items-center gap-2">
                    <i className="bi bi-bar-chart-line text-success"></i> Evolución Mensual — {anioActual}
                  </h5>
                  <Link to="/resumen" className="small text-decoration-none fw-semibold text-primary">
                    Matriz Anual <i className="bi bi-arrow-right"></i>
                  </Link>
                </div>

                <div className={`flex-grow-1 ${isPrivate ? "privacy-blur" : ""}`} style={{ minHeight: "260px" }}>
                  {loadingAnalytics ? (
                    <div className="text-center text-muted small py-4">
                      <span className="spinner-border spinner-border-sm me-2" role="status"></span>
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
          </div>

          <SponsorBanner placement="dashboard" />

          <div className="principal p-3 p-md-4 rounded-4 shadow-sm border mb-4">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 border-bottom pb-2">
              <h5 className="h6 text-muted text-uppercase fw-bold mb-0 tracking-wider d-flex align-items-center gap-2 text-nowrap">
                <i className="bi bi-clock-history text-primary"></i> Últimos Movimientos
              </h5>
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
                {ultimasTransacciones.map((tx, idx) => {
                  const esIngreso = tx.tipo === "ingreso";
                  const cat = esIngreso ? getCategoriaIngreso(tx.categoria) : getCategoriaGasto(tx.categoria);
                  return (
                    <div 
                      key={tx.id || idx}
                      className="list-group-item d-flex align-items-center justify-content-between px-0 py-2 border-bottom"
                      style={{ backgroundColor: "transparent" }}
                    >
                      <div className="d-flex align-items-center gap-3">
                        <div 
                          className="rounded-circle d-flex align-items-center justify-content-center shadow-sm"
                          style={{ width: "38px", height: "38px", backgroundColor: cat.bg, color: cat.color }}
                        >
                          <i className={`bi ${cat.icon} fs-6`}></i>
                        </div>
                        <div>
                          <div className="fw-semibold text-dark small">{tx.descripcion}</div>
                          <div className="d-flex align-items-center gap-2">
                            <span 
                              className="badge px-2 py-0 rounded-pill"
                              style={{ backgroundColor: cat.bg, color: cat.color, border: `1px solid ${cat.border}`, fontSize: "0.7rem" }}
                            >
                              {cat.nombre}
                            </span>
                            <span className="text-muted small" style={{ fontSize: "0.75rem" }}>
                              {tx.mes} {tx.anio}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className={`fw-bold ${esIngreso ? "text-success" : "text-danger"} ${isPrivate ? "privacy-masked" : ""}`}>
                        {maskAmount(`${esIngreso ? "+" : "-"}${formatoMoneda(tx.monto)}`)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="d-flex flex-wrap justify-content-center gap-3 pt-3 mt-2 border-top">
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
                className="btn btn-sm btn-outline-warning text-dark border-warning-subtle rounded-pill px-3 fw-semibold d-flex align-items-center gap-1"
                onClick={openPowerBiExport}
              >
                <i className="bi bi-file-earmark-bar-graph-fill text-warning"></i> Power BI Hub
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
