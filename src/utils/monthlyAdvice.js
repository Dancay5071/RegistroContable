import { roundCurrency } from "./formatters";
import { getCategoriaGasto } from "./categories";

export const DEFAULT_EOM_WINDOW_DAYS = 7;

export function getMonthWindowInfo(referenceDate = new Date(), windowDays = DEFAULT_EOM_WINDOW_DAYS) {
  const date = referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime())
    ? referenceDate
    : new Date();

  const year = date.getFullYear();
  const month = date.getMonth();
  const day = date.getDate();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysRemaining = Math.max(0, daysInMonth - day);

  return {
    day,
    daysInMonth,
    daysRemaining,
    isEndOfMonth: daysRemaining < windowDays
  };
}

export function buildMonthlyClosingAdvice({
  gastosMes = [],
  resumenAnual = null,
  mesIdx = new Date().getMonth(),
  referenceDate = new Date(),
  windowDays = DEFAULT_EOM_WINDOW_DAYS,
  forceShow = false
} = {}) {
  const windowInfo = getMonthWindowInfo(referenceDate, windowDays);
  const visibleByDate = Boolean(forceShow || windowInfo.isEndOfMonth);

  const listaGastos = Array.isArray(gastosMes) ? gastosMes : [];
  const ingresosMes = roundCurrency(resumenAnual?.ingresosMensuales?.[mesIdx] || 0);
  const ahorrosMes = roundCurrency(resumenAnual?.ahorrosMensuales?.[mesIdx] || 0);
  const gastosMesAnterior = mesIdx > 0 ? roundCurrency(resumenAnual?.gastosMensuales?.[mesIdx - 1] || 0) : 0;

  let totalGastosMes = 0;
  let totalPendienteMes = 0;
  let pendientesCount = 0;
  const porCategoria = {};

  listaGastos.forEach((g) => {
    const monto = roundCurrency(g?.monto || 0);
    if (monto <= 0) return;
    totalGastosMes = roundCurrency(totalGastosMes + monto);

    if ((g?.estadoPago || "pagado") === "pendiente") {
      totalPendienteMes = roundCurrency(totalPendienteMes + monto);
      pendientesCount += 1;
    }

    const catId = g?.categoria || "Otros";
    if (!porCategoria[catId]) {
      porCategoria[catId] = { total: 0, count: 0 };
    }
    porCategoria[catId].total = roundCurrency(porCategoria[catId].total + monto);
    porCategoria[catId].count += 1;
  });

  if (totalGastosMes === 0 && ingresosMes === 0) {
    return {
      visible: false,
      ...windowInfo,
      totalGastosMes: 0
    };
  }

  const categoriasOrdenadas = Object.entries(porCategoria)
    .map(([id, data]) => {
      const meta = getCategoriaGasto(id);
      const pct = totalGastosMes > 0 ? Math.round((data.total / totalGastosMes) * 100) : 0;
      return {
        id,
        nombre: meta.nombre,
        icon: meta.icon,
        total: data.total,
        count: data.count,
        pct
      };
    })
    .sort((a, b) => b.total - a.total);

  const topCategoria = categoriasOrdenadas[0] || null;
  const ahorroPotencial15 = topCategoria ? roundCurrency(topCategoria.total * 0.15) : 0;

  const variacionPct = gastosMesAnterior > 0 && totalGastosMes > 0
    ? Math.round(((totalGastosMes - gastosMesAnterior) / gastosMesAnterior) * 100)
    : null;

  const ratioGastoIngreso = ingresosMes > 0
    ? Math.round((totalGastosMes / ingresosMes) * 100)
    : null;

  const margenDisponible = ingresosMes > 0 ? roundCurrency(ingresosMes - totalGastosMes) : 0;

  let hormigaCount = 0;
  let hormigaTotal = 0;
  const thresholdHormiga = totalGastosMes > 0 ? Math.min(20000, totalGastosMes * 0.08) : 20000;
  listaGastos.forEach((g) => {
    const monto = roundCurrency(g?.monto || 0);
    if (monto > 0 && monto <= thresholdHormiga && ["Comida", "Ocio", "Compras", "Otros"].includes(g?.categoria)) {
      hormigaCount += 1;
      hormigaTotal = roundCurrency(hormigaTotal + monto);
    }
  });

  let variant = "info";
  let icon = "bi-lightbulb-fill";
  let title = "Balance de gastos para el cierre de mes";
  let messageType = "resumen_general";
  let actionType = "gastos";
  let actionLabel = "Revisar gastos";
  let suggestedAmount = ahorroPotencial15;

  if (ingresosMes > 0 && totalGastosMes > ingresosMes) {
    variant = "danger";
    icon = "bi-exclamation-octagon-fill";
    title = "Tus gastos superaron los ingresos del mes";
    messageType = "deficit";
    actionType = "gastos";
    actionLabel = "Auditar gastos";
    suggestedAmount = roundCurrency(totalGastosMes - ingresosMes);
  } else if (pendientesCount > 0 && windowInfo.daysRemaining <= 2) {
    variant = "warning";
    icon = "bi-clock-history";
    title = `Tenés ${pendientesCount} ${pendientesCount === 1 ? "pago pendiente" : "pagos pendientes"} antes del cierre`;
    messageType = "pendientes";
    actionType = "vencimientos";
    actionLabel = "Ver vencimientos";
    suggestedAmount = totalPendienteMes;
  } else if (ratioGastoIngreso !== null && ratioGastoIngreso >= 85) {
    variant = "warning";
    icon = "bi-speedometer2";
    title = `Consumiste el ${ratioGastoIngreso}% de tus ingresos del mes`;
    messageType = "presion_alta";
    actionType = "gastos";
    actionLabel = "Ver categoría líder";
    suggestedAmount = ahorroPotencial15;
  } else if (variacionPct !== null && variacionPct >= 20) {
    variant = "warning";
    icon = "bi-graph-up-arrow";
    title = `Tus gastos subieron ${variacionPct}% frente al mes anterior`;
    messageType = "suba_mensual";
    actionType = "gastos";
    actionLabel = "Analizar gastos";
    suggestedAmount = ahorroPotencial15;
  } else if (topCategoria && topCategoria.pct >= 40) {
    variant = "warning";
    icon = "bi-pie-chart-fill";
    title = `${topCategoria.nombre} concentró el ${topCategoria.pct}% de tus gastos`;
    messageType = "concentracion";
    actionType = "gastos";
    actionLabel = "Ver detalle";
    suggestedAmount = ahorroPotencial15;
  } else if (ingresosMes > 0 && margenDisponible > 0) {
    variant = "success";
    icon = "bi-stars";
    title = "¡Buen cierre de mes! Mantuviste el gasto bajo control";
    messageType = "superavit";
    actionType = "ahorro";
    actionLabel = "Apartar a Ahorro";
    suggestedAmount = roundCurrency(Math.min(margenDisponible, Math.max(0, margenDisponible * 0.25)));
  }

  return {
    visible: visibleByDate,
    ...windowInfo,
    variant,
    icon,
    title,
    messageType,
    actionType,
    actionLabel,
    suggestedAmount,
    totalGastosMes,
    ingresosMes,
    ahorrosMes,
    gastosMesAnterior,
    variacionPct,
    ratioGastoIngreso,
    margenDisponible,
    pendientesCount,
    totalPendienteMes,
    topCategoria,
    ahorroPotencial15,
    hormigaCount,
    hormigaTotal
  };
}
