import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { usePrivacy } from "../context/PrivacyContext";
import { useSecurity } from "../context/SecurityContext";
import { useQuickMovement } from "../context/QuickMovementContext";
import { useSubscription } from "../context/SubscriptionContext";
import { 
  getDemoIngresos, 
  updateDemoIngreso, 
  deleteDemoIngreso 
} from "../services/demoData";
import { 
  getIngresosUser, 
  updateIngresoUser, 
  deleteIngresoUser 
} from "../services/dbService";
import { logActivity } from "../services/auditService";
import { MESES, formatoMoneda } from "../utils/formatters";
import { CATEGORIAS_INGRESO, getCategoriaIngreso } from "../utils/categories";
import MonthYearSelect from "../components/MonthYearSelect";
import Loader from "../components/Loader";
import SponsorBanner from "../components/SponsorBanner";
import { exportIngresosToCSV, printFinancialReport } from "../utils/exportUtils";
import { useFocusTrap } from "../hooks/useFocusTrap";

export default function ConsultarIngreso() {
  const { user, isDemo } = useAuth();
  const { showToast } = useToast();
  const { isPrivate, maskAmount } = usePrivacy();
  const { requestConfirmation } = useSecurity();
  const { movementCounter } = useQuickMovement();
  const { subscription, openSubscriptionModal } = useSubscription();
  const currentDate = new Date();
  const [mes, setMes] = useState(MESES[currentDate.getMonth()]);
  const [anio, setAnio] = useState(currentDate.getFullYear());
  const [ingresos, setIngresos] = useState(null);
  const [loading, setLoading] = useState(false);

  const [filtroTexto, setFiltroTexto] = useState("");
  const [filtroCategoria, setFiltroCategoria] = useState("todas");

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [editDescripcion, setEditDescripcion] = useState("");
  const [editCategoria, setEditCategoria] = useState("Sueldo");
  const [editMonto, setEditMonto] = useState("");
  const [editLoading, setEditLoading] = useState(false);
  const editModalRef = useFocusTrap(editModalOpen);

  useEffect(() => {
    if (!editModalOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !editLoading) {
        setEditModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editModalOpen, editLoading]);

  const consultarIngreso = useCallback(async () => {
    if (!user && !isDemo) return;
    setLoading(true);

    try {
      if (isDemo) {
        const lista = getDemoIngresos(mes, anio);
        setIngresos(lista);
      } else {
        const lista = await getIngresosUser(user.uid, mes, anio);
        setIngresos(lista);
      }
    } catch (error) {
      console.error("Error al obtener ingresos:", error);
      showToast("Error al consultar ingresos: " + error.message, "error");
    } finally {
      setLoading(false);
    }
  }, [isDemo, mes, anio, user, showToast]);

  useEffect(() => {
    consultarIngreso();
  }, [consultarIngreso, movementCounter]);

  const handleOpenEdit = (item) => {
    if (!item) return;
    if (subscription?.isExpired) {
      showToast("Tu periodo de prueba ha finalizado. Suscríbete a FinTrack Pro para editar transacciones.", "warning");
      openSubscriptionModal();
      return;
    }
    setEditingItem(item);
    setEditDescripcion(item.descripcion);
    setEditCategoria(item.categoria || "Sueldo");
    setEditMonto(item.monto.toString());
    setEditModalOpen(true);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    const montoNum = parseFloat(editMonto);

    if (!editDescripcion.trim() || isNaN(montoNum) || montoNum <= 0) {
      showToast("Por favor ingresa una descripción y un monto válido.", "warning");
      return;
    }

    setEditLoading(true);

    try {
      if (isDemo) {
        updateDemoIngreso(mes, anio, editingItem.id, {
          id: editingItem.id,
          descripcion: editDescripcion.trim(),
          monto: montoNum,
          categoria: editCategoria
        });
        setIngresos(getDemoIngresos(mes, anio));
      } else {
        await updateIngresoUser(user.uid, editingItem.id, {
          mes,
          anio,
          descripcion: editDescripcion.trim(),
          monto: montoNum,
          montoAnterior: editingItem.monto,
          categoria: editCategoria
        });
        await consultarIngreso();
      }

      await logActivity(user?.uid, isDemo, {
        action: "MODIFICAR_INGRESO",
        category: "INGRESOS",
        details: `Ingreso modificado: "${editDescripcion.trim()}"`,
        amount: montoNum,
        currency: "ARS"
      });

      showToast("Ingreso actualizado con éxito.", "success");
      setEditModalOpen(false);
    } catch (error) {
      console.error("Error al guardar edición de ingreso:", error);
      showToast("Hubo un error al actualizar el ingreso: " + error.message, "error");
    } finally {
      setEditLoading(false);
    }
  };

  const handleEliminarIngreso = (item) => {
    if (!item) return;
    if (subscription?.isExpired) {
      showToast("Tu periodo de prueba ha finalizado. Suscríbete a FinTrack Pro para eliminar transacciones.", "warning");
      openSubscriptionModal();
      return;
    }

    const ahorroItem = Number(item.ahorro || 0);
    const impactoTexto = ahorroItem > 0
      ? `Se deducirá ${formatoMoneda(item.monto)} de tu Saldo Disponible y ${formatoMoneda(ahorroItem)} de tu Total Ahorrado.`
      : `Se deducirá ${formatoMoneda(item.monto)} de tu Saldo Disponible.`;

    requestConfirmation({
      title: "¿Eliminar este ingreso?",
      message: `Estás a punto de eliminar "${item.descripcion}". Esta acción descontará este ingreso de tus balances.`,
      impact: impactoTexto,
      confirmText: "Sí, eliminar ingreso",
      danger: true,
      onConfirm: async () => {
        setLoading(true);
        try {
          if (isDemo) {
            deleteDemoIngreso(mes, anio, item.id);
            setIngresos(getDemoIngresos(mes, anio));
          } else {
            await deleteIngresoUser(user.uid, item.id, {
              mes,
              anio,
              monto: item.monto
            });
            await consultarIngreso();
          }

          await logActivity(user?.uid, isDemo, {
            action: "ELIMINAR_INGRESO",
            category: "INGRESOS",
            details: `Ingreso eliminado: "${item.descripcion}"`,
            amount: item.monto,
            currency: "ARS"
          });

          showToast("Ingreso eliminado correctamente.", "info");
        } catch (error) {
          console.error("Error al eliminar ingreso:", error);
          showToast("Hubo un error al eliminar el ingreso: " + error.message, "error");
        } finally {
          setLoading(false);
        }
      }
    });
  };

  const getTimeValue = (i) => {
    if (i.fecha) {
      const t = new Date(i.fecha).getTime();
      if (!isNaN(t)) return t;
    }
    if (i.createdAt?.toMillis) return i.createdAt.toMillis();
    if (i.createdAt) {
      const t = new Date(i.createdAt).getTime();
      if (!isNaN(t)) return t;
    }
    return 0;
  };

  const ingresosFiltrados = (ingresos || [])
    .filter((i) => {
      const coincideTexto = !filtroTexto.trim() || 
        i.descripcion.toLowerCase().includes(filtroTexto.toLowerCase()) ||
        (i.categoria && i.categoria.toLowerCase().includes(filtroTexto.toLowerCase()));
      const coincideCat = filtroCategoria === "todas" || 
        (i.categoria || "Sueldo").toLowerCase() === filtroCategoria.toLowerCase();
      return coincideTexto && coincideCat;
    })
    .sort((a, b) => getTimeValue(b) - getTimeValue(a));

  const sumaIngresos = ingresosFiltrados.reduce((acc, ing) => acc + (Number(ing.monto) || 0), 0);

  return (
    <div className="fade-in d-flex flex-column align-items-center flex-grow-1 p-3">
      <div className="container d-flex flex-wrap justify-content-center gap-4">
        <div className="card-consulta p-4 rounded-4 shadow-sm border">
          <p className="tituloCard text-dark d-flex align-items-center gap-2">
            <i className="bi bi-funnel text-success"></i> Filtrar Ingresos
          </p>
          <MonthYearSelect mes={mes} setMes={setMes} anio={anio} setAnio={setAnio} />
          <button 
            className="btn btn-success w-100 py-2 fw-semibold shadow-sm" 
            type="button" 
            onClick={consultarIngreso}
            disabled={loading}
          >
            <i className="bi bi-search me-1"></i>
            {loading ? "Consultando..." : "Consultar"}
          </button>
        </div>

        <div className="consulta p-4 rounded-4 shadow-sm border">
          {loading && <Loader />}

          {!loading && ingresos === null && (
            <div className="text-center text-muted p-5">
              <i className="bi bi-cash-stack fs-1 text-secondary opacity-50 mb-2 d-block"></i>
              <p className="mb-0">Selecciona el mes y año para consultar tus ingresos registrados.</p>
            </div>
          )}

          {!loading && ingresos !== null && ingresos.length === 0 && (
            <div className="text-center p-5">
              <i className="bi bi-inbox fs-1 text-muted mb-3 d-block opacity-50"></i>
              <h5 className="text-dark">Sin ingresos en {mes} {anio}</h5>
              <p className="text-muted small mb-3">No tienes ningún ingreso registrado en este período.</p>
              <Link to="/ingresos/nuevo" className="btn btn-sm btn-outline-success">
                <i className="bi bi-plus-circle me-1"></i> Agregar primer ingreso
              </Link>
            </div>
          )}

          {!loading && ingresos !== null && ingresos.length > 0 && (
            <div>
              <div className="print-header">
                <h1>FinTrack — Reporte de Ingresos</h1>
                <p>Período: <strong>{mes} {anio}</strong> | Total Ingresos: <strong>{formatoMoneda(sumaIngresos)}</strong> | Generado el {new Date().toLocaleDateString()}</p>
              </div>

              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 border-bottom pb-2">
                <div>
                  <h4 className="h5 fw-bold text-dark mb-0">Ingresos de {mes} {anio}</h4>
                  <span className="badge bg-success bg-opacity-10 text-success px-3 py-1 fs-6 mt-1">
                    Total: {maskAmount(formatoMoneda(sumaIngresos))}
                  </span>
                </div>

                <div className="d-flex align-items-center gap-2 no-print">
                  <button 
                    type="button" 
                    className="btn btn-outline-success btn-sm d-flex align-items-center gap-1 shadow-sm"
                    onClick={() => exportIngresosToCSV(ingresos, mes, anio)}
                    title="Descargar tabla en formato Excel (CSV)"
                  >
                    <i className="bi bi-file-earmark-excel"></i>
                    <span>Exportar Excel</span>
                  </button>
                  <button 
                    type="button" 
                    className="btn btn-outline-dark btn-sm d-flex align-items-center gap-1 shadow-sm"
                    onClick={printFinancialReport}
                    title="Imprimir reporte o guardar como PDF"
                  >
                    <i className="bi bi-printer"></i>
                    <span>PDF / Imprimir</span>
                  </button>
                </div>
              </div>

              <div className="row g-2 mb-3">
                <div className="col-12 col-md-7">
                  <div className="input-group input-group-sm">
                    <span className="input-group-text"><i className="bi bi-search" aria-hidden="true"></i></span>
                    <input 
                      type="text" 
                      className="form-control" 
                      placeholder="Buscar por descripción u origen..."
                      aria-label="Buscar ingresos por descripción u origen"
                      value={filtroTexto}
                      onChange={(e) => setFiltroTexto(e.target.value)}
                    />
                    {filtroTexto && (
                      <button 
                        type="button" 
                        className="btn btn-outline-secondary"
                        aria-label="Limpiar búsqueda de ingresos"
                        onClick={() => setFiltroTexto("")}
                      >
                        <i className="bi bi-x" aria-hidden="true"></i>
                      </button>
                    )}
                  </div>
                </div>
                <div className="col-12 col-md-5">
                  <select 
                    className="form-select form-select-sm"
                    aria-label="Filtrar ingresos por origen"
                    value={filtroCategoria}
                    onChange={(e) => setFiltroCategoria(e.target.value)}
                  >
                    <option value="todas">Todos los orígenes</option>
                    {CATEGORIAS_INGRESO.map((c) => (
                      <option key={c.id} value={c.id}>{c.nombre}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="d-md-none d-flex flex-column gap-2 mb-3">
                {ingresosFiltrados.length === 0 ? (
                  <div className="text-center text-muted py-4 small border rounded-4">
                    No se encontraron ingresos que coincidan con los filtros aplicados.
                  </div>
                ) : (
                  ingresosFiltrados.map((ingreso, index) => {
                    const cat = getCategoriaIngreso(ingreso.categoria);
                    return (
                      <div key={ingreso.id || index} className="mobile-tx-card shadow-sm">
                        <div className="d-flex align-items-start justify-content-between gap-2">
                          <div className="d-flex align-items-center gap-2 min-width-0">
                            <div
                              className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                              style={{ width: "32px", height: "32px", backgroundColor: cat.bg, color: cat.color }}
                              title={cat.nombre}
                            >
                              <i className={`bi ${cat.icon}`}></i>
                            </div>
                            <div className="min-width-0">
                              <div className="fw-semibold text-dark small text-truncate">{ingreso.descripcion}</div>
                              <span
                                className="badge px-2 py-0 rounded-pill mt-1"
                                style={{
                                  backgroundColor: cat.bg,
                                  color: cat.color,
                                  border: `1px solid ${cat.border}`,
                                  fontSize: "0.68rem"
                                }}
                              >
                                {cat.nombre}
                              </span>
                            </div>
                          </div>
                          <div className={`text-success fw-bold tabular-nums text-nowrap flex-shrink-0 ${isPrivate ? "privacy-masked" : ""}`}>
                            {maskAmount(formatoMoneda(ingreso.monto))}
                          </div>
                        </div>

                        <div className="d-flex align-items-center justify-content-end gap-2 mt-2 pt-2 border-top border-opacity-25">
                          <button
                            type="button"
                            className="btn btn-outline-secondary btn-sm py-0 px-2"
                            title="Editar"
                            aria-label={`Editar ingreso ${ingreso.descripcion} por ${formatoMoneda(ingreso.monto)}`}
                            onClick={() => handleOpenEdit(ingreso)}
                          >
                            <i className="bi bi-pencil-fill text-warning"></i>
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-secondary btn-sm py-0 px-2"
                            title="Eliminar"
                            aria-label={`Eliminar ingreso ${ingreso.descripcion} por ${formatoMoneda(ingreso.monto)}`}
                            onClick={() => handleEliminarIngreso(ingreso)}
                          >
                            <i className="bi bi-trash3-fill text-danger"></i>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}

                <div className="mobile-tx-card d-flex align-items-center justify-content-between bg-card-alt">
                  <span className="fw-bold small">Total ({ingresosFiltrados.length})</span>
                  <span className={`fw-bold text-success tabular-nums ${isPrivate ? "privacy-masked" : ""}`}>
                    {maskAmount(formatoMoneda(sumaIngresos))}
                  </span>
                </div>
              </div>

              <div className="table-responsive d-none d-md-block">
                <table className="table table-hover align-middle">
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: "36px" }}></th>
                      <th>Detalle y Origen</th>
                      <th>Monto Neto</th>
                      <th className="text-end">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ingresosFiltrados.length === 0 ? (
                      <tr>
                        <td colSpan="4" className="text-center text-muted py-4 small">
                          No se encontraron ingresos que coincidan con los filtros aplicados.
                        </td>
                      </tr>
                    ) : (
                      ingresosFiltrados.map((ingreso, index) => {
                        const cat = getCategoriaIngreso(ingreso.categoria);
                        return (
                          <tr key={ingreso.id || index}>
                            <td>
                              <div 
                                className="rounded-circle d-flex align-items-center justify-content-center"
                                style={{ width: "32px", height: "32px", backgroundColor: cat.bg, color: cat.color }}
                                title={cat.nombre}
                              >
                                <i className={`bi ${cat.icon}`}></i>
                              </div>
                            </td>
                            <td>
                              <div className="fw-semibold text-dark">{ingreso.descripcion}</div>
                              <span 
                                className="badge px-2 py-0 rounded-pill" 
                                style={{ 
                                  backgroundColor: cat.bg, 
                                  color: cat.color, 
                                  border: `1px solid ${cat.border}`,
                                  fontSize: "0.72rem"
                                }}
                              >
                                {cat.nombre}
                              </span>
                            </td>
                            <td className={`text-success fw-bold ${isPrivate ? "privacy-masked" : ""}`}>{maskAmount(formatoMoneda(ingreso.monto))}</td>
                            <td className="text-end">
                              <button 
                                type="button" 
                                className="btn btn-outline-secondary btn-sm me-2" 
                                title="Editar" 
                                aria-label={`Editar ingreso ${ingreso.descripcion} por ${formatoMoneda(ingreso.monto)}`}
                                onClick={() => handleOpenEdit(ingreso)}
                              >
                                <i className="bi bi-pencil-fill text-warning"></i>
                              </button>
                              <button 
                                type="button" 
                                className="btn btn-outline-secondary btn-sm" 
                                title="Eliminar" 
                                aria-label={`Eliminar ingreso ${ingreso.descripcion} por ${formatoMoneda(ingreso.monto)}`}
                                onClick={() => handleEliminarIngreso(ingreso)}
                              >
                                <i className="bi bi-trash3-fill text-danger"></i>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  <tfoot className="table-light">
                    <tr>
                      <td colSpan="2" className="fw-bold">Total Consultado ({ingresosFiltrados.length} registros)</td>
                      <td className={`fw-bold text-success fs-6 ${isPrivate ? "privacy-masked" : ""}`}>{maskAmount(formatoMoneda(sumaIngresos))}</td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <SponsorBanner placement="table" />
            </div>
          )}
        </div>
      </div>

      {editModalOpen && (
        <div 
          ref={editModalRef}
          className="modal fade show d-block" 
          tabIndex="-1" 
          role="dialog" 
          aria-modal="true"
          aria-labelledby="edit-ingreso-modal-title"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.5)" }}
          onClick={(e) => { if (e.target === e.currentTarget && !editLoading) setEditModalOpen(false); }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content rounded-4 border-0 shadow-lg">
              <div className="modal-header border-bottom">
                <h5 className="modal-title fw-bold" id="edit-ingreso-modal-title">Editar Ingreso</h5>
                <button 
                  type="button" 
                  className="btn-close" 
                  onClick={() => setEditModalOpen(false)}
                  disabled={editLoading}
                  aria-label="Cerrar modal de edición"
                ></button>
              </div>
              <form onSubmit={handleSaveEdit}>
                <div className="modal-body">
                  <div className="mb-3">
                    <label htmlFor="editIngresoCategoria" className="form-label text-muted small fw-semibold">Origen / Categoría</label>
                    <select 
                      id="editIngresoCategoria"
                      className="form-select form-select-sm"
                      value={editCategoria}
                      onChange={(e) => setEditCategoria(e.target.value)}
                      disabled={editLoading}
                    >
                      {CATEGORIAS_INGRESO.map((c) => (
                        <option key={c.id} value={c.id}>{c.nombre}</option>
                      ))}
                    </select>
                  </div>
                  <div className="mb-3">
                    <label htmlFor="editIngresoDescripcion" className="form-label text-muted small fw-semibold">Descripción</label>
                    <input 
                      id="editIngresoDescripcion"
                      type="text" 
                      className="form-control" 
                      value={editDescripcion}
                      onChange={(e) => setEditDescripcion(e.target.value)}
                      required
                      disabled={editLoading}
                    />
                  </div>
                  <div className="mb-3">
                    <label htmlFor="editIngresoMonto" className="form-label text-muted small fw-semibold">Monto ($)</label>
                    <input 
                      id="editIngresoMonto"
                      type="number" 
                      step="0.01" 
                      min="0.01"
                      className="form-control fs-5 fw-bold text-success" 
                      value={editMonto}
                      onChange={(e) => setEditMonto(e.target.value)}
                      required
                      disabled={editLoading}
                    />
                    {Number(editMonto) > 0 && (
                      <div className="amount-preview-badge">
                        <i className="bi bi-tag text-success" aria-hidden="true"></i>
                        Vista previa: {formatoMoneda(Number(editMonto))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="modal-footer border-top">
                  <button 
                    type="button" 
                    className="btn btn-secondary btn-sm" 
                    onClick={() => setEditModalOpen(false)}
                    disabled={editLoading}
                  >
                    Cancelar
                  </button>
                  <button 
                    type="submit" 
                    className="btn btn-primary btn-sm fw-semibold"
                    disabled={editLoading}
                  >
                    {editLoading ? "Guardando..." : "Guardar cambios"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
