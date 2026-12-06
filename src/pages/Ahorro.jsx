import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useBalance } from "../context/BalanceContext";
import { usePrivacy } from "../context/PrivacyContext";
import { useSecurity } from "../context/SecurityContext";
import { useQuickMovement } from "../context/QuickMovementContext";
import { useToast } from "../context/ToastContext";
import { 
  getDemoAhorrosPorMes,
  getDemoDetalleAhorros,
  updateDemoAhorro,
  deleteDemoAhorro
} from "../services/demoData";
import { 
  getAhorrosYearUser,
  getDetalleAhorrosUser,
  updateAhorroUser,
  deleteAhorroUser
} from "../services/dbService";
import { logActivity } from "../services/auditService";
import { MONEDAS, formatoMoneda, formatoNumber, getMonedaInfo } from "../utils/formatters";
import { CATEGORIAS_AHORRO, getCategoriaAhorro } from "../utils/categories";
import Loader from "../components/Loader";
import SponsorBanner from "../components/SponsorBanner";
import { exportAhorrosToCSV } from "../utils/exportUtils";
import { useDolar } from "../hooks/useDolar";
import { useSubscription } from "../context/SubscriptionContext";
import { useCurrency } from "../context/CurrencyContext";
import { useFocusTrap } from "../hooks/useFocusTrap";
import CurrencyFlag from "../components/CurrencyFlag";

