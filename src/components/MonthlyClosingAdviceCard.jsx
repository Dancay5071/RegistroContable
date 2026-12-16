import React from "react";
import { Link } from "react-router-dom";
import { formatoMoneda } from "../utils/formatters";
import { buildMonthlyClosingAdvice } from "../utils/monthlyAdvice";

const VARIANT_STYLES = {
  danger: {
    bg: "var(--badge-danger-bg)",
    border: "var(--badge-danger-border)",
    badgeClass: "bg-danger text-white",
    iconColor: "var(--accent-danger)"
  },
  warning: {
    bg: "var(--badge-warning-bg)",
    border: "var(--badge-warning-border)",
    badgeClass: "bg-warning text-dark",
    iconColor: "var(--accent-warning)"
  },
  success: {
    bg: "var(--badge-success-bg)",
    border: "var(--badge-success-border)",
    badgeClass: "bg-success text-white",
    iconColor: "var(--accent-success)"
  },
  info: {
    bg: "var(--badge-primary-bg)",
    border: "var(--badge-primary-border)",
    badgeClass: "bg-primary text-white",
    iconColor: "var(--accent-primary)"
  }
};

export default function MonthlyClosingAdviceCard({
  mesActual,
  anioActual,
  mesIdx,
  gastosMes,
  resumenAnual,
  monedaPrincipal = "ARS",
  isPrivate = false,
  maskAmount = (v) => v,
  dismissed = false,
  onDismiss,
  onOpenQuickAhorro,
  onOpenVencimientos
}) {
  if (dismissed) return null;

  const advice = buildMonthlyClosingAdvice({
    gastosMes,
    resumenAnual,
    mesIdx
  });

  if (!advice || !advice.visible) return null;

  const palette = VARIANT_STYLES[advice.variant] || VARIANT_STYLES.info;
  const fmt = (val) => maskAmount(formatoMoneda(val, monedaPrincipal));

  const renderDescription = () => {
    switch (advice.messageType) {
      case "deficit":
        return (
          <>
            Cerrando {mesActual} gastaste{" "}
            <strong className={isPrivate ? "privacy-masked" : ""}>{fmt(advice.totalGastosMes)}</strong>{" "}
            (<strong className={isPrivate ? "privacy-masked" : ""}>{fmt(advice.suggestedAmount)}</strong> por encima de tus ingresos).
            {advice.topCategoria && (
              <> El rubro líder fue <strong>{advice.topCategoria.nombre}</strong> ({advice.topCategoria.pct}%).</>
            )}
          </>
        );
      case "pendientes":
        return (
          <>
            Tienes{" "}
            <strong className={isPrivate ? "privacy-masked" : ""}>{fmt(advice.totalPendienteMes)}</strong>{" "}
            sin abonar antes del cierre de {mesActual}. Saldarlos a tiempo evita recargos y mantiene limpio tu saldo inicial del próximo mes.
          </>
        );
      case "presion_alta":
        return (
          <>
            Llevas gastado{" "}
            <strong className={isPrivate ? "privacy-masked" : ""}>{fmt(advice.totalGastosMes)}</strong>{" "}
            este mes.{" "}
            {advice.topCategoria && (
              <>
                Si recortas un 15% en <strong>{advice.topCategoria.nombre}</strong> el próximo mes liberarías{" "}
                <strong className={isPrivate ? "privacy-masked" : ""}>{fmt(advice.ahorroPotencial15)}</strong>.
              </>
            )}
          </>
        );
      case "suba_mensual":
        return (
          <>
            Pasaste de{" "}
            <strong className={isPrivate ? "privacy-masked" : ""}>{fmt(advice.gastosMesAnterior)}</strong> a{" "}
            <strong className={isPrivate ? "privacy-masked" : ""}>{fmt(advice.totalGastosMes)}</strong> en {mesActual}.{" "}
            {advice.topCategoria && (
              <>
                Revisar <strong>{advice.topCategoria.nombre}</strong> ({advice.topCategoria.pct}%) puede ahorrarte{" "}
                <strong className={isPrivate ? "privacy-masked" : ""}>{fmt(advice.ahorroPotencial15)}</strong> bajando un 15%.
              </>
            )}
          </>
        );
      case "concentracion":
        return (
          <>
            Solo en <strong>{advice.topCategoria?.nombre}</strong> sumaste{" "}
            <strong className={isPrivate ? "privacy-masked" : ""}>{fmt(advice.topCategoria?.total || 0)}</strong> en {mesActual}.{" "}
            Fijar un tope un 15% menor para el mes próximo te daría{" "}
            <strong className={isPrivate ? "privacy-masked" : ""}>{fmt(advice.ahorroPotencial15)}</strong> extra para ahorrar.
          </>
        );
      case "superavit":
        return (
          <>
            Cerrás {mesActual} con un margen de{" "}
            <strong className={isPrivate ? "privacy-masked" : ""}>{fmt(advice.margenDisponible)}</strong>{" "}
            (usaste {advice.ratioGastoIngreso}% de tus ingresos). Buena oportunidad para apartar{" "}
            <strong className={isPrivate ? "privacy-masked" : ""}>{fmt(advice.suggestedAmount)}</strong> en una meta de ahorro.
          </>
        );
      default:
        return (
          <>
            Acumulaste{" "}
            <strong className={isPrivate ? "privacy-masked" : ""}>{fmt(advice.totalGastosMes)}</strong>{" "}
            en gastos durante {mesActual}
            {advice.topCategoria ? (
              <> (principal: <strong>{advice.topCategoria.nombre}</strong> con {advice.topCategoria.pct}%).</>
            ) : "."}
          </>
        );
    }
  };

  const renderAction = () => {
    if (advice.actionType === "ahorro" && onOpenQuickAhorro) {
      return (
        <button
          type="button"
          className="btn btn-sm btn-success rounded-pill px-3 fw-semibold shadow-sm text-nowrap"
          onClick={onOpenQuickAhorro}
        >
          <i className="bi bi-piggy-bank me-1" aria-hidden="true"></i>
          {advice.actionLabel}
        </button>
      );
    }
    if (advice.actionType === "vencimientos" && onOpenVencimientos) {
      return (
        <button
          type="button"
          className="btn btn-sm btn-warning text-dark rounded-pill px-3 fw-semibold shadow-sm text-nowrap"
          onClick={onOpenVencimientos}
        >
          <i className="bi bi-bell me-1" aria-hidden="true"></i>
          {advice.actionLabel}
        </button>
      );
    }
    if (advice.actionType === "resumen") {
      return (
        <Link
          to="/resumen"
          className="btn btn-sm btn-primary rounded-pill px-3 fw-semibold shadow-sm text-nowrap"
        >
          <i className="bi bi-bar-chart-line me-1" aria-hidden="true"></i>
          Ver Resumen
        </Link>
      );
    }
    return (
      <Link
        to="/gastos/consultar"
        className="btn btn-sm btn-outline-dark rounded-pill px-3 fw-semibold shadow-sm text-nowrap"
      >
        <i className="bi bi-receipt me-1" aria-hidden="true"></i>
        {advice.actionLabel}
      </Link>
    );
  };

  return (
    <section
      aria-label={`Consejo de cierre de fin de mes para ${mesActual} ${anioActual}`}
      className="rounded-4 border shadow-sm p-3 p-md-4 mb-3 mb-md-4"
      style={{
        backgroundColor: palette.bg,
        borderColor: palette.border
      }}
    >
      <div className="d-flex align-items-start justify-content-between gap-2">
        <div className="d-flex align-items-start gap-2 gap-sm-3 min-width-0">
          <div
            className="rounded-circle d-none d-sm-flex align-items-center justify-content-center flex-shrink-0 shadow-sm"
            style={{
              width: "42px",
              height: "42px",
              backgroundColor: "var(--bg-card)",
              color: palette.iconColor,
              border: `1px solid ${palette.border}`
            }}
          >
            <i className={`bi ${advice.icon} fs-5`} aria-hidden="true"></i>
          </div>

          <div className="min-width-0">
            <div className="d-flex align-items-center gap-2 flex-wrap mb-1">
              <span className={`badge rounded-pill ${palette.badgeClass}`} style={{ fontSize: "0.7rem" }}>
                Cierre de {mesActual}
              </span>
              <span className="badge badge-theme-neutral rounded-pill" style={{ fontSize: "0.68rem" }}>
                {advice.daysRemaining === 0
                  ? "Último día del mes"
                  : advice.daysRemaining === 1
                    ? "Queda 1 día"
                    : `Quedan ${advice.daysRemaining} días`}
              </span>
              <h2 className="h6 fw-bold mb-0 text-dark">
                {advice.title}
              </h2>
            </div>

            <p className="small text-muted mb-2 mb-md-3" style={{ lineHeight: 1.45 }}>
              {renderDescription()}
            </p>

            <div className="d-flex flex-wrap align-items-center gap-2">
              {advice.topCategoria && (
                <span className="badge badge-theme-neutral rounded-pill px-2 py-1" style={{ fontSize: "0.72rem" }}>
                  <i className={`bi ${advice.topCategoria.icon} me-1`} aria-hidden="true"></i>
                  Top: {advice.topCategoria.nombre} ({advice.topCategoria.pct}%)
                </span>
              )}
              {advice.variacionPct !== null && (
                <span className="badge badge-theme-neutral rounded-pill px-2 py-1" style={{ fontSize: "0.72rem" }}>
                  <i className={`bi ${advice.variacionPct > 0 ? "bi-arrow-up-right text-danger" : "bi-arrow-down-right text-success"} me-1`} aria-hidden="true"></i>
                  Vs. mes anterior: {advice.variacionPct > 0 ? `+${advice.variacionPct}%` : `${advice.variacionPct}%`}
                </span>
              )}
              {advice.hormigaCount >= 4 && (
                <span className="badge badge-theme-neutral rounded-pill px-2 py-1" style={{ fontSize: "0.72rem" }}>
                  <i className="bi bi-cup-hot me-1 text-warning" aria-hidden="true"></i>
                  {advice.hormigaCount} gastos chicos (<span className={isPrivate ? "privacy-masked" : ""}>{fmt(advice.hormigaTotal)}</span>)
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="d-flex align-items-center gap-2 flex-shrink-0">
          <div className="d-none d-md-block">{renderAction()}</div>
          {onDismiss && (
            <button
              type="button"
              className="btn-close"
              aria-label={`Ocultar consejo de cierre de ${mesActual} hasta el próximo mes`}
              title="Ocultar hasta el próximo mes"
              onClick={onDismiss}
            ></button>
          )}
        </div>
      </div>

      <div className="d-md-none mt-2 pt-2 border-top d-flex justify-content-end" style={{ borderColor: palette.border }}>
        {renderAction()}
      </div>
    </section>
  );
}
