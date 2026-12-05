import React, { useState, useEffect, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { useSecurity } from "../context/SecurityContext";
import { useToast } from "../context/ToastContext";
import { useFocusTrap } from "../hooks/useFocusTrap";
import { formatoMoneda } from "../utils/formatters";
import { getAuditLogs, clearAuditLogs, exportAuditLogsCSV, logActivity } from "../services/auditService";
import { createFullBackup, downloadBackupFile, parseAndValidateBackup, restoreFullBackup } from "../services/backupService";
import { reconcileUserLedger } from "../services/dbService";
import { reconcileDemoLedger } from "../services/demoData";

export default function SecurityAuditModal() {
  const { user, isDemo } = useAuth();
  const { 
    isAuditModalOpen, 
    closeAuditModal, 
    requestConfirmation,
    quickPin,
    setQuickPin,
    tabShieldEnabled,
    setTabShieldEnabled
  } = useSecurity();
  const { showToast } = useToast();
  const modalRef = useFocusTrap(isAuditModalOpen);

  const [activeTab, setActiveTab] = useState("backup");
  const [logs, setLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [filterCategory, setFilterCategory] = useState("TODOS");

  const [isExporting, setIsExporting] = useState(false);
  const [enableEncryption, setEnableEncryption] = useState(false);
  const [backupPassword, setBackupPassword] = useState("");
  const [showBackupPassword, setShowBackupPassword] = useState(false);

  const [selectedFileText, setSelectedFileText] = useState(null);
  const [validationResult, setValidationResult] = useState(null);
  const [decryptPassword, setDecryptPassword] = useState("");
  const [showDecryptPassword, setShowDecryptPassword] = useState(false);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isReconciling, setIsReconciling] = useState(false);
  const [reconcileResult, setReconcileResult] = useState(null);
  const fileInputRef = useRef(null);

  const [newPinInput, setNewPinInput] = useState("");
  const [showPinSetup, setShowPinSetup] = useState(false);

  const [lastBackupDate, setLastBackupDate] = useState(() => {
    try {
      return localStorage.getItem("fintrack_last_backup_date");
    } catch {
      return null;
    }
  });

  const fetchLogs = async () => {
    setLoadingLogs(true);
    try {
      const data = await getAuditLogs(user?.uid, isDemo, 80);
      setLogs(data);
    } catch (err) {
      console.error("Error al cargar registros de auditoría:", err);
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    if (isAuditModalOpen && activeTab === "audit") {
      fetchLogs();
    }
  }, [isAuditModalOpen, activeTab, user, isDemo]);

  useEffect(() => {
    const handleNewLog = (e) => {
      if (e.detail) {
        setLogs((prev) => [e.detail, ...prev]);
      }
    };
    const handleCleared = () => setLogs([]);

    window.addEventListener("fintrack-audit-new", handleNewLog);
    window.addEventListener("fintrack-audit-cleared", handleCleared);

    return () => {
      window.removeEventListener("fintrack-audit-new", handleNewLog);
      window.removeEventListener("fintrack-audit-cleared", handleCleared);
    };
  }, []);

  if (!isAuditModalOpen) return null;

  const handleExportBackup = async () => {
    if (enableEncryption && (!backupPassword || backupPassword.trim().length < 4)) {
      showToast("La contraseña de cifrado debe tener al menos 4 caracteres.", "warning");
      return;
    }

    setIsExporting(true);
    try {
      const backup = await createFullBackup(user, isDemo, {
        password: enableEncryption ? backupPassword.trim() : null
      });
      downloadBackupFile(backup.filename, backup.jsonContent);
      setLastBackupDate(new Date().toISOString());
      showToast(
        enableEncryption 
          ? "Copia de seguridad cifrada con AES-256 descargada con éxito." 
          : "Copia de seguridad generada y descargada con éxito.", 
        "success"
      );
      if (activeTab === "audit") fetchLogs();
    } catch (err) {
      console.error("Error al generar copia de seguridad:", err);
      showToast("No se pudo generar el respaldo: " + err.message, "error");
    } finally {
      setIsExporting(false);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.endsWith(".json")) {
      showToast("Por favor selecciona un archivo con extensión .json.", "warning");
      return;
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      const content = event.target?.result;
      setSelectedFileText(content);
      const validation = await parseAndValidateBackup(content);
      setValidationResult(validation);
      if (!validation.valid && !validation.isEncrypted) {
        showToast("Archivo de respaldo inválido: " + validation.error, "error");
      }
    };
    reader.readAsText(file);
  };

  const handleUnlockEncryptedBackup = async (e) => {
    if (e) e.preventDefault();
    if (!decryptPassword) {
      showToast("Ingresa la contraseña para desbloquear el archivo.", "warning");
      return;
    }

    setIsDecrypting(true);
    try {
      const res = await parseAndValidateBackup(selectedFileText, decryptPassword);
      setValidationResult(res);
      if (res.valid) {
        showToast("Respaldo descifrado y validado correctamente.", "success");
      } else {
        showToast(res.error || "Contraseña incorrecta.", "error");
      }
    } catch (err) {
      showToast("Error al descifrar: " + err.message, "error");
    } finally {
      setIsDecrypting(false);
    }
  };

  const handleConfirmRestore = () => {
    if (!validationResult || !validationResult.valid) return;

    const stats = validationResult.stats;
    const dateFormatted = stats.createdAt ? new Date(stats.createdAt).toLocaleString("es-AR") : "Desconocida";

    requestConfirmation({
      title: "¿Restaurar esta copia de seguridad?",
      message: `Estás a punto de reemplazar tus registros actuales por los del archivo de respaldo (${stats.total} transacciones del ${dateFormatted}).`,
      impact: `Tus balances y movimientos se sincronizarán con los datos contenidos en el archivo JSON.`,
      confirmText: "Sí, restaurar datos",
      danger: true,
      onConfirm: async () => {
        setIsRestoring(true);
        try {
          await restoreFullBackup(user, isDemo, validationResult.data);
          showToast("Copia de seguridad restaurada correctamente.", "success");
          setSelectedFileText(null);
          setValidationResult(null);
          setDecryptPassword("");
          if (fileInputRef.current) fileInputRef.current.value = "";
          closeAuditModal();
        } catch (err) {
          console.error("Error al restaurar respaldo:", err);
          showToast("Hubo un error al restaurar: " + err.message, "error");
        } finally {
          setIsRestoring(false);
        }
      }
    });
  };

  const handleSavePin = (e) => {
    if (e) e.preventDefault();
    if (newPinInput.length !== 4 || isNaN(Number(newPinInput))) {
      showToast("El PIN debe ser de exactamente 4 números.", "warning");
      return;
    }
    setQuickPin(newPinInput);
    setNewPinInput("");
    setShowPinSetup(false);
    showToast("PIN de seguridad configurado exitosamente.", "success");
  };

  const handleRemovePin = () => {
    setQuickPin("");
    showToast("PIN de seguridad eliminado.", "info");
  };

  const handleReconcileLedger = async () => {
    setIsReconciling(true);
    try {
      const result = isDemo
        ? reconcileDemoLedger()
        : await reconcileUserLedger(user?.uid);
      setReconcileResult(result);

      await logActivity(user?.uid, isDemo, {
        action: "RECONCILIACION_CONTABLE",
        category: "RESPALDOS",
        details: result.hadDiscrepancy
          ? `Saldos y resúmenes recalculados desde ${result.transactionsProcessed} transacciones (se corrigieron diferencias).`
          : `Auditoría contable verificada sobre ${result.transactionsProcessed} transacciones sin diferencias.`
      });

      showToast(
        result.hadDiscrepancy
          ? "Saldos y resúmenes mensuales reconciliados y corregidos desde el libro diario."
          : "Auditoría contable perfecta: tus saldos coinciden 100% con tus movimientos.",
        result.hadDiscrepancy ? "info" : "success"
      );
    } catch (err) {
      console.error("Error al reconciliar saldos:", err);
      showToast("Error al reconciliar saldos: " + err.message, "error");
    } finally {
      setIsReconciling(false);
    }
  };

  const handleClearHistory = () => {
    requestConfirmation({
      title: "¿Vaciar el registro de auditoría?",
      message: "Se eliminarán permanentemente los eventos registrados en el historial de actividad de este dispositivo.",
      impact: "No afectará tus saldos, gastos ni ingresos; solo se limpiará la bitácora de eventos.",
      confirmText: "Sí, vaciar historial",
      danger: true,
      onConfirm: async () => {
        await clearAuditLogs(user?.uid, isDemo);
        setLogs([]);
        showToast("Historial de auditoría vaciado.", "info");
      }
    });
  };

  const hasPin = Boolean(quickPin);
  const hasTabShield = Boolean(tabShieldEnabled);
  const hasRecentBackup = Boolean(
    lastBackupDate && (Date.now() - new Date(lastBackupDate).getTime() < 30 * 24 * 60 * 60 * 1000)
  );
  const isCloudAccount = Boolean(user && !isDemo);
  const autoLockActive = true;

  let securityScore = 0;
  if (hasPin) securityScore += 25;
  if (hasRecentBackup) securityScore += 25;
  if (hasTabShield) securityScore += 20;
  if (autoLockActive) securityScore += 15;
  if (isCloudAccount) securityScore += 15;

  const getScoreTheme = () => {
    if (securityScore >= 80) return { color: "success", label: "Nivel de protección Excelente", icon: "bi-shield-fill-check" };
    if (securityScore >= 50) return { color: "warning", label: "Nivel de protección Moderado", icon: "bi-shield-check" };
    return { color: "danger", label: "Requiere fortalecimiento", icon: "bi-shield-exclamation" };
  };

  const scoreTheme = getScoreTheme();

  const filteredLogs = logs.filter((l) => {
    if (filterCategory === "TODOS") return true;
    return (l.category || "GENERAL").toUpperCase() === filterCategory;
  });

  const getCategoryBadge = (cat) => {
    const c = (cat || "GENERAL").toUpperCase();
    switch (c) {
      case "SEGURIDAD":
        return <span className="badge bg-warning text-dark"><i className="bi bi-shield-lock me-1"></i>Seguridad</span>;
      case "GASTOS":
        return <span className="badge bg-danger"><i className="bi bi-arrow-down-circle me-1"></i>Gasto</span>;
      case "INGRESOS":
        return <span className="badge bg-success"><i className="bi bi-arrow-up-circle me-1"></i>Ingreso</span>;
      case "AHORROS":
        return <span className="badge bg-info text-dark"><i className="bi bi-piggy-bank me-1"></i>Ahorro</span>;
      case "RESPALDOS":
        return <span className="badge bg-primary"><i className="bi bi-database-check me-1"></i>Respaldo</span>;
      default:
        return <span className="badge bg-secondary">{c}</span>;
    }
  };

  return (
    <div
      ref={modalRef}
      className="modal fade show d-block"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="audit-modal-title"
      style={{ backgroundColor: "rgba(15, 23, 42, 0.75)", zIndex: 1080 }}
    >
      <div className="modal-dialog modal-dialog-centered modal-lg modal-dialog-scrollable">
        <div className="modal-content border-0 rounded-4 shadow-lg">
          
          <div className="modal-header border-bottom py-3 px-4">
            <div className="d-flex align-items-center gap-2">
              <div 
                className="rounded-3 d-flex align-items-center justify-content-center bg-success text-white shadow-sm"
                style={{ width: "38px", height: "38px" }}
              >
                <i className="bi bi-shield-lock-fill fs-5"></i>
              </div>
              <div>
                <h5 className="modal-title fw-bold fs-6 mb-0" id="audit-modal-title">Auditoría, cifrado y respaldos</h5>
                <span className="text-muted small">Capa 5 de seguridad: Protección AES-256, Escudo de pestaña y diagnóstico de salud</span>
              </div>
            </div>
            <button
              type="button"
              className="btn-close"
              onClick={closeAuditModal}
              aria-label="Cerrar"
            ></button>
          </div>

          <div className="px-4 pt-3 border-bottom" style={{ backgroundColor: "var(--bg-card-alt)", borderColor: "var(--border-subtle)" }}>
            <ul className="nav nav-tabs border-bottom-0 gap-2 flex-wrap">
              <li className="nav-item">
                <button
                  type="button"
                  className={`nav-link py-2 px-3 fw-semibold border-0 rounded-top-3 ${activeTab === "backup" ? "active text-success shadow-sm" : "text-secondary"}`}
                  style={activeTab === "backup" ? { backgroundColor: "var(--bg-card)" } : {}}
                  onClick={() => setActiveTab("backup")}
                >
                  <i className="bi bi-database-down me-2"></i>
                  <span>Copias de seguridad</span>
                </button>
              </li>
              <li className="nav-item">
                <button
                  type="button"
                  className={`nav-link py-2 px-3 fw-semibold border-0 rounded-top-3 ${activeTab === "health" ? "active text-success shadow-sm" : "text-secondary"}`}
                  style={activeTab === "health" ? { backgroundColor: "var(--bg-card)" } : {}}
                  onClick={() => setActiveTab("health")}
                >
                  <i className="bi bi-shield-check me-2"></i>
                  <span>Salud de seguridad ({securityScore}%)</span>
                </button>
              </li>
              <li className="nav-item">
                <button
                  type="button"
                  className={`nav-link py-2 px-3 fw-semibold border-0 rounded-top-3 ${activeTab === "audit" ? "active text-success shadow-sm" : "text-secondary"}`}
                  style={activeTab === "audit" ? { backgroundColor: "var(--bg-card)" } : {}}
                  onClick={() => setActiveTab("audit")}
                >
                  <i className="bi bi-journal-text me-2"></i>
                  <span>Bitácora de auditoría ({logs.length})</span>
                </button>
              </li>
            </ul>
          </div>

          <div className="modal-body p-4">
            
            {activeTab === "backup" && (
              <div className="d-flex flex-column gap-4">
                
                <div className="p-4 rounded-4 border bg-card-alt shadow-sm">
                  <div className="d-flex align-items-start justify-content-between mb-3 flex-wrap gap-2">
                    <div className="d-flex align-items-center gap-3">
                      <div className="p-3 rounded-circle bg-success-subtle text-success">
                        <i className="bi bi-cloud-arrow-down-fill fs-3"></i>
                      </div>
                      <div>
                        <h6 className="fw-bold mb-1 fs-6">Descargar respaldo completo (JSON)</h6>
                        <p className="text-muted small mb-0">
                          Exporta todos tus balances, gastos, ingresos y ahorros en un formato estructurado con suma de verificación.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-success rounded-pill px-4 py-2 fw-semibold shadow-sm d-flex align-items-center gap-2"
                      onClick={handleExportBackup}
                      disabled={isExporting}
                    >
                      {isExporting ? (
                        <>
                          <span className="spinner-border spinner-border-sm" role="status"></span>
                          <span>Generando...</span>
                        </>
                      ) : (
                        <>
                          <i className="bi bi-download"></i>
                          <span>{enableEncryption ? "Descargar respaldo cifrado" : "Descargar copia de seguridad"}</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="p-3 rounded-3 border mb-3" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
                    <div className="form-check form-switch d-flex align-items-center justify-content-between ps-0 mb-0">
                      <label className="form-check-label small fw-semibold cursor-pointer d-flex align-items-center gap-2" htmlFor="encryptionSwitch">
                        <i className="bi bi-key-fill text-warning fs-5"></i>
                        <span>Proteger copia de seguridad con cifrado AES-256 (Recomendado)</span>
                      </label>
                      <input
                        className="form-check-input ms-2"
                        type="checkbox"
                        role="switch"
                        id="encryptionSwitch"
                        checked={enableEncryption}
                        onChange={(e) => setEnableEncryption(e.target.checked)}
                      />
                    </div>

                    {enableEncryption && (
                      <div className="mt-3 pt-3 border-top">
                        <label htmlFor="auditBackupPassword" className="form-label small text-muted mb-1 fw-semibold">
                          Ingresa una contraseña para cifrar este archivo:
                        </label>
                        <div className="input-group input-group-sm" style={{ maxWidth: "360px" }}>
                          <input
                            id="auditBackupPassword"
                            type={showBackupPassword ? "text" : "password"}
                            className="form-control rounded-start-3"
                            placeholder="Mínimo 4 caracteres"
                            value={backupPassword}
                            onChange={(e) => setBackupPassword(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn-outline-secondary"
                            aria-label={showBackupPassword ? "Ocultar contraseña de cifrado" : "Mostrar contraseña de cifrado"}
                            aria-pressed={showBackupPassword}
                            onClick={() => setShowBackupPassword(!showBackupPassword)}
                          >
                            <i className={`bi ${showBackupPassword ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true"></i>
                          </button>
                        </div>
                        <span className="text-muted small mt-1 d-block" style={{ fontSize: "0.74rem" }}>
                          <i className="bi bi-shield-lock text-success me-1"></i>
                          Se utilizará derivación PBKDF2 (100.000 iteraciones) + AES-GCM de 256 bits en tu navegador.
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="d-flex flex-wrap gap-2 pt-2 border-top">
                    <span className="badge border" style={{ backgroundColor: "var(--bg-card-alt)", color: "var(--text-main)" }}>
                      <i className="bi bi-check2-circle text-success me-1"></i> Formato universal JSON
                    </span>
                    <span className="badge border" style={{ backgroundColor: "var(--bg-card-alt)", color: "var(--text-main)" }}>
                      <i className="bi bi-shield-lock text-primary me-1"></i> Checksum de integridad
                    </span>
                    <span className="badge border" style={{ backgroundColor: "var(--bg-card-alt)", color: "var(--text-main)" }}>
                      <i className="bi bi-lock-fill text-warning me-1"></i> Cifrado grado bancario AES-256
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-4 border bg-card-alt shadow-sm">
                  <div className="d-flex align-items-start gap-3 mb-3">
                    <div className="p-3 rounded-circle bg-primary-subtle text-primary">
                      <i className="bi bi-cloud-arrow-up-fill fs-3"></i>
                    </div>
                    <div>
                      <h6 className="fw-bold mb-1 fs-6">Restaurar copia de seguridad</h6>
                      <p className="text-muted small mb-0">
                        Selecciona un archivo <code>FinTrack_Backup_*.json</code> previamente exportado para recuperar tu historial contable.
                      </p>
                    </div>
                  </div>

                  <div className="mb-3">
                    <label htmlFor="auditRestoreFile" className="visually-hidden-accessible">
                      Seleccionar archivo de respaldo JSON
                    </label>
                    <input
                      id="auditRestoreFile"
                      ref={fileInputRef}
                      type="file"
                      accept=".json"
                      className="form-control rounded-3"
                      onChange={handleFileChange}
                    />
                  </div>

                  {validationResult && validationResult.isEncrypted && !validationResult.valid && (
                    <div className="p-3 rounded-3 mb-3 border bg-warning-subtle border-warning">
                      <div className="d-flex align-items-center gap-2 mb-2 text-dark fw-bold small">
                        <i className="bi bi-lock-fill text-warning fs-5" aria-hidden="true"></i>
                        <span>Archivo protegido con cifrado AES-256</span>
                      </div>
                      <p className="small text-muted mb-2">
                        Este archivo de respaldo se encuentra cifrado. Para verificarlo y restaurarlo, ingresa la contraseña con la que fue creado:
                      </p>
                      <form onSubmit={handleUnlockEncryptedBackup} className="d-flex flex-wrap gap-2">
                        <div className="input-group input-group-sm" style={{ maxWidth: "300px" }}>
                          <input
                            id="auditDecryptPassword"
                            type={showDecryptPassword ? "text" : "password"}
                            className="form-control rounded-start-3"
                            placeholder="Contraseña del respaldo"
                            aria-label="Contraseña del respaldo"
                            value={decryptPassword}
                            onChange={(e) => setDecryptPassword(e.target.value)}
                            autoFocus
                          />
                          <button
                            type="button"
                            className="btn btn-outline-secondary"
                            aria-label={showDecryptPassword ? "Ocultar contraseña del respaldo" : "Mostrar contraseña del respaldo"}
                            aria-pressed={showDecryptPassword}
                            onClick={() => setShowDecryptPassword(!showDecryptPassword)}
                          >
                            <i className={`bi ${showDecryptPassword ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true"></i>
                          </button>
                        </div>
                        <button
                          type="submit"
                          className="btn btn-warning btn-sm rounded-pill px-3 fw-bold shadow-sm d-flex align-items-center gap-1"
                          disabled={isDecrypting}
                        >
                          {isDecrypting ? (
                            <>
                              <span className="spinner-border spinner-border-sm" role="status"></span>
                              <span>Descifrando...</span>
                            </>
                          ) : (
                            <>
                              <i className="bi bi-unlock-fill"></i>
                              <span>Descifrar y validar</span>
                            </>
                          )}
                        </button>
                      </form>
                    </div>
                  )}

                  {validationResult && validationResult.valid && (
                    <div className="p-3 rounded-3 mb-3 border bg-success-subtle border-success">
                      <div>
                        <div className="d-flex align-items-center gap-2 mb-2 text-success fw-bold small">
                          <i className="bi bi-shield-check fs-5"></i>
                          <span>Copia de seguridad válida y verificada</span>
                        </div>
                        <div className="row g-2 small text-dark">
                          <div className="col-sm-6">
                            <strong>Fecha del respaldo:</strong>{" "}
                            {new Date(validationResult.stats.createdAt).toLocaleString("es-AR")}
                          </div>
                          <div className="col-sm-6">
                            <strong>Usuario de origen:</strong> {validationResult.stats.user}
                          </div>
                          <div className="col-12 mt-2">
                            <span className="badge bg-dark me-2">{validationResult.stats.total} transacciones totales</span>
                            <span className="badge bg-danger me-2">{validationResult.stats.gastos} gastos</span>
                            <span className="badge bg-success me-2">{validationResult.stats.ingresos} ingresos</span>
                            <span className="badge bg-info text-dark">{validationResult.stats.ahorros} ahorros</span>
                          </div>
                        </div>

                        <div className="mt-3 pt-2 border-top border-success-subtle d-flex justify-content-end">
                          <button
                            type="button"
                            className="btn btn-success btn-sm rounded-pill px-4 py-2 fw-bold shadow-sm d-flex align-items-center gap-2"
                            onClick={handleConfirmRestore}
                            disabled={isRestoring}
                          >
                            {isRestoring ? (
                              <>
                                <span className="spinner-border spinner-border-sm" role="status"></span>
                                <span>Restaurando...</span>
                              </>
                            ) : (
                              <>
                                <i className="bi bi-arrow-repeat"></i>
                                <span>Restaurar mis datos ahora</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {validationResult && !validationResult.valid && !validationResult.isEncrypted && (
                    <div className="p-3 rounded-3 mb-3 border bg-danger-subtle border-danger d-flex align-items-center gap-2 text-danger small fw-semibold">
                      <i className="bi bi-exclamation-octagon-fill fs-5"></i>
                      <span>{validationResult.error}</span>
                    </div>
                  )}

                  <div className="small text-muted fst-italic">
                    <i className="bi bi-info-circle me-1"></i>
                    La restauración se realiza mediante transacciones atómicas para asegurar que ningún registro quede incompleto.
                  </div>
                </div>

                <div className="p-4 rounded-4 border bg-card-alt shadow-sm">
                  <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3">
                    <div className="d-flex align-items-start gap-3">
                      <div className="p-3 rounded-circle bg-warning-subtle text-warning">
                        <i className="bi bi-calculator-fill fs-3"></i>
                      </div>
                      <div>
                        <h6 className="fw-bold mb-1 fs-6">Auditoría y reconciliación contable</h6>
                        <p className="text-muted small mb-0">
                          Recalcula tu Saldo Disponible, Total Ahorrado y resúmenes mensuales desde cero leyendo todas tus transacciones registradas.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn btn-outline-primary rounded-pill px-4 py-2 fw-semibold shadow-sm d-flex align-items-center justify-content-center gap-2 text-nowrap flex-shrink-0"
                      onClick={handleReconcileLedger}
                      disabled={isReconciling}
                    >
                      {isReconciling ? (
                        <>
                          <span className="spinner-border spinner-border-sm" role="status"></span>
                          <span>Auditando...</span>
                        </>
                      ) : (
                        <>
                          <i className="bi bi-arrow-repeat"></i>
                          <span>Reconciliar saldos</span>
                        </>
                      )}
                    </button>
                  </div>

                  {reconcileResult && (
                    <div className={`mt-3 p-3 rounded-3 border small ${reconcileResult.hadDiscrepancy ? "bg-info-subtle border-info text-dark" : "bg-success-subtle border-success text-dark"}`}>
                      <div className="fw-bold mb-1 d-flex align-items-center gap-2">
                        <i className={`bi ${reconcileResult.hadDiscrepancy ? "bi-check2-all text-primary" : "bi-patch-check-fill text-success"}`}></i>
                        <span>
                          {reconcileResult.hadDiscrepancy
                            ? `Desfasaje reparado (${reconcileResult.transactionsProcessed} transacciones auditadas)`
                            : `Sin diferencias (${reconcileResult.transactionsProcessed} transacciones verificadas)`}
                        </span>
                      </div>
                      <div className="d-flex flex-wrap gap-3 text-muted" style={{ fontSize: "0.78rem" }}>
                        <span>
                          Saldo: <strong>{formatoMoneda(reconcileResult.reconciledBalances.montoActual)}</strong>
                        </span>
                        <span>
                          Ahorro ARS: <strong>{formatoMoneda(reconcileResult.reconciledBalances.totalAhorros)}</strong>
                        </span>
                        {reconcileResult.reconciledBalances.totalAhorrosUSD > 0 && (
                          <span>
                            USD: <strong>{formatoMoneda(reconcileResult.reconciledBalances.totalAhorrosUSD, "USD")}</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

              </div>
            )}

            {activeTab === "health" && (
              <div className="d-flex flex-column gap-4">
                
                <div className="p-4 rounded-4 border shadow-sm" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
                  <div className="d-flex align-items-center justify-content-between flex-wrap gap-3 mb-3">
                    <div className="d-flex align-items-center gap-3">
                      <div className={`p-3 rounded-circle bg-${scoreTheme.color}-subtle text-${scoreTheme.color}`}>
                        <i className={`bi ${scoreTheme.icon} fs-2`}></i>
                      </div>
                      <div>
                        <h5 className="fw-bold mb-0 text-dark">Salud general de seguridad: {securityScore}%</h5>
                        <span className={`badge bg-${scoreTheme.color} mt-1`}>{scoreTheme.label}</span>
                      </div>
                    </div>

                    <div style={{ width: "160px" }}>
                      <div className="progress rounded-pill" style={{ height: "12px" }}>
                        <div 
                          className={`progress-bar bg-${scoreTheme.color}`}
                          role="progressbar" 
                          style={{ width: `${securityScore}%` }}
                          aria-valuenow={securityScore} 
                          aria-valuemin="0" 
                          aria-valuemax="100"
                        ></div>
                      </div>
                    </div>
                  </div>

                  <p className="text-muted small mb-0">
                    Este panel analiza en tiempo real las 5 capas de protección activas en tu cuenta para prevenir accesos no autorizados, proteger tu privacidad y evitar pérdidas de datos.
                  </p>
                </div>

                <div className="d-flex flex-column gap-3">
                  <h6 className="fw-bold small text-muted text-uppercase mb-1">Diagnóstico de capas de seguridad</h6>

                  <div className="p-3 rounded-3 border bg-card-alt d-flex align-items-center justify-content-between flex-wrap gap-2">
                    <div className="d-flex align-items-center gap-3">
                      <i className={`bi ${hasPin ? 'bi-check-circle-fill text-success' : 'bi-exclamation-circle-fill text-warning'} fs-4`}></i>
                      <div>
                        <strong className="d-block text-dark small">Bloqueo rápido por PIN de 4 dígitos</strong>
                        <span className="text-muted small">
                          {hasPin ? "PIN de desbloqueo configurado y activo." : "Permite desbloquear la app sin ingresar tu contraseña completa."}
                        </span>
                      </div>
                    </div>
                    <div>
                      {hasPin ? (
                        <div className="d-flex gap-2">
                          <button 
                            type="button" 
                            className="btn btn-outline-secondary btn-sm rounded-pill px-3"
                            onClick={() => setShowPinSetup(!showPinSetup)}
                          >
                            Cambiar
                          </button>
                          <button 
                            type="button" 
                            className="btn btn-outline-danger btn-sm rounded-pill px-3"
                            onClick={handleRemovePin}
                          >
                            Eliminar
                          </button>
                        </div>
                      ) : (
                        <button 
                          type="button" 
                          className="btn btn-success btn-sm rounded-pill px-3 fw-semibold shadow-sm"
                          onClick={() => setShowPinSetup(!showPinSetup)}
                        >
                          Configurar PIN
                        </button>
                      )}
                    </div>
                  </div>

                  {showPinSetup && (
                    <div className="p-3 rounded-3 border shadow-sm" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
                      <label htmlFor="auditPinInput" className="form-label small fw-semibold text-muted mb-1">
                        Ingresa un nuevo PIN numérico de 4 dígitos:
                      </label>
                      <form onSubmit={handleSavePin} className="d-flex gap-2" style={{ maxWidth: "320px" }}>
                        <input
                          id="auditPinInput"
                          type="password"
                          maxLength={4}
                          className="form-control form-control-sm text-center fw-bold fs-5 tracking-widest rounded-3"
                          placeholder="••••"
                          value={newPinInput}
                          onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, ""))}
                          autoFocus
                        />
                        <button type="submit" className="btn btn-success btn-sm rounded-pill px-3 fw-bold">
                          Guardar PIN
                        </button>
                      </form>
                    </div>
                  )}

                  <div className="p-3 rounded-3 border bg-card-alt d-flex align-items-center justify-content-between flex-wrap gap-2">
                    <div className="d-flex align-items-center gap-3">
                      <i className={`bi ${hasTabShield ? 'bi-check-circle-fill text-success' : 'bi-dash-circle text-secondary'} fs-4`}></i>
                      <div>
                        <strong className="d-block text-dark small">Escudo de pestaña oculta (Tab Shield)</strong>
                        <span className="text-muted small">
                          Oculta automáticamente números y saldos al cambiar de pestaña o minimizar el navegador (Anti-shoulder surfing).
                        </span>
                      </div>
                    </div>
                    <div className="form-check form-switch ps-0 mb-0">
                      <input
                        id="tabShieldSwitch"
                        className="form-check-input ms-2"
                        type="checkbox"
                        role="switch"
                        aria-label="Activar escudo de pestaña oculta (Tab Shield)"
                        checked={tabShieldEnabled}
                        onChange={(e) => setTabShieldEnabled(e.target.checked)}
                      />
                    </div>
                  </div>

                  <div className="p-3 rounded-3 border bg-card-alt d-flex align-items-center justify-content-between flex-wrap gap-2">
                    <div className="d-flex align-items-center gap-3">
                      <i className={`bi ${hasRecentBackup ? 'bi-check-circle-fill text-success' : 'bi-exclamation-circle-fill text-warning'} fs-4`}></i>
                      <div>
                        <strong className="d-block text-dark small">Copia de seguridad periódica</strong>
                        <span className="text-muted small">
                          {lastBackupDate ? `Última copia: ${new Date(lastBackupDate).toLocaleDateString("es-AR")}` : "Aún no has generado una copia de seguridad."}
                        </span>
                      </div>
                    </div>
                    <button 
                      type="button" 
                      className="btn btn-outline-success btn-sm rounded-pill px-3"
                      onClick={() => setActiveTab("backup")}
                    >
                      Ir a respaldos
                    </button>
                  </div>

                  <div className="p-3 rounded-3 border bg-card-alt d-flex align-items-center justify-content-between flex-wrap gap-2">
                    <div className="d-flex align-items-center gap-3">
                      <i className="bi bi-check-circle-fill text-success fs-4"></i>
                      <div>
                        <strong className="d-block text-dark small">Auto-Bloqueo por inactividad (10 minutos)</strong>
                        <span className="text-muted small">
                          Protege tu terminal cerrando la vista activa si te alejas de tu dispositivo.
                        </span>
                      </div>
                    </div>
                    <span className="badge bg-success-subtle text-success border border-success-subtle">Activo</span>
                  </div>

                  <div className="p-3 rounded-3 border bg-card-alt d-flex align-items-center justify-content-between flex-wrap gap-2">
                    <div className="d-flex align-items-center gap-3">
                      <i className={`bi ${isCloudAccount ? 'bi-check-circle-fill text-success' : 'bi-info-circle-fill text-primary'} fs-4`}></i>
                      <div>
                        <strong className="d-block text-dark small">Autenticación y almacenamiento cifrado</strong>
                        <span className="text-muted small">
                          {isCloudAccount ? `Sesión autenticada (${user?.email}) con reglas estrictas de Firestore.` : "Modo demo local. Crea una cuenta para proteger tus datos en la nube."}
                        </span>
                      </div>
                    </div>
                    <span className="badge border" style={{ backgroundColor: "var(--bg-card-alt)", color: "var(--text-main)" }}>
                      {isCloudAccount ? "Nube firebase" : "Modo demo"}
                    </span>
                  </div>

                </div>

              </div>
            )}

            {activeTab === "audit" && (
              <div className="d-flex flex-column gap-3">
                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-2 border-bottom">
                  <div className="d-flex align-items-center gap-2">
                    <label htmlFor="auditCategoryFilter" className="small text-muted fw-semibold">Categoría:</label>
                    <select
                      id="auditCategoryFilter"
                      className="form-select form-select-sm rounded-pill"
                      style={{ width: "auto" }}
                      value={filterCategory}
                      onChange={(e) => setFilterCategory(e.target.value)}
                    >
                      <option value="TODOS">Todas las actividades</option>
                      <option value="SEGURIDAD">Seguridad y sesión</option>
                      <option value="GASTOS">Gastos</option>
                      <option value="INGRESOS">Ingresos</option>
                      <option value="AHORROS">Ahorros</option>
                      <option value="RESPALDOS">Respaldos</option>
                    </select>
                  </div>

                  <div className="d-flex gap-2">
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm rounded-pill px-3 d-flex align-items-center gap-1"
                      onClick={() => exportAuditLogsCSV(filteredLogs)}
                      disabled={filteredLogs.length === 0}
                    >
                      <i className="bi bi-file-earmark-spreadsheet"></i>
                      <span>Exportar CSV</span>
                    </button>

                    <button
                      type="button"
                      className="btn btn-outline-danger btn-sm rounded-pill px-3 d-flex align-items-center gap-1"
                      onClick={handleClearHistory}
                      disabled={logs.length === 0}
                    >
                      <i className="bi bi-trash"></i>
                      <span>Vaciar</span>
                    </button>
                  </div>
                </div>

                {loadingLogs ? (
                  <div className="text-center py-5">
                    <div className="spinner-border text-success" role="status"></div>
                    <p className="text-muted small mt-2">Cargando bitácora de auditoría...</p>
                  </div>
                ) : filteredLogs.length === 0 ? (
                  <div className="text-center py-5 text-muted">
                    <i className="bi bi-journal-check fs-1 text-secondary opacity-50 mb-2 d-block"></i>
                    <p className="mb-0 fw-semibold">No hay registros de auditoría en esta categoría.</p>
                    <span className="small">Las acciones contables y de seguridad que realices quedarán registradas aquí.</span>
                  </div>
                ) : (
                  <div className="table-responsive rounded-3 border" style={{ maxHeight: "380px", borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-card)" }}>
                    <table className="table table-hover table-sm align-middle mb-0" style={{ backgroundColor: "var(--bg-card)" }}>
                      <thead className="table-light small text-muted text-uppercase">
                        <tr>
                          <th className="ps-3 py-2">Fecha / Hora</th>
                          <th className="py-2">Categoría</th>
                          <th className="py-2">Detalles</th>
                          <th className="py-2 text-end">Monto</th>
                          <th className="pe-3 py-2 text-end">Dispositivo</th>
                        </tr>
                      </thead>
                      <tbody className="small">
                        {filteredLogs.map((item) => (
                          <tr key={item.id}>
                            <td className="ps-3 py-2 text-nowrap text-muted" style={{ fontSize: "0.78rem" }}>
                              {item.timestamp ? new Date(item.timestamp).toLocaleString("es-AR") : "-"}
                            </td>
                            <td className="py-2">
                              {getCategoryBadge(item.category)}
                            </td>
                            <td className="py-2">
                              <span className="fw-semibold text-dark">{item.details}</span>
                            </td>
                            <td className="py-2 text-end text-nowrap fw-bold">
                              {item.amount !== null && item.amount !== undefined ? (
                                <span className={item.category === "GASTOS" ? "text-danger" : "text-success"}>
                                  {formatoMoneda(item.amount, item.currency || "ARS")}
                                </span>
                              ) : (
                                <span className="text-muted">-</span>
                              )}
                            </td>
                            <td className="pe-3 py-2 text-end text-muted small" style={{ fontSize: "0.75rem" }}>
                              {item.device || "Web"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

              </div>
            )}
          </div>

          <div className="modal-footer border-top py-2 px-4">
            <button
              type="button"
              className="btn btn-secondary btn-sm rounded-pill px-4"
              onClick={closeAuditModal}
            >
              Cerrar
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}
