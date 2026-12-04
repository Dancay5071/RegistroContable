import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  SPONSORS_CATALOG,
  isValidReferralUrl,
  resolveSponsorLink,
  loadAffiliateOverrides,
  saveAffiliateOverrides
} from "../services/sponsorshipService";
import { isUserAdmin } from "../services/dbService";

export default function AffiliateAdminPanel() {
  const { user, isDemo } = useAuth();
  const { showToast } = useToast();

  const affiliateItems = SPONSORS_CATALOG.filter((s) => !s.isInternalPro);
  const [expanded, setExpanded] = useState(false);
  const [linksMap, setLinksMap] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const isAuthorizedAdmin = !isDemo && isUserAdmin(null, user);

  useEffect(() => {
    if (!isAuthorizedAdmin) return;
    let mounted = true;
    const init = async () => {
      setLoading(true);
      const overrides = await loadAffiliateOverrides(isDemo, false);
      if (!mounted) return;
      const initial = {};
      affiliateItems.forEach((item) => {
        initial[item.id] = resolveSponsorLink(item, overrides) || "";
      });
      setLinksMap(initial);
      setLoading(false);
    };
    init();
    return () => {
      mounted = false;
    };
  }, [isDemo, isAuthorizedAdmin]);

  const activeCount = affiliateItems.filter((item) => isValidReferralUrl(linksMap[item.id])).length;

  const handleChange = (id, value) => {
    setLinksMap((prev) => ({ ...prev, [id]: value }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const invalidItem = affiliateItems.find((item) => {
      const val = (linksMap[item.id] || "").trim();
      return val.length > 0 && !isValidReferralUrl(val);
    });

    if (invalidItem) {
      showToast(`El enlace de ${invalidItem.provider} debe comenzar con https:// y ser una URL válida.`, "warning");
      return;
    }

    setSaving(true);
    try {
      await saveAffiliateOverrides(linksMap, isDemo, user?.uid);
      showToast(
        activeCount > 0
          ? `Enlaces guardados (${activeCount} ${activeCount === 1 ? "campaña activa" : "campañas activas"} en banners gratuitos).`
          : "Cambios guardados. Solo se mostrará el banner interno de FinTrack Pro.",
        "success"
      );
    } catch (err) {
      console.error("Error al guardar enlaces de referidos:", err);
      showToast(`No se pudieron guardar los enlaces: ${err.message || "Verifica las reglas de Firestore."}`, "error");
    } finally {
      setSaving(false);
    }
  };

  if (!isAuthorizedAdmin) {
    return null;
  }

  return (
    <div className="p-3 p-md-4 rounded-4 border bg-card mb-4">
      <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap">
        <div className="d-flex align-items-center gap-2">
          <div
            className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
            style={{ width: "36px", height: "36px", backgroundColor: "rgba(16, 185, 129, 0.14)", color: "#10b981" }}
          >
            <i className="bi bi-link-45deg fs-5"></i>
          </div>
          <div>
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <strong className="small text-dark">Enlaces de Referidos y Afiliados FinTech</strong>
              <span className={`badge rounded-pill ${activeCount > 0 ? "bg-success text-white" : "bg-secondary bg-opacity-25 text-secondary"}`} style={{ fontSize: "0.7rem" }}>
                {activeCount} / {affiliateItems.length} activos
              </span>
            </div>
            <span className="small text-muted d-block" style={{ fontSize: "0.75rem" }}>
              Pega tus links reales de "Invitá y ganá". Solo los enlaces válidos se muestran en el Plan Gratuito.
            </span>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-sm btn-outline-success rounded-pill px-3 fw-semibold"
          onClick={() => setExpanded((prev) => !prev)}
        >
          <i className={`bi ${expanded ? "bi-chevron-up" : "bi-sliders"} me-1`}></i>
          {expanded ? "Ocultar" : "Configurar"}
        </button>
      </div>

      {expanded && (
        <form onSubmit={handleSave} className="mt-3 pt-3 border-top">
          {loading ? (
            <div className="text-center py-3 text-muted small">
              <span className="spinner-border spinner-border-sm me-2" role="status"></span>
              Cargando configuración de referidos...
            </div>
          ) : (
            <>
              <div className="d-flex flex-column gap-3 mb-3">
                {affiliateItems.map((item) => {
                  const val = linksMap[item.id] || "";
                  const trimmed = val.trim();
                  const isValid = isValidReferralUrl(trimmed);
                  const hasError = trimmed.length > 0 && !isValid;

                  return (
                    <div key={item.id} className="p-2 p-sm-3 rounded-3 border bg-card-alt">
                      <div className="d-flex align-items-center justify-content-between gap-2 mb-1 flex-wrap">
                        <label htmlFor={`ref-${item.id}`} className="form-label small fw-bold text-dark mb-0 d-flex align-items-center gap-2">
                          <i className={`bi ${item.icon}`} style={{ color: item.color }}></i>
                          <span>{item.provider}</span>
                        </label>
                        <span className={`badge rounded-pill ${isValid ? "bg-success bg-opacity-10 text-success" : (hasError ? "bg-danger bg-opacity-10 text-danger" : "bg-secondary bg-opacity-10 text-muted")}`} style={{ fontSize: "0.68rem" }}>
                          {isValid ? "Activo en banners" : (hasError ? "URL inválida" : "Desactivado")}
                        </span>
                      </div>

                      <div className="input-group input-group-sm">
                        <input
                          id={`ref-${item.id}`}
                          type="url"
                          className={`form-control ${hasError ? "is-invalid" : (isValid ? "is-valid" : "")}`}
                          placeholder="https://tu-enlace-de-referido..."
                          value={val}
                          onChange={(e) => handleChange(item.id, e.target.value)}
                          disabled={saving}
                        />
                        {isValid && (
                          <a
                            href={trimmed}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-outline-secondary"
                            title="Probar enlace en nueva pestaña"
                          >
                            <i className="bi bi-box-arrow-up-right"></i>
                          </a>
                        )}
                      </div>

                      <div className="text-muted mt-1" style={{ fontSize: "0.72rem" }}>
                        <i className="bi bi-info-circle me-1"></i>
                        {item.howToGet}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="d-flex align-items-center justify-content-between flex-wrap gap-2">
                <span className="small text-muted" style={{ fontSize: "0.73rem" }}>
                  <i className="bi bi-shield-lock me-1 text-success"></i>
                  Solo se aceptan enlaces HTTPS verificados (0 scripts externos).
                </span>
                <button
                  type="submit"
                  className="btn btn-success btn-sm rounded-pill px-4 fw-semibold shadow-sm"
                  disabled={saving}
                >
                  {saving ? (
                    <>
                      <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                      Guardando...
                    </>
                  ) : (
                    <>
                      <i className="bi bi-check2-circle me-1"></i>
                      Guardar Enlaces
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </form>
      )}
    </div>
  );
}
