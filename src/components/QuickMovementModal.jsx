import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useBalance } from "../context/BalanceContext";
import { useQuickMovement } from "../context/QuickMovementContext";
import { useToast } from "../context/ToastContext";
import { useSubscription } from "../context/SubscriptionContext";
import { useCurrency } from "../context/CurrencyContext";
import { useFocusTrap } from "../hooks/useFocusTrap";
import { useDolar } from "../hooks/useDolar";
import { MESES, MONEDAS, formatoMoneda, sanitizeTextInput, getFechaHoyISO, formatoFechaVencimiento } from "../utils/formatters";
import { CATEGORIAS_GASTO, CATEGORIAS_INGRESO, CATEGORIAS_AHORRO } from "../utils/categories";
import { 
  addGastoUser, 
  addIngresoUser, 
  addAhorroDirectoUser, 
  addExtraccionUser 
} from "../services/dbService";
import { 
  addDemoGasto, 
  addDemoIngreso, 
  addDemoAhorro, 
  addDemoExtraccion 
} from "../services/demoData";
import { logActivity } from "../services/auditService";
import MonthYearSelect from "./MonthYearSelect";

export default function QuickMovementModal() {
  const { user, isDemo } = useAuth();
  const { montoActual } = useBalance();
  const { isOpen, activeTab, setActiveTab, closeQuickModal, notifyMovementSaved } = useQuickMovement();
  const { showToast } = useToast();
  const { subscription, openSubscriptionModal } = useSubscription();
  const { monedaPrincipal } = useCurrency();
  const { getRate } = useDolar();
  const modalRef = useFocusTrap(isOpen);

  const currentDate = new Date();
  const [mes, setMes] = useState(MESES[currentDate.getMonth()]);
  const [anio, setAnio] = useState(currentDate.getFullYear());

  const [descripcion, setDescripcion] = useState("");
  const [monto, setMonto] = useState("");
  const [categoriaGasto, setCategoriaGasto] = useState("Supermercado");
  const [categoriaIngreso, setCategoriaIngreso] = useState("Sueldo");
  const [categoriaAhorro, setCategoriaAhorro] = useState("Emergencia");
  const [monedaAhorro, setMonedaAhorro] = useState(monedaPrincipal || "ARS");

  useEffect(() => {
    if (isOpen) {
      setMonedaAhorro(monedaPrincipal || "ARS");
    }
  }, [isOpen, monedaPrincipal]);
  const [modoAhorroIngreso, setModoAhorroIngreso] = useState("porcentaje");
  const [porcentajeAhorro, setPorcentajeAhorro] = useState(0);
  const [montoAhorroFijoIngreso, setMontoAhorroFijoIngreso] = useState("");
  const [tipoAhorro, setTipoAhorro] = useState("agregar");
  const [afectaSaldo, setAfectaSaldo] = useState(true);
  const [montoSaldoCustom, setMontoSaldoCustom] = useState("");
  const [tieneVencimientoGasto, setTieneVencimientoGasto] = useState(false);
  const [fechaVencimientoGasto, setFechaVencimientoGasto] = useState(getFechaHoyISO());
  const [estadoPagoGasto, setEstadoPagoGasto] = useState("pendiente");
  const [loading, setLoading] = useState(false);

  if (!isOpen || !user) return null;

  const monedaCuenta = monedaPrincipal || "ARS";

  const calcularEquivalenteSaldo = (cantidad, monedaOrigen, monedaDestino) => {
    if (!cantidad || cantidad <= 0) return 0;
    if (monedaOrigen === monedaDestino) return cantidad;
    const rateOrigen = getRate ? getRate(monedaOrigen) : 1;
    const rateDestino = getRate ? getRate(monedaDestino) : 1;
    if (!rateOrigen || !rateDestino) return cantidad;
    const enUSD = cantidad / rateOrigen;
    return Math.round(enUSD * rateDestino * 100) / 100;
  };

  const resetFields = () => {
    setDescripcion("");
    setMonto("");
    setModoAhorroIngreso("porcentaje");
    setPorcentajeAhorro(0);
    setMontoAhorroFijoIngreso("");
    setTipoAhorro("agregar");
    setAfectaSaldo(true);
    setMontoSaldoCustom("");
    setTieneVencimientoGasto(false);
    setEstadoPagoGasto("pendiente");
  };

  const handleClose = () => {
    resetFields();
    closeQuickModal();
  };

  const addQuickAmount = (val) => {
    const current = parseFloat(monto) || 0;
    setMonto((current + val).toString());
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (subscription?.isExpired) {
      showToast("Tu periodo de prueba ha finalizado. Suscríbete para agregar nuevos movimientos.", "warning");
      openSubscriptionModal();
      return;
    }
    const montoNum = parseFloat(monto);

    if (isNaN(montoNum) || montoNum <= 0) {
      showToast("Ingresa un monto válido mayor a 0.", "warning");
      return;
    }

    setLoading(true);

    try {
      if (activeTab === "gasto") {
        const descFinal = sanitizeTextInput(descripcion) || categoriaGasto;
        const payloadGasto = {
          descripcion: descFinal,
          monto: montoNum,
          moneda: monedaCuenta,
          categoria: categoriaGasto
        };

        if (tieneVencimientoGasto) {
          payloadGasto.fechaVencimiento = fechaVencimientoGasto;
          payloadGasto.estadoPago = estadoPagoGasto;
        } else {
          payloadGasto.estadoPago = "pagado";
        }

        if (isDemo) {
          addDemoGasto(mes, anio, payloadGasto);
        } else {
          await addGastoUser(user.uid, {
            mes,
            anio,
            ...payloadGasto
          });
        }
        await logActivity(user?.uid, isDemo, {
          action: tieneVencimientoGasto && estadoPagoGasto === "pendiente" ? "PROGRAMAR_VENCIMIENTO" : "CREAR_GASTO",
          category: "GASTOS",
          details: tieneVencimientoGasto && estadoPagoGasto === "pendiente"
            ? `Vencimiento rápido programado: ${descFinal} (${categoriaGasto}) para ${formatoFechaVencimiento(fechaVencimientoGasto)}`
            : `Gasto rápido: ${descFinal} (${categoriaGasto})`,
          amount: montoNum,
          currency: "ARS"
        });

        if (tieneVencimientoGasto && estadoPagoGasto === "pendiente") {
          showToast(`Vencimiento programado para el ${formatoFechaVencimiento(fechaVencimientoGasto)}.`, "info");
        } else {
          showToast(`Gasto de $${montoNum.toLocaleString()} registrado.`, "success");
        }
      } else if (activeTab === "ingreso") {
        const descFinal = sanitizeTextInput(descripcion) || categoriaIngreso;
        let ahorroFinal = 0;
        let porcentajeFinal = 0;

        if (modoAhorroIngreso === "monto") {
          const fijo = parseFloat(montoAhorroFijoIngreso) || 0;
          ahorroFinal = Math.min(montoNum, fijo);
          porcentajeFinal = montoNum > 0 ? (ahorroFinal / montoNum) * 100 : 0;
        } else {
          porcentajeFinal = Number(porcentajeAhorro || 0);
          ahorroFinal = (montoNum * porcentajeFinal) / 100;
        }

        if (isDemo) {
          addDemoIngreso(mes, anio, {
            descripcion: descFinal,
            montoBruto: montoNum,
            moneda: monedaCuenta,
            ahorro: ahorroFinal,
            montoAhorro: ahorroFinal,
            porcentajeAhorro: porcentajeFinal,
            categoria: categoriaIngreso
          });
        } else {
          await addIngresoUser(user.uid, {
            mes,
            anio,
            descripcion: descFinal,
            montoBruto: montoNum,
            moneda: monedaCuenta,
            montoAhorro: ahorroFinal,
            porcentajeAhorro: porcentajeFinal,
            categoria: categoriaIngreso
          });
        }
        await logActivity(user?.uid, isDemo, {
          action: "CREAR_INGRESO",
          category: "INGRESOS",
          details: `Ingreso rápido: ${descFinal} (${categoriaIngreso})`,
          amount: montoNum,
          currency: "ARS"
        });
        showToast(`Ingreso registrado correctamente.`, "success");
      } else if (activeTab === "ahorro") {
        const descFinal = sanitizeTextInput(descripcion) || `${tipoAhorro === 'agregar' ? 'Aporte a' : 'Extracción de'} ${categoriaAhorro}`;
        const esMismaMoneda = monedaAhorro === monedaCuenta;
        const equivAuto = calcularEquivalenteSaldo(montoNum, monedaAhorro, monedaCuenta);
        const impactoSaldoNum = !afectaSaldo
          ? 0
          : (esMismaMoneda ? montoNum : (montoSaldoCustom !== "" ? parseFloat(montoSaldoCustom) || 0 : equivAuto));

        if (afectaSaldo && impactoSaldoNum <= 0) {
          showToast(`Ingresa un equivalente válido en ${monedaCuenta} para ajustar tu Saldo Disponible.`, "warning");
          setLoading(false);
          return;
        }

        if (tipoAhorro === "agregar") {
          if (isDemo) {
            addDemoAhorro(mes, anio, montoNum, monedaAhorro, categoriaAhorro, descFinal, afectaSaldo, impactoSaldoNum);
          } else {
            await addAhorroDirectoUser(user.uid, { 
              mes, 
              anio, 
              monto: montoNum,
              moneda: monedaAhorro,
              categoria: categoriaAhorro,
              descripcion: descFinal,
              afectaSaldo,
              montoSaldoImpacto: impactoSaldoNum
            });
          }
          await logActivity(user?.uid, isDemo, {
            action: "CREAR_AHORRO",
            category: "AHORROS",
            details: afectaSaldo
              ? `Transferencia desde saldo a ahorro: ${descFinal} (-${formatoMoneda(impactoSaldoNum, monedaCuenta)} de saldo)`
              : `Aporte rápido: ${descFinal}`,
            amount: montoNum,
            currency: monedaAhorro
          });
          showToast(
            afectaSaldo
              ? `Se transfirieron ${formatoMoneda(montoNum, monedaAhorro)} a ${categoriaAhorro} (descontado de tu Saldo Disponible).`
              : `Se agregaron ${formatoMoneda(montoNum, monedaAhorro)} a ${categoriaAhorro}.`,
            "success"
          );
        } else {
          if (isDemo) {
            addDemoExtraccion(mes, anio, montoNum, monedaAhorro, categoriaAhorro, descFinal, afectaSaldo, impactoSaldoNum);
          } else {
            await addExtraccionUser(user.uid, { 
              mes, 
              anio, 
              monto: montoNum,
              moneda: monedaAhorro,
              categoria: categoriaAhorro,
              descripcion: descFinal,
              afectaSaldo,
              montoSaldoImpacto: impactoSaldoNum
            });
          }
          await logActivity(user?.uid, isDemo, {
            action: "EXTRAER_AHORRO",
            category: "AHORROS",
            details: afectaSaldo
              ? `Extracción hacia saldo disponible: ${descFinal} (+${formatoMoneda(impactoSaldoNum, monedaCuenta)} a saldo)`
              : `Extracción rápida: ${descFinal}`,
            amount: montoNum,
            currency: monedaAhorro
          });
          showToast(
            afectaSaldo
              ? `Se extrajeron ${formatoMoneda(montoNum, monedaAhorro)} hacia tu Saldo Disponible.`
              : `Extracción de ${formatoMoneda(montoNum, monedaAhorro)} registrada.`,
            "info"
          );
        }
      }

      notifyMovementSaved();
      handleClose();
    } catch (error) {
      console.error("Error al registrar movimiento:", error);
      showToast("Error al guardar: " + error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const montoNum = parseFloat(monto) || 0;
  let ahorroCalculado = 0;
  let porcentajeCalculado = 0;

  if (modoAhorroIngreso === "monto") {
    ahorroCalculado = Math.min(montoNum, parseFloat(montoAhorroFijoIngreso) || 0);
    porcentajeCalculado = montoNum > 0 ? (ahorroCalculado / montoNum) * 100 : 0;
  } else {
    porcentajeCalculado = Number(porcentajeAhorro || 0);
    ahorroCalculado = (montoNum * porcentajeCalculado) / 100;
  }

  const netoCalculado = Math.max(0, montoNum - ahorroCalculado);

  return (
    <div 
      ref={modalRef}
      className="modal fade show d-block" 
      tabIndex="-1" 
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-movement-title"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.6)", zIndex: 1055 }}
    >
      <div className="modal-dialog modal-dialog-centered">
        <div className="modal-content shadow-lg border-0">
          
          <div className="modal-header border-bottom pb-2 pt-3 flex-column align-items-stretch">
            <div className="d-flex justify-content-between align-items-center w-100 mb-2">
              <h5 className="modal-title fw-bold text-dark d-flex align-items-center gap-2" id="quick-movement-title">
                <i className="bi bi-plus-circle text-success"></i>
                Nuevo movimiento
              </h5>
              <button 
                type="button" 
                className="btn-close" 
                onClick={handleClose} 
                disabled={loading}
                aria-label="Cerrar ventana de nuevo movimiento"
              ></button>
            </div>

            <div className="btn-group w-100 p-1 rounded-3 quick-tabs-container border" role="group">
              <button 
                type="button" 
                className={`btn btn-sm fw-semibold rounded-2 quick-tab-btn ${activeTab === 'gasto' ? 'active-gasto shadow-sm' : 'text-decoration-none'}`}
                onClick={() => setActiveTab('gasto')}
                disabled={loading}
              >
                <i className="bi bi-arrow-down-circle me-1"></i> Gasto
              </button>
              <button 
                type="button" 
                className={`btn btn-sm fw-semibold rounded-2 quick-tab-btn ${activeTab === 'ingreso' ? 'active-ingreso shadow-sm' : 'text-decoration-none'}`}
                onClick={() => setActiveTab('ingreso')}
                disabled={loading}
              >
                <i className="bi bi-arrow-up-circle me-1"></i> Ingreso
              </button>
              <button 
                type="button" 
                className={`btn btn-sm fw-semibold rounded-2 quick-tab-btn ${activeTab === 'ahorro' ? 'active-ahorro shadow-sm' : 'text-decoration-none'}`}
                onClick={() => setActiveTab('ahorro')}
                disabled={loading}
              >
                <i className="bi bi-piggy-bank me-1"></i> Ahorro
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="modal-body pt-3">
              <MonthYearSelect mes={mes} setMes={setMes} anio={anio} setAnio={setAnio} />

              {activeTab === "gasto" && (
                <>
                  <div className="mb-3">
                    <label className="form-label small fw-bold text-muted mb-1 d-block">
                      Categoría
                    </label>
                    <div className="d-flex flex-wrap gap-1 mb-2">
                      {CATEGORIAS_GASTO.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          className={`btn btn-sm px-2 py-1 rounded-pill d-flex align-items-center gap-1 small ${categoriaGasto === cat.id ? 'fw-bold border-2' : 'opacity-75'}`}
                          style={{
                            backgroundColor: categoriaGasto === cat.id ? cat.bg : "#f1ede4",
                            color: cat.color,
                            borderColor: cat.border,
                            fontSize: "0.8rem"
                          }}
                          onClick={() => setCategoriaGasto(cat.id)}
                        >
                          <i className={`bi ${cat.icon}`}></i>
                          <span>{cat.nombre.split(" ")[0]}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-bold text-muted mb-1">
                      Descripción (opcional)
                    </label>
                    <input 
                      type="text" 
                      className="form-control" 
                      placeholder={`Ej. Compra en ${categoriaGasto}`}
                      value={descripcion}
                      onChange={(e) => setDescripcion(e.target.value)}
                      disabled={loading}
                    />
                  </div>

                  <div className="mb-3">
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <label className="form-label small fw-bold text-muted mb-0">
                        Monto del gasto
                      </label>
                      <div className="d-flex gap-1">
                        <button type="button" className="quick-amount-pill" onClick={() => addQuickAmount(1000)}>+1k</button>
                        <button type="button" className="quick-amount-pill" onClick={() => addQuickAmount(5000)}>+5k</button>
                        <button type="button" className="quick-amount-pill" onClick={() => addQuickAmount(10000)}>+10k</button>
                        <button type="button" className="quick-amount-pill" onClick={() => addQuickAmount(50000)}>+50k</button>
                      </div>
                    </div>
                    <div className="input-group">
                      <span className="input-group-text">$</span>
                      <input 
                        type="number" 
                        step="0.01" 
                        min="0.01"
                        className="form-control fs-5 fw-bold text-danger" 
                        placeholder="0.00"
                        value={monto}
                        onChange={(e) => setMonto(e.target.value)}
                        required
                        disabled={loading}
                        autoFocus
                      />
                    </div>
                    {Number(monto) > 0 && (
                      <div className="amount-preview-badge">
                        <i className="bi bi-tag text-danger"></i>
                        Vista previa: {formatoMoneda(Number(monto))}
                      </div>
                    )}
                  </div>

                  <div className="p-2 rounded-3 border mb-3" style={{ backgroundColor: "var(--bg-card-alt)", borderColor: "var(--border-subtle)" }}>
                    <div className="form-check form-switch d-flex align-items-center justify-content-between p-0 mb-0">
                      <label className="form-check-label fw-semibold text-dark small cursor-pointer" htmlFor="switchVencimientoQuick">
                        <i className="bi bi-calendar-event text-warning me-1"></i> ¿Asignar fecha de vencimiento?
                      </label>
                      <input 
                        className="form-check-input ms-2" 
                        type="checkbox" 
                        role="switch" 
                        id="switchVencimientoQuick" 
                        checked={tieneVencimientoGasto}
                        onChange={(e) => setTieneVencimientoGasto(e.target.checked)}
                        disabled={loading}
                      />
                    </div>

                    {tieneVencimientoGasto && (
                      <div className="mt-2 pt-2 border-top">
                        <div className="mb-2">
                          <label className="form-label text-muted small fw-semibold mb-1">
                            Fecha límite
                          </label>
                          <input 
                            type="date" 
                            className="form-control form-control-sm"
                            value={fechaVencimientoGasto}
                            onChange={(e) => setFechaVencimientoGasto(e.target.value)}
                            required={tieneVencimientoGasto}
                            disabled={loading}
                          />
                        </div>

                        <div>
                          <div className="btn-group w-100" role="group">
                            <button
                              type="button"
                              className={`btn btn-sm ${estadoPagoGasto === 'pendiente' ? 'btn-warning text-dark fw-bold shadow-sm' : 'btn-outline-secondary'}`}
                              onClick={() => setEstadoPagoGasto('pendiente')}
                              disabled={loading}
                            >
                              <i className="bi bi-clock-history me-1"></i> Pendiente
                            </button>
                            <button
                              type="button"
                              className={`btn btn-sm ${estadoPagoGasto === 'pagado' ? 'btn-success text-white fw-bold shadow-sm' : 'btn-outline-secondary'}`}
                              onClick={() => setEstadoPagoGasto('pagado')}
                              disabled={loading}
                            >
                              <i className="bi bi-check2-circle me-1"></i> Pagado
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}

              {activeTab === "ingreso" && (
                <>
                  <div className="mb-3">
                    <label className="form-label small fw-bold text-muted mb-1 d-block">
                      Origen del ingreso
                    </label>
                    <div className="d-flex flex-wrap gap-1 mb-2">
                      {CATEGORIAS_INGRESO.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          className={`btn btn-sm px-2 py-1 rounded-pill d-flex align-items-center gap-1 small ${categoriaIngreso === cat.id ? 'fw-bold border-2' : 'opacity-75'}`}
                          style={{
                            backgroundColor: categoriaIngreso === cat.id ? cat.bg : "#f1ede4",
                            color: cat.color,
                            borderColor: cat.border,
                            fontSize: "0.8rem"
                          }}
                          onClick={() => setCategoriaIngreso(cat.id)}
                        >
                          <i className={`bi ${cat.icon}`}></i>
                          <span>{cat.nombre.split(" ")[0]}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-bold text-muted mb-1">
                      Descripción (opcional)
                    </label>
                    <input 
                      type="text" 
                      className="form-control" 
                      placeholder={`Ej. Cobro por ${categoriaIngreso}`}
                      value={descripcion}
                      onChange={(e) => setDescripcion(e.target.value)}
                      disabled={loading}
                    />
                  </div>

                  <div className="mb-3">
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <label className="form-label small fw-bold text-muted mb-0">
                        Monto bruto
                      </label>
                      <div className="d-flex gap-1">
                        <button type="button" className="quick-amount-pill" onClick={() => addQuickAmount(10000)}>+10k</button>
                        <button type="button" className="quick-amount-pill" onClick={() => addQuickAmount(50000)}>+50k</button>
                        <button type="button" className="quick-amount-pill" onClick={() => addQuickAmount(100000)}>+100k</button>
                      </div>
                    </div>
                    <div className="input-group">
                      <span className="input-group-text">$</span>
                      <input 
                        type="number" 
                        step="0.01" 
                        min="0.01"
                        className="form-control fs-5 fw-bold text-success" 
                        placeholder="0.00"
                        value={monto}
                        onChange={(e) => setMonto(e.target.value)}
                        required
                        disabled={loading}
                        autoFocus
                      />
                    </div>
                    {Number(monto) > 0 && (
                      <div className="amount-preview-badge">
                        <i className="bi bi-tag text-success"></i>
                        Vista previa: {formatoMoneda(Number(monto))}
                      </div>
                    )}
                  </div>

                  <div className="mb-3">
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <label className="form-label small fw-bold text-muted mb-0">
                        Apartar para ahorro
                      </label>
                      <div className="btn-group btn-group-sm" role="group">
                        <button
                          type="button"
                          className={`btn btn-sm ${modoAhorroIngreso === "porcentaje" ? "btn-success" : "btn-outline-secondary"}`}
                          onClick={() => setModoAhorroIngreso("porcentaje")}
                          style={{ fontSize: "0.72rem", padding: "0.15rem 0.5rem" }}
                        >
                          % Porcentaje
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${modoAhorroIngreso === "monto" ? "btn-success" : "btn-outline-secondary"}`}
                          onClick={() => setModoAhorroIngreso("monto")}
                          style={{ fontSize: "0.72rem", padding: "0.15rem 0.5rem" }}
                        >
                          $ Dinero fijo
                        </button>
                      </div>
                    </div>

                    {modoAhorroIngreso === "porcentaje" ? (
                      <div>
                        <select 
                          className="form-select form-select-sm"
                          value={porcentajeAhorro}
                          onChange={(e) => setPorcentajeAhorro(Number(e.target.value))}
                          disabled={loading}
                        >
                          <option value="0">0% - Sin ahorro</option>
                          <option value="5">5% para ahorro</option>
                          <option value="10">10% para ahorro</option>
                          <option value="15">15% para ahorro</option>
                          <option value="20">20% para ahorro</option>
                          <option value="25">25% para ahorro</option>
                          <option value="30">30% para ahorro</option>
                        </select>
                        {montoNum > 0 && porcentajeAhorro > 0 && (
                          <div className="small text-muted mt-1">
                            Equivale a: <strong className="text-warning">${ahorroCalculado.toFixed(2)}</strong>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div>
                        <div className="input-group input-group-sm">
                          <span className="input-group-text">$</span>
                          <input 
                            type="number" 
                            step="0.01" 
                            min="0"
                            max={montoNum > 0 ? montoNum : undefined}
                            className="form-control text-warning fw-bold" 
                            placeholder="Monto exacto a apartar (ej. 50000)"
                            value={montoAhorroFijoIngreso}
                            onChange={(e) => setMontoAhorroFijoIngreso(e.target.value)}
                            disabled={loading}
                          />
                        </div>
                        {montoNum > 0 && parseFloat(montoAhorroFijoIngreso) > 0 && (
                          <div className="small text-muted mt-1 d-flex justify-content-between">
                            <span>Representa el: <strong className="text-warning">{porcentajeCalculado.toFixed(1)}%</strong> del ingreso</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {montoNum > 0 && ahorroCalculado > 0 && (
                    <div className="p-2 rounded-3 border small mb-2" style={{ backgroundColor: "var(--bg-card-alt)", borderColor: "var(--border-subtle)" }}>
                      <div className="d-flex justify-content-between text-muted">
                        <span>Disponible: <strong className="text-success">${netoCalculado.toFixed(2)}</strong></span>
                        <span>Ahorro ({porcentajeCalculado.toFixed(1)}%): <strong className="text-warning">${ahorroCalculado.toFixed(2)}</strong></span>
                      </div>
                    </div>
                  )}
                </>
              )}

              {activeTab === "ahorro" && (
                <>
                  <div className="mb-3">
                    <label className="form-label small fw-bold text-muted mb-1">Tipo de operación</label>
                    <div className="btn-group w-100" role="group">
                      <input 
                        type="radio" 
                        className="btn-check" 
                        name="tipoAhorro" 
                        id="opcAgregar" 
                        checked={tipoAhorro === "agregar"} 
                        onChange={() => setTipoAhorro("agregar")} 
                      />
                      <label className="btn btn-outline-success btn-sm fw-semibold" htmlFor="opcAgregar">
                        <i className="bi bi-plus-circle me-1"></i> Aportar ahorro
                      </label>

                      <input 
                        type="radio" 
                        className="btn-check" 
                        name="tipoAhorro" 
                        id="opcExtraer" 
                        checked={tipoAhorro === "extraer"} 
                        onChange={() => setTipoAhorro("extraer")} 
                      />
                      <label className="btn btn-outline-danger btn-sm fw-semibold" htmlFor="opcExtraer">
                        <i className="bi bi-dash-circle me-1"></i> Extraer de ahorros
                      </label>
                    </div>
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-bold text-muted mb-1 d-block">
                      Tipo de moneda
                    </label>
                    <div className="d-flex flex-wrap gap-2">
                      {MONEDAS.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          className={`btn btn-sm px-2 py-1 rounded-pill fw-semibold ${monedaAhorro === m.id ? 'btn-primary shadow-sm' : 'btn-outline-secondary'}`}
                          style={{ fontSize: "0.82rem" }}
                          onClick={() => {
                            setMonedaAhorro(m.id);
                            setMontoSaldoCustom("");
                          }}
                          disabled={loading}
                        >
                          <span className="me-1">{m.flag}</span>
                          {m.id} ({m.simbolo})
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-bold text-muted mb-1 d-block">
                      Meta / Destino del ahorro
                    </label>
                    <div className="d-flex flex-wrap gap-1">
                      {CATEGORIAS_AHORRO.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          className={`btn btn-sm px-2 py-1 rounded-pill d-flex align-items-center gap-1 small ${categoriaAhorro === cat.id ? 'fw-bold border-2 shadow-sm' : 'opacity-80'}`}
                          style={{
                            backgroundColor: categoriaAhorro === cat.id ? cat.bg : "#f1ede4",
                            color: cat.color,
                            borderColor: cat.border,
                            fontSize: "0.82rem"
                          }}
                          onClick={() => setCategoriaAhorro(cat.id)}
                          disabled={loading}
                        >
                          <i className={`bi ${cat.icon}`}></i>
                          <span>{cat.nombre.split(" ")[0]}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-bold text-muted mb-1">
                      Descripción (opcional)
                    </label>
                    <input 
                      type="text" 
                      className="form-control" 
                      placeholder={`Ej. Aporte para ${categoriaAhorro}`}
                      value={descripcion}
                      onChange={(e) => setDescripcion(e.target.value)}
                      disabled={loading}
                    />
                  </div>

                  <div className="mb-3">
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <label className="form-label small fw-bold text-muted mb-0">
                        Monto {tipoAhorro === "agregar" ? "a ahorrar" : "a extraer"}
                      </label>
                      <div className="d-flex gap-1">
                        {["ARS", "CLP", "COP"].includes(monedaAhorro) ? (
                          <>
                            <button type="button" className="quick-amount-pill" onClick={() => addQuickAmount(1000)}>+1k</button>
                            <button type="button" className="quick-amount-pill" onClick={() => addQuickAmount(5000)}>+5k</button>
                            <button type="button" className="quick-amount-pill" onClick={() => addQuickAmount(10000)}>+10k</button>
                          </>
                        ) : (
                          <>
                            <button type="button" className="quick-amount-pill" onClick={() => addQuickAmount(10)}>+10</button>
                            <button type="button" className="quick-amount-pill" onClick={() => addQuickAmount(50)}>+50</button>
                            <button type="button" className="quick-amount-pill" onClick={() => addQuickAmount(100)}>+100</button>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="input-group">
                      <span className="input-group-text fw-bold">
                        {MONEDAS.find((m) => m.id === monedaAhorro)?.simbolo || "$"}
                      </span>
                      <input 
                        type="number" 
                        step="0.01" 
                        min="0.01"
                        className={`form-control fs-5 fw-bold ${tipoAhorro === 'agregar' ? 'text-warning' : 'text-danger'}`}
                        placeholder="0.00"
                        value={monto}
                        onChange={(e) => setMonto(e.target.value)}
                        required
                        disabled={loading}
                        autoFocus
                      />
                    </div>
                    {Number(monto) > 0 && (
                      <div className="amount-preview-badge">
                        <i className="bi bi-tag text-warning"></i>
                        Vista previa: {formatoMoneda(Number(monto), monedaAhorro)}
                      </div>
                    )}
                  </div>

                  {(() => {
                    const esMismaMoneda = monedaAhorro === monedaCuenta;
                    const equivSugerido = calcularEquivalenteSaldo(montoNum, monedaAhorro, monedaCuenta);
                    const impactoPreview = esMismaMoneda
                      ? montoNum
                      : (montoSaldoCustom !== "" ? parseFloat(montoSaldoCustom) || 0 : equivSugerido);
                    const saldoActualNum = Number(montoActual || 0);
                    const saldoProyectado = tipoAhorro === "agregar"
                      ? saldoActualNum - impactoPreview
                      : saldoActualNum + impactoPreview;
                    const excedeSaldo = tipoAhorro === "agregar" && afectaSaldo && impactoPreview > saldoActualNum;

                    return (
                      <div className="p-3 rounded-3 border mb-2" style={{ backgroundColor: "var(--bg-card-alt)", borderColor: "var(--border-subtle)" }}>
                        <div className="form-check form-switch d-flex align-items-start gap-2 mb-0">
                          <input
                            className="form-check-input mt-1 flex-shrink-0"
                            type="checkbox"
                            role="switch"
                            id="switchAfectaSaldo"
                            checked={afectaSaldo}
                            onChange={(e) => setAfectaSaldo(e.target.checked)}
                            disabled={loading}
                            style={{ cursor: "pointer" }}
                          />
                          <label className="form-check-label small" htmlFor="switchAfectaSaldo" style={{ cursor: "pointer" }}>
                            <strong className="d-block text-dark">
                              <i className="bi bi-arrow-left-right text-primary me-1"></i>
                              {tipoAhorro === "agregar"
                                ? "Descontar de mi Saldo Disponible"
                                : "Sumar a mi Saldo Disponible"}
                            </strong>
                            <span className="text-muted" style={{ fontSize: "0.76rem" }}>
                              {tipoAhorro === "agregar"
                                ? "Transfiere plata de tu sueldo al ahorro sin contarlo como gasto."
                                : "Pasa este dinero de tu ahorro a tu saldo para usarlo en el mes."}
                            </span>
                          </label>
                        </div>

                        {afectaSaldo && !esMismaMoneda && (
                          <div className="mt-2 pt-2 border-top">
                            <label className="form-label small text-muted fw-semibold mb-1" style={{ fontSize: "0.76rem" }}>
                              Equivalente en {monedaCuenta} a {tipoAhorro === "agregar" ? "descontar" : "sumar"} del saldo
                            </label>
                            <div className="input-group input-group-sm">
                              <span className="input-group-text fw-bold">
                                {MONEDAS.find((m) => m.id === monedaCuenta)?.simbolo || "$"}
                              </span>
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                className="form-control fw-semibold"
                                placeholder={equivSugerido > 0 ? equivSugerido.toFixed(2) : "0.00"}
                                value={montoSaldoCustom}
                                onChange={(e) => setMontoSaldoCustom(e.target.value)}
                                disabled={loading}
                              />
                            </div>
                          </div>
                        )}

                        {afectaSaldo && montoNum > 0 && (
                          <div className="mt-2 pt-2 border-top d-flex flex-column gap-1" style={{ fontSize: "0.78rem" }}>
                            <div className="d-flex justify-content-between align-items-center text-muted">
                              <span>Saldo Disponible actual:</span>
                              <strong className="text-dark">{formatoMoneda(saldoActualNum, monedaCuenta)}</strong>
                            </div>
                            <div className="d-flex justify-content-between align-items-center text-muted">
                              <span>Nuevo Saldo Disponible:</span>
                              <strong className={saldoProyectado < 0 ? "text-danger" : "text-success"}>
                                {formatoMoneda(saldoProyectado, monedaCuenta)}
                              </strong>
                            </div>
                            {excedeSaldo && (
                              <div className="text-warning small d-flex align-items-center gap-1 mt-1" style={{ fontSize: "0.73rem" }}>
                                <i className="bi bi-exclamation-triangle-fill"></i>
                                <span>El monto supera tu saldo actual (quedará en negativo).</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </>
              )}
            </div>

            <div className="modal-footer border-top pt-2">
              <button 
                type="button" 
                className="btn btn-secondary btn-sm" 
                onClick={handleClose}
                disabled={loading}
              >
                Cancelar
              </button>
              <button 
                type="submit" 
                className={`btn btn-sm px-4 fw-semibold shadow-sm ${
                  activeTab === 'gasto' ? 'btn-danger' :
                  activeTab === 'ingreso' ? 'btn-success' :
                  tipoAhorro === 'agregar' ? 'btn-warning text-white' : 'btn-danger'
                }`}
                disabled={loading}
              >
                {loading ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-1" role="status"></span>
                    Guardando...
                  </>
                ) : (
                  <>
                    <i className="bi bi-check2-circle me-1"></i>
                    {activeTab === 'gasto' && "Guardar gasto"}
                    {activeTab === 'ingreso' && "Guardar ingreso"}
                    {activeTab === 'ahorro' && (tipoAhorro === 'agregar' ? "Guardar ahorro" : "Confirmar extracción")}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