export default function Ahorro() {
  const { user, isDemo } = useAuth();
  const { totalAhorros, totalAhorrosUSD, totalAhorrosEUR } = useBalance();
  const { isPrivate, maskAmount } = usePrivacy();
  const { requestConfirmation } = useSecurity();
  const { openQuickModal, movementCounter, notifyMovementSaved } = useQuickMovement();
  const { showToast } = useToast();
  const { subscription, openSubscriptionModal } = useSubscription();
  const { blue, getRate } = useDolar();
  const { monedaPrincipal } = useCurrency();
  const currentYear = new Date().getFullYear();
  const yearOptions = [currentYear - 3, currentYear - 2, currentYear - 1, currentYear, currentYear + 1];

  const [anio, setAnio] = useState(currentYear);
  const [monedaFiltro, setMonedaFiltro] = useState("TODAS");
  const [tablaAhorros, setTablaAhorros] = useState(null);
  const [historialAhorros, setHistorialAhorros] = useState([]);
  const [loading, setLoading] = useState(false);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [editDescripcion, setEditDescripcion] = useState("");
  const [editMonto, setEditMonto] = useState("");
  const [editMoneda, setEditMoneda] = useState("ARS");
  const [editCategoria, setEditCategoria] = useState("Emergencia");
  const [editLoading, setEditLoading] = useState(false);
  const editModalRef = useFocusTrap(Boolean(editModalOpen && editingItem));

  useEffect(() => {
    if (!editModalOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !editLoading) {
        handleCloseEdit();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editModalOpen, editLoading]);

  useEffect(() => {
    cargarDatosAhorro();
  }, [anio, user, isDemo, movementCounter]);

  const cargarDatosAhorro = async () => {
    setLoading(true);
    try {
      if (isDemo) {
        const netos = getDemoAhorrosPorMes(anio);
        setTablaAhorros(netos);
        const detalle = getDemoDetalleAhorros();
        setHistorialAhorros(detalle);
      } else {
        const netos = await getAhorrosYearUser(user.uid, anio);
        setTablaAhorros(netos);
        const detalle = await getDetalleAhorrosUser(user.uid);
        setHistorialAhorros(detalle);
      }
    } catch (error) {
      console.error("Error al cargar ahorros:", error);
      showToast("Error al obtener datos de ahorro: " + error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const handleOpenEdit = (item) => {
    if (subscription?.isExpired) {
      showToast("Tu periodo de prueba ha finalizado. Suscríbete a FinTrack Pro para editar ahorros.", "warning");
      openSubscriptionModal();
      return;
    }
    setEditingItem(item);
    setEditDescripcion(item.descripcion || "");
    setEditMonto(String(item.monto || ""));
    setEditMoneda(item.moneda || "ARS");
    setEditCategoria(item.categoria || "Emergencia");
    setEditModalOpen(true);
  };

  const handleCloseEdit = () => {
    setEditModalOpen(false);
    setEditingItem(null);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    const montoNum = parseFloat(editMonto);
    if (!editDescripcion.trim() || isNaN(montoNum) || montoNum <= 0) {
      showToast("Ingresa una descripción y un monto válido mayor a 0.", "warning");
      return;
    }

    setEditLoading(true);
    try {
      if (isDemo) {
        updateDemoAhorro(editingItem.id, {
          descripcion: editDescripcion.trim(),
          monto: montoNum,
          moneda: editMoneda,
          categoria: editCategoria
        });
      } else {
        await updateAhorroUser(user.uid, editingItem.id, editingItem, {
          descripcion: editDescripcion.trim(),
          monto: montoNum,
          moneda: editMoneda,
          categoria: editCategoria
        });
      }

      await logActivity(user?.uid, isDemo, {
        action: "MODIFICAR_AHORRO",
        category: "AHORROS",
        details: `Movimiento de ahorro modificado: "${editDescripcion.trim()}"`,
        amount: montoNum,
        currency: editMoneda
      });

      showToast("Movimiento de ahorro actualizado con éxito.", "success");
      handleCloseEdit();
      cargarDatosAhorro();
      if (notifyMovementSaved) notifyMovementSaved();
    } catch (err) {
      console.error("Error al actualizar ahorro:", err);
      showToast("Error al guardar: " + err.message, "error");
    } finally {
      setEditLoading(false);
    }
  };

  const handleDeleteAhorro = () => {
    if (!editingItem) return;
    if (subscription?.isExpired) {
      showToast("Tu periodo de prueba ha finalizado. Suscríbete a FinTrack Pro para eliminar ahorros.", "warning");
      openSubscriptionModal();
      return;
    }

    const moneda = editingItem.moneda || "ARS";
    const esExtraccion = editingItem.tipo === "extraccion";
    const impactoSaldoTexto = editingItem.afectaSaldo
      ? (esExtraccion
          ? ` Además, se descontará ${formatoMoneda(editingItem.montoSaldoImpacto ?? editingItem.monto, monedaPrincipal)} de tu Saldo Disponible.`
          : ` Además, se reintegrará ${formatoMoneda(editingItem.montoSaldoImpacto ?? editingItem.monto, monedaPrincipal)} a tu Saldo Disponible.`)
      : "";
    const impactMsg = (esExtraccion
      ? `Se restaurará el monto a tu fondo de reserva de ahorro en ${moneda}.`
      : `Se descontará ${formatoMoneda(editingItem.monto, moneda)} de tu fondo de ahorro en ${moneda}.`) + impactoSaldoTexto;

    requestConfirmation({
      title: "¿Eliminar movimiento de ahorro?",
      message: `Estás a punto de borrar "${editingItem.descripcion || 'Movimiento de ahorro'}". Esta acción reajustará tus fondos automáticamente.`,
      impact: impactMsg,
      confirmText: "Sí, eliminar ahorro",
      danger: true,
      onConfirm: async () => {
        setEditLoading(true);
        try {
          if (isDemo) {
            deleteDemoAhorro(editingItem.id);
          } else {
            await deleteAhorroUser(user.uid, editingItem.id, editingItem);
          }

          await logActivity(user?.uid, isDemo, {
            action: "ELIMINAR_AHORRO",
            category: "AHORROS",
            details: `Movimiento de ahorro eliminado: "${editingItem.descripcion || 'Ahorro'}"`,
            amount: editingItem.monto,
            currency: moneda
          });

          showToast("Movimiento de ahorro eliminado correctamente.", "info");
          handleCloseEdit();
          cargarDatosAhorro();
          if (notifyMovementSaved) notifyMovementSaved();
        } catch (err) {
          console.error("Error al eliminar ahorro:", err);
          showToast("Error al eliminar: " + err.message, "error");
        } finally {
          setEditLoading(false);
        }
      }
    });
  };

  const ahorrosPorCategoria = {};
  CATEGORIAS_AHORRO.forEach((cat) => {
    ahorrosPorCategoria[cat.id] = { ARS: 0, USD: 0, EUR: 0, count: 0 };
  });

  (historialAhorros || []).forEach((item) => {
    const catId = item.categoria || "Metas";
    if (!ahorrosPorCategoria[catId]) {
      ahorrosPorCategoria[catId] = { ARS: 0, USD: 0, EUR: 0, count: 0 };
    }
    const moneda = item.moneda || "ARS";
    const delta = item.tipo === "extraccion" ? -Number(item.monto || 0) : Number(item.monto || 0);
    ahorrosPorCategoria[catId][moneda] = (ahorrosPorCategoria[catId][moneda] || 0) + delta;
    ahorrosPorCategoria[catId].count = (ahorrosPorCategoria[catId].count || 0) + 1;
  });

  const categoriasDisponibles = [...CATEGORIAS_AHORRO];
  Object.keys(ahorrosPorCategoria).forEach((catId) => {
    if (!categoriasDisponibles.some((c) => c.id === catId)) {
      categoriasDisponibles.push(getCategoriaAhorro(catId));
    }
  });

  const categoriasConMovimientos = categoriasDisponibles.filter((cat) => {
    const datos = ahorrosPorCategoria[cat.id];
    if (!datos) return false;
    if (monedaFiltro === "TODAS") {
      return Object.entries(datos).some(([k, v]) => k !== "count" && v > 0);
    }
    return (datos[monedaFiltro] || 0) > 0;
  });

  const totalPorMoneda = {};
  (historialAhorros || []).forEach((item) => {
    const m = item.moneda || "ARS";
    const delta = item.tipo === "extraccion" ? -Number(item.monto || 0) : Number(item.monto || 0);
    totalPorMoneda[m] = (totalPorMoneda[m] || 0) + delta;
  });

  const getAhorroTime = (item) => {
    if (item.fecha) {
      const t = new Date(item.fecha).getTime();
      if (!isNaN(t)) return t;
    }
    if (item.createdAt?.toMillis) return item.createdAt.toMillis();
    if (item.createdAt) {
      const t = new Date(item.createdAt).getTime();
      if (!isNaN(t)) return t;
    }
    return 0;
  };

  const historialFiltrado = (historialAhorros || [])
    .filter((h) => {
      if (monedaFiltro === "TODAS") return true;
      return (h.moneda || "ARS") === monedaFiltro;
    })
    .sort((a, b) => getAhorroTime(b) - getAhorroTime(a));

  const monedasActivasIds = new Set(["ARS", "USD"]);
  if (monedaPrincipal) monedasActivasIds.add(monedaPrincipal);
  if (totalAhorrosEUR > 0) monedasActivasIds.add("EUR");
  Object.entries(totalPorMoneda).forEach(([curr, val]) => {
    if (val !== 0) monedasActivasIds.add(curr);
  });
  (historialAhorros || []).forEach((item) => {
    if (item?.moneda) monedasActivasIds.add(item.moneda);
  });
  if (monedaFiltro !== "TODAS") monedasActivasIds.add(monedaFiltro);

  const monedasPills = MONEDAS.filter((m) => monedasActivasIds.has(m.id));
  const otrasMonedas = MONEDAS.filter((m) => !monedasActivasIds.has(m.id));

  return (
    <div className="fade-in d-flex flex-column align-items-center flex-grow-1 p-3">
      <div className="container d-flex flex-column align-items-center" style={{ maxWidth: "1050px" }}>
        
        <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between w-100 mb-3 gap-2">
          <div>
            <h1 className="h4 fw-bold text-dark mb-1 d-flex align-items-center gap-2">
              <i className="bi bi-piggy-bank text-warning" aria-hidden="true"></i>
              Gestión Integral de Ahorros
            </h1>
            <span className="text-muted small">Administra tus metas financieras y fondos en diferentes monedas.</span>
          </div>

          <div className="d-flex align-items-center gap-2">
            <label htmlFor="anioAhorro" className="small text-muted mb-0 fw-semibold">Año:</label>
            <select 
              id="anioAhorro"
              className="form-select form-select-sm select-year" 
              value={anio} 
              onChange={(e) => setAnio(Number(e.target.value))}
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <button 
              className="btn btn-sm btn-success rounded-pill px-3 fw-semibold shadow-sm d-flex align-items-center gap-1"
              type="button"
              onClick={() => openQuickModal("ahorro")}
            >
              <i className="bi bi-plus-lg"></i>
              <span>Nuevo Aporte</span>
            </button>
          </div>
        </div>

        <div className="w-100 d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 p-2 rounded-4 border shadow-sm" style={{ backgroundColor: "var(--bg-card)" }}>
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <span className="small fw-bold text-muted text-uppercase tracking-wider px-1">
              <i className="bi bi-funnel me-1"></i> Moneda:
            </span>
            <div className="d-flex align-items-center gap-1 flex-wrap p-1 rounded-4" style={{ backgroundColor: "var(--bg-card-alt)", border: "1px solid var(--border-subtle)" }}>
              <button
                type="button"
                className="btn btn-sm rounded-pill px-2 py-1 fw-semibold border-0 transition-all d-inline-flex align-items-center gap-1"
                style={{
                  backgroundColor: monedaFiltro === "TODAS" ? "var(--accent-primary)" : "transparent",
                  color: monedaFiltro === "TODAS" ? "#ffffff" : "var(--text-muted)",
                  fontSize: "0.8rem"
                }}
                onClick={() => setMonedaFiltro("TODAS")}
              >
                <i className="bi bi-globe2"></i>
                <span>Todas</span>
              </button>
              {monedasPills.map((m) => {
                const isActive = monedaFiltro === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    className="btn btn-sm rounded-pill px-2 py-1 fw-semibold border-0 transition-all d-inline-flex align-items-center gap-1"
                    style={{
                      backgroundColor: isActive ? "var(--accent-primary)" : "transparent",
                      color: isActive ? "#ffffff" : "var(--text-muted)",
                      fontSize: "0.8rem"
                    }}
                    onClick={() => setMonedaFiltro(m.id)}
                  >
                    <CurrencyFlag currencyId={m.id} size={14} />
                    <span>{m.id}</span>
                  </button>
                );
              })}
              {otrasMonedas.length > 0 && (
                <select
                  aria-label="Filtrar otra moneda"
                  className="form-select form-select-sm border-0 rounded-pill fw-semibold"
                  style={{
                    width: "auto",
                    backgroundColor: "transparent",
                    color: "var(--text-muted)",
                    fontSize: "0.78rem",
                    paddingRight: "1.6rem"
                  }}
                  value=""
                  onChange={(e) => {
                    if (e.target.value) setMonedaFiltro(e.target.value);
                  }}
                >
                  <option value="">+ Otras</option>
                  {otrasMonedas.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id} ({m.simbolo})
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="d-flex align-items-center gap-2 px-2 small text-muted">
            <span>Metas con saldo: <strong className="text-dark">{categoriasConMovimientos.length}</strong></span>
            <span>•</span>
            <span>Movimientos: <strong className="text-dark">{historialFiltrado.length}</strong></span>
          </div>
        </div>

        <div className="row g-3 w-100 mb-4">
          {(monedaFiltro === "TODAS" || monedaFiltro === "ARS") && (
            <div className={monedaFiltro === "TODAS" ? "col-12 col-md-4" : "col-12"}>
              <div className="hero-balance-card hero-ahorro p-3 rounded-4 shadow-sm h-100">
                <div className="d-flex align-items-center justify-content-between mb-1">
                  <span className="badge px-2 py-1 rounded-pill small fw-semibold badge-warning-pastel d-inline-flex align-items-center gap-1">
                    <CurrencyFlag currencyId="ARS" size={14} /> Pesos (ARS)
                  </span>
                  <i className="bi bi-cash-stack text-warning fs-4"></i>
                </div>
                <div className={`h3 fw-bold mb-0 text-dark ${isPrivate ? "privacy-masked" : ""}`}>
                  {maskAmount(formatoMoneda(totalAhorros, "ARS"))}
                </div>
                <span className="text-muted small">Total acumulado en pesos</span>
              </div>
            </div>
          )}

          {(monedaFiltro === "TODAS" || monedaFiltro === "USD") && (
            <div className={monedaFiltro === "TODAS" ? "col-12 col-md-4" : "col-12"}>
              <div className="hero-balance-card hero-usd p-3 rounded-4 shadow-sm h-100">
                <div className="d-flex align-items-center justify-content-between mb-1">
                  <span className="badge px-2 py-1 rounded-pill small fw-semibold badge-success-pastel d-inline-flex align-items-center gap-1">
                    <CurrencyFlag currencyId="USD" size={14} /> Dólares (USD)
                  </span>
                  <div className="d-flex align-items-center gap-1">
                    {blue?.venta > 0 && (
                      <span 
                        className="badge bg-success bg-opacity-10 text-success border border-success border-opacity-25 py-1 px-2"
                        style={{ fontSize: "0.72rem" }}
                        title={`Cotización Dólar Blue (Venta): $${blue.venta.toLocaleString('es-AR')}`}
                      >
                        Blue: ${blue.venta.toLocaleString("es-AR")}
                      </span>
                    )}
                    <i className="bi bi-currency-dollar text-success fs-4"></i>
                  </div>
                </div>
                <div className={`h3 fw-bold mb-0 text-success ${isPrivate ? "privacy-masked" : ""}`}>
                  {maskAmount(formatoMoneda(totalAhorrosUSD, "USD"))}
                </div>
                {(() => {
                  const rateValuacion = getRate ? getRate(monedaPrincipal) : (blue?.venta || 1550);
                  return rateValuacion > 0 && totalAhorrosUSD > 0 ? (
                    <div className="small mt-1 d-flex align-items-center gap-1 text-muted" title={`Valuación estimada en ${monedaPrincipal}: ${totalAhorrosUSD} USD × ${formatoMoneda(rateValuacion, monedaPrincipal)}`}>
                      <span>≈ <strong className={`text-dark ${isPrivate ? "privacy-masked" : ""}`}>{maskAmount(formatoMoneda(totalAhorrosUSD * rateValuacion, monedaPrincipal))}</strong></span>
                      <span className="badge badge-theme-neutral px-1" style={{ fontSize: "0.68rem" }}>
                        {monedaPrincipal === "ARS" ? "al Blue" : "al cambio"}
                      </span>
                    </div>
                  ) : (
                    <span className="text-muted small">Reserva en moneda fuerte</span>
                  );
                })()}
              </div>
            </div>
          )}

          {(monedaFiltro === "TODAS" || monedaFiltro === "EUR") && (
            <div className={monedaFiltro === "TODAS" ? "col-12 col-md-4" : "col-12"}>
              <div className="hero-balance-card hero-eur p-3 rounded-4 shadow-sm h-100">
                <div className="d-flex align-items-center justify-content-between mb-1">
                  <span className="badge px-2 py-1 rounded-pill small fw-semibold badge-primary-pastel d-inline-flex align-items-center gap-1">
                    <CurrencyFlag currencyId="EUR" size={14} /> Euros (EUR)
                  </span>
                  <i className="bi bi-currency-euro text-primary fs-4"></i>
                </div>
                <div className={`h3 fw-bold mb-0 text-primary ${isPrivate ? "privacy-masked" : ""}`}>
                  {maskAmount(formatoMoneda(totalAhorrosEUR, "EUR"))}
                </div>
                <span className="text-muted small">Fondo en moneda europea</span>
              </div>
            </div>
          )}

          {monedaFiltro !== "TODAS" && monedaFiltro !== "ARS" && monedaFiltro !== "USD" && monedaFiltro !== "EUR" && (
            <div className="col-12">
              <div className="hero-balance-card p-3 rounded-4 shadow-sm h-100" style={{ backgroundColor: "var(--bg-card)", border: "1px solid var(--border-subtle)" }}>
                <div className="d-flex align-items-center justify-content-between mb-1">
                  <span className="badge px-2 py-1 rounded-pill small fw-semibold bg-success bg-opacity-10 text-success border border-success border-opacity-25 d-inline-flex align-items-center gap-1">
                    <CurrencyFlag currencyId={monedaFiltro} size={14} /> {getMonedaInfo(monedaFiltro).nombre}
                  </span>
                  <i className="bi bi-cash-coin text-success fs-4"></i>
                </div>
                <div className={`h3 fw-bold mb-0 text-dark ${isPrivate ? "privacy-masked" : ""}`}>
                  {maskAmount(formatoMoneda(totalPorMoneda[monedaFiltro] || 0, monedaFiltro))}
                </div>
                <span className="text-muted small">Total acumulado en {getMonedaInfo(monedaFiltro).nombre}</span>
              </div>
            </div>
          )}

          {monedaFiltro === "TODAS" && Object.entries(totalPorMoneda).filter(([curr, val]) => !["ARS", "USD", "EUR"].includes(curr) && val > 0).map(([curr, val]) => (
            <div className="col-12 col-md-4" key={curr}>
              <div className="hero-balance-card p-3 rounded-4 shadow-sm h-100" style={{ backgroundColor: "var(--bg-card)", border: "1px solid var(--border-subtle)" }}>
                <div className="d-flex align-items-center justify-content-between mb-1">
                  <span className="badge px-2 py-1 rounded-pill small fw-semibold bg-primary bg-opacity-10 text-primary border border-primary border-opacity-25 d-inline-flex align-items-center gap-1">
                    <CurrencyFlag currencyId={curr} size={14} /> {getMonedaInfo(curr).nombre}
                  </span>
                  <i className="bi bi-cash-coin text-primary fs-4"></i>
                </div>
                <div className={`h3 fw-bold mb-0 text-dark ${isPrivate ? "privacy-masked" : ""}`}>
                  {maskAmount(formatoMoneda(val, curr))}
                </div>
                <span className="text-muted small">Fondo en moneda extranjera</span>
              </div>
            </div>
          ))}
        </div>

        <div className="principal p-3 p-sm-4 rounded-4 shadow-sm border w-100 mb-4">
          <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-2 mb-3 border-bottom pb-2">
            <h2 className="h6 text-muted text-uppercase fw-bold mb-0 tracking-wider d-flex align-items-center gap-2">
              <i className="bi bi-tags text-warning" aria-hidden="true"></i> Metas y Categorías Activas
            </h2>
            <div className="d-flex align-items-center gap-2">
              <button
                className="btn btn-sm btn-accent-pro rounded-pill px-3 fw-semibold"
                onClick={() => openQuickModal("ahorro")}
              >
                <i className="bi bi-arrow-left-right me-1"></i> Aportar o Extraer
              </button>
            </div>
          </div>

          {categoriasConMovimientos.length === 0 ? (
            <div className="text-center py-5 px-3">
              <div 
                className="rounded-circle d-inline-flex align-items-center justify-content-center mb-3 shadow-sm"
                style={{ width: "64px", height: "64px", backgroundColor: "var(--bg-card-alt)", color: "var(--text-muted)" }}
              >
                <i className="bi bi-piggy-bank fs-2"></i>
              </div>
              <h3 className="h6 fw-bold text-dark mb-1">
                Sin metas con saldo en {monedaFiltro === "TODAS" ? "ahorros" : monedaFiltro}
              </h3>
              <p className="text-muted small mb-3" style={{ maxWidth: "420px", margin: "0 auto" }}>
                {monedaFiltro === "TODAS"
                  ? "Aún no tienes fondos asignados a ninguna categoría de ahorro."
                  : `No se registran fondos acumulados en ${monedaFiltro} para tus metas de ahorro.`}
              </p>
              <button
                type="button"
                className="btn btn-sm btn-success rounded-pill px-3 fw-semibold shadow-sm"
                onClick={() => openQuickModal("ahorro")}
              >
                <i className="bi bi-plus-lg me-1"></i> Asignar a una meta
              </button>
            </div>
          ) : (
            <div className="row g-2">
              {categoriasConMovimientos.map((cat) => {
                const datos = ahorrosPorCategoria[cat.id] || { ARS: 0, USD: 0, EUR: 0, count: 0 };
                return (
                  <div key={cat.id} className="col-12 col-sm-6 col-md-4">
                    <div 
                      className="p-3 rounded-3 border d-flex flex-column justify-content-between h-100 ahorro-categoria-card"
                      style={{ backgroundColor: cat.bg, borderColor: cat.border }}
                    >
                      <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
                        <div className="d-flex align-items-center gap-2">
                          <div 
                            className="rounded-circle d-flex align-items-center justify-content-center ahorro-icon-circle"
                            style={{ width: "32px", height: "32px", backgroundColor: "#ffffff", color: cat.color }}
                          >
                            <i className={`bi ${cat.icon}`}></i>
                          </div>
                          <span className="fw-bold text-dark small">{cat.nombre}</span>
                        </div>
                        {datos.count > 0 && (
                          <span className="badge rounded-pill border small" style={{ backgroundColor: "var(--bg-card)", color: "var(--text-muted)", fontSize: "0.68rem" }}>
                            {datos.count} mov.
                          </span>
                        )}
                      </div>

                      <div>
                        <div className={`small ${isPrivate ? "privacy-masked" : ""}`}>
                          {Object.entries(datos)
                            .filter(([curr, val]) => curr !== "count" && val > 0 && (monedaFiltro === "TODAS" || monedaFiltro === curr))
                            .map(([curr, val]) => {
                              const info = getMonedaInfo(curr);
                              return (
                                <div key={curr} className="fw-bold d-flex align-items-center gap-1">
                                  <CurrencyFlag currencyId={curr} size={14} />
                                  <span>{maskAmount(formatoMoneda(val, curr))}</span>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {loading && <Loader />}

        {!loading && tablaAhorros && (
          <div className="principal w-100 p-3 p-sm-4 rounded-4 shadow-sm border mb-4">
            <h2 className="h6 text-muted text-uppercase fw-bold mb-3 tracking-wider d-flex align-items-center gap-2">
              <i className="bi bi-calendar3 text-primary" aria-hidden="true"></i> Evolución Mensual de Ahorros — {anio}
            </h2>

            <div className="d-md-none">
              {tablaAhorros.filter((item) => item.monto !== 0).length === 0 ? (
                <p className="text-muted small mb-0 text-center py-2">
                  Sin movimientos netos de ahorro en {anio}.
                </p>
              ) : (
                <div className="row g-2">
                  {tablaAhorros
                    .filter((item) => item.monto !== 0)
                    .map((item) => (
                      <div key={item.mes} className="col-6 col-sm-4">
                        <div
                          className="p-2 px-3 rounded-3 border d-flex flex-column justify-content-between gap-1 h-100 overflow-hidden"
                          style={{ backgroundColor: "var(--bg-card-alt)", borderColor: "var(--border-subtle)" }}
                        >
                          <span className="small fw-semibold text-muted">{item.mes}</span>
                          <span
                            className={`fw-bold tabular-nums text-truncate ${isPrivate ? "privacy-masked" : ""}`}
                            style={{
                              color: item.monto > 0 ? "var(--accent-warning)" : "var(--accent-danger)",
                              fontSize: "clamp(0.8rem, 3.4vw, 0.95rem)",
                              lineHeight: 1.2
                            }}
                          >
                            {maskAmount(`$${formatoNumber(item.monto)}`)}
                          </span>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div className="table-responsive d-none d-md-block">
              <table className="table table-bordered text-center align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th scope="col" className="text-muted small">Concepto</th>
                    {tablaAhorros.map((item) => (
                      <th key={item.mes} scope="col" className="small">{item.mes.substring(0, 3)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row" className="text-start fw-semibold" style={{ color: "var(--accent-warning)" }}>Ahorro Neto</th>
                    {tablaAhorros.map((item) => (
                      <td key={item.mes} className={`tabular-nums ${item.monto > 0 ? "fw-bold" : "text-muted"} ${isPrivate ? "privacy-masked" : ""}`} style={{ color: item.monto > 0 ? "var(--accent-warning)" : undefined }}>
                        {maskAmount(`$${formatoNumber(item.monto)}`)}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="principal p-3 p-sm-4 rounded-4 shadow-sm border w-100">
          <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-2 mb-3 border-bottom pb-2">
            <h2 className="h6 text-muted text-uppercase fw-bold mb-0 tracking-wider d-flex align-items-center gap-2">
              <i className="bi bi-clock-history text-secondary" aria-hidden="true"></i> Historial Reciente de Ahorro
            </h2>
            <div className="d-flex align-items-center gap-2 align-self-end align-self-sm-auto">
              <span className="badge px-3 py-1 rounded-pill small badge-warning-pastel">
                {historialFiltrado.length} registros
              </span>
              {historialFiltrado.length > 0 && (
                <button 
                  type="button" 
                  className="btn btn-outline-success btn-sm d-flex align-items-center gap-1 shadow-sm"
                  onClick={() => exportAhorrosToCSV(historialFiltrado)}
                  title="Exportar movimientos de ahorro a Excel (CSV)"
                >
                  <i className="bi bi-file-earmark-excel"></i>
                  <span>Exportar</span>
                </button>
              )}
            </div>
          </div>

          {historialFiltrado.length === 0 ? (
            <div className="text-center py-4 text-muted small">
              {monedaFiltro === "TODAS"
                ? "No tienes movimientos de ahorro registrados aún."
                : `No tienes movimientos de ahorro registrados en ${monedaFiltro}.`}
            </div>
          ) : (
            <div className="list-group list-group-flush">
              {historialFiltrado.slice(0, 12).map((h, idx) => {
                const cat = getCategoriaAhorro(h.categoria);
                const esExtraccion = h.tipo === "extraccion";
                const moneda = h.moneda || "ARS";
                return (
                  <div 
                    key={h.id || idx}
                    className="list-group-item d-flex align-items-center justify-content-between px-0 py-2 border-bottom gap-2 overflow-hidden"
                    style={{ backgroundColor: "transparent" }}
                  >
                    <div className="d-flex align-items-center gap-2 gap-sm-3 min-width-0 flex-grow-1">
                      <div 
                        className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                        style={{ width: "34px", height: "34px", backgroundColor: cat.bg, color: cat.color }}
                      >
                        <i className={`bi ${cat.icon}`} aria-hidden="true"></i>
                      </div>
                      <div className="min-width-0 flex-grow-1">
                        <div className="fw-semibold text-dark small text-truncate">{h.descripcion || cat.nombre}</div>
                        <div className="d-flex align-items-center gap-1 gap-sm-2 flex-wrap mt-1">
                          <span 
                            className="badge px-2 rounded-pill small text-truncate"
                            style={{
                              backgroundColor: cat.bg,
                              color: cat.color,
                              border: `1px solid ${cat.border}`,
                              fontSize: "0.68rem",
                              lineHeight: 1.25,
                              paddingTop: "0.18rem",
                              paddingBottom: "0.18rem",
                              maxWidth: "100%"
                            }}
                          >
                            {cat.nombre}
                          </span>
                          <span className="badge border small" style={{ backgroundColor: "var(--bg-card-alt)", color: "var(--text-main)", fontSize: "0.65rem" }}>
                            {moneda}
                          </span>
                          {h.afectaSaldo && (
                            <span
                              className="badge rounded-pill small d-none d-sm-inline-flex align-items-center"
                              style={{ backgroundColor: "rgba(13, 110, 253, 0.1)", color: "#0d6efd", fontSize: "0.65rem" }}
                              title={esExtraccion ? "Transferido hacia tu Saldo Disponible" : "Descontado de tu Saldo Disponible"}
                            >
                              <i className="bi bi-arrow-left-right me-1" aria-hidden="true"></i>
                              {esExtraccion ? "Hacia saldo" : "Desde saldo"}
                            </span>
                          )}
                          <span className="text-muted small text-nowrap" style={{ fontSize: "0.72rem" }}>
                            {h.anio === currentYear ? h.mes : `${h.mes} ${h.anio}`}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="d-flex align-items-center gap-1 gap-sm-3 flex-shrink-0 ms-1 ms-sm-auto text-end">
                      <div
                        className={`fw-bold small tabular-nums ${esExtraccion ? "text-danger" : "text-warning"} ${isPrivate ? "privacy-masked" : ""} text-nowrap`}
                        style={{ fontSize: "clamp(0.8rem, 3.3vw, 0.92rem)" }}
                      >
                        {maskAmount(`${esExtraccion ? "-" : "+"}${formatoMoneda(h.monto, moneda)}`)}
                      </div>
                      <button
                        type="button"
                        className="btn btn-outline-secondary btn-sm rounded-circle d-flex align-items-center justify-content-center p-0 flex-shrink-0"
                        style={{ width: "30px", height: "30px" }}
                        onClick={() => handleOpenEdit(h)}
                        title="Editar movimiento de ahorro"
                        aria-label={`Editar ahorro ${h.descripcion || h.categoria || 'Ahorro'} por ${formatoMoneda(h.monto, moneda)}`}
                      >
                        <i className="bi bi-pencil" style={{ fontSize: "0.8rem" }} aria-hidden="true"></i>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <SponsorBanner placement="bottom" />
      </div>

      {editModalOpen && editingItem && (
        <div 
          ref={editModalRef}
          className="modal fade show d-block" 
          tabIndex="-1" 
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-ahorro-modal-title"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.65)", zIndex: 1065 }}
          onClick={(e) => { if (e.target === e.currentTarget && !editLoading) handleCloseEdit(); }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content shadow-lg border-0 rounded-4">
              <div className="modal-header border-bottom pb-2">
                <h5 id="edit-ahorro-modal-title" className="modal-title fw-bold text-dark d-flex align-items-center gap-2 fs-6">
                  <i className="bi bi-pencil-square text-warning" aria-hidden="true"></i>
                  Editar Movimiento de Ahorro
                </h5>
                <button 
                  type="button" 
                  className="btn-close" 
                  aria-label="Cerrar modal de edición"
                  onClick={handleCloseEdit}
                  disabled={editLoading}
                ></button>
              </div>

              <form onSubmit={handleSaveEdit}>
                <div className="modal-body py-3">
                  <div className="d-flex justify-content-between align-items-center mb-3 p-2 rounded-3" style={{ backgroundColor: "var(--bg-card-alt)" }}>
                    <span className="small text-muted">
                      Operación: <strong className={editingItem.tipo === "extraccion" ? "text-danger" : "text-success"}>
                        {editingItem.tipo === "extraccion" ? "Extracción" : "Aporte Directo"}
                      </strong>
                    </span>
                    <span className="small text-muted">
                      Período: <strong>{editingItem.mes} {editingItem.anio}</strong>
                    </span>
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-bold text-muted mb-1 d-block">
                      Moneda
                    </label>
                    <div className="d-flex flex-wrap gap-2">
                      {MONEDAS.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          className={`btn btn-sm px-2 py-1 rounded-pill fw-semibold d-inline-flex align-items-center gap-1 ${editMoneda === m.id ? 'btn-primary shadow-sm' : 'btn-outline-secondary'}`}
                          style={{ fontSize: "0.82rem" }}
                          aria-pressed={editMoneda === m.id}
                          onClick={() => setEditMoneda(m.id)}
                          disabled={editLoading}
                        >
                          <CurrencyFlag currencyId={m.id} size={15} />
                          <span>{m.id} ({m.simbolo})</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-bold text-muted mb-1 d-block">
                      Meta / Destino
                    </label>
                    <div className="d-flex flex-wrap gap-1">
                      {CATEGORIAS_AHORRO.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          className={`btn btn-sm px-2 py-1 rounded-pill d-flex align-items-center gap-1 small category-chip-btn ${editCategoria === cat.id ? 'active fw-bold border-2 shadow-sm' : 'opacity-85'}`}
                          style={{
                            backgroundColor: editCategoria === cat.id ? cat.bg : undefined,
                            color: editCategoria === cat.id ? cat.color : undefined,
                            borderColor: editCategoria === cat.id ? cat.border : undefined,
                            fontSize: "0.8rem"
                          }}
                          onClick={() => setEditCategoria(cat.id)}
                          aria-pressed={editCategoria === cat.id}
                          disabled={editLoading}
                        >
                          <i className={`bi ${cat.icon}`} aria-hidden="true"></i>
                          <span>{cat.nombre.split(" ")[0]}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mb-3">
                    <label htmlFor="editAhorroDescripcion" className="form-label small fw-bold text-muted mb-1">
                      Descripción
                    </label>
                    <input 
                      id="editAhorroDescripcion"
                      type="text" 
                      className="form-control" 
                      value={editDescripcion}
                      onChange={(e) => setEditDescripcion(e.target.value)}
                      required
                      disabled={editLoading}
                    />
                  </div>

                  <div className="mb-3">
                    <label htmlFor="editAhorroMonto" className="form-label small fw-bold text-muted mb-1">
                      Monto
                    </label>
                    <div className="input-group">
                      <span className="input-group-text fw-bold">
                        {MONEDAS.find((m) => m.id === editMoneda)?.simbolo || "$"}
                      </span>
                      <input 
                        id="editAhorroMonto"
                        type="number" 
                        step="0.01" 
                        min="0.01"
                        className="form-control fs-5 fw-bold text-warning" 
                        value={editMonto}
                        onChange={(e) => setEditMonto(e.target.value)}
                        required
                        disabled={editLoading}
                      />
                    </div>
                  </div>

                  {editingItem.afectaSaldo && (
                    <div className="alert alert-info py-2 px-3 small d-flex align-items-center gap-2 mb-0 rounded-3">
                      <i className="bi bi-arrow-left-right flex-shrink-0"></i>
                      <span>
                        Este movimiento está vinculado a tu <strong>Saldo Disponible</strong>. Al modificar o eliminar el importe, ambos saldos se reajustarán automáticamente.
                      </span>
                    </div>
                  )}
                </div>

                <div className="modal-footer border-top d-flex justify-content-between pt-2">
                  <button 
                    type="button" 
                    className="btn btn-outline-danger btn-sm"
                    onClick={handleDeleteAhorro}
                    disabled={editLoading}
                  >
                    <i className="bi bi-trash me-1"></i> Eliminar
                  </button>

                  <div className="d-flex gap-2">
                    <button 
                      type="button" 
                      className="btn btn-secondary btn-sm"
                      onClick={handleCloseEdit}
                      disabled={editLoading}
                    >
                      Cancelar
                    </button>
                    <button 
                      type="submit" 
                      className="btn btn-primary btn-sm px-3 fw-semibold shadow-sm"
                      disabled={editLoading}
                    >
                      {editLoading ? "Guardando..." : "Guardar Cambios"}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
