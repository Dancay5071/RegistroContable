import { logActivity } from "./auditService";

export const SPONSORS_CATALOG = [
  {
    id: "fintrack_pro",
    title: "FinTrack Pro — Potencia tu Análisis",
    description: "Exporta automáticamente a Power BI y Excel con esquemas estrella y fórmulas DAX avanzadas sin anuncios.",
    badge: "Recomendado",
    ctaText: "Ver Planes Pro",
    isInternalPro: true,
    link: null,
    icon: "bi-stars",
    color: "#f59e0b",
    badgeVariant: "warning"
  },
  {
    id: "broker_cedears",
    title: "Inversiones Inteligentes & Dólar MEP",
    description: "Abre tu cuenta comitente sin comisiones fijas y opera acciones globales, CEDEARs y fondos comunes.",
    badge: "Beneficio FinTech",
    ctaText: "Conocer Más",
    isInternalPro: false,
    link: "https://ejemplo.broker/registro?ref=fintrack",
    icon: "bi-graph-up-arrow",
    color: "#10b981",
    badgeVariant: "success"
  },
  {
    id: "tarjeta_cashback",
    title: "Tarjeta Prepaga con Reintegros",
    description: "Recibe hasta 3% de reintegro en tus compras de supermercado y suscripciones en moneda extranjera.",
    badge: "Ahorro",
    ctaText: "Pedir Tarjeta",
    isInternalPro: false,
    link: "https://ejemplo.fintech/tarjeta?ref=fintrack",
    icon: "bi-credit-card-2-front-fill",
    color: "#6366f1",
    badgeVariant: "primary"
  },
  {
    id: "cuenta_remunerada",
    title: "Fondo de Ahorro con Interés Diario",
    description: "Haz rendir tus saldos no utilizados con disponibilidad inmediata las 24 horas del día.",
    badge: "Rendimiento",
    ctaText: "Simular Ganancia",
    isInternalPro: false,
    link: "https://ejemplo.fintech/rendimiento?ref=fintrack",
    icon: "bi-piggy-bank-fill",
    color: "#06b6d4",
    badgeVariant: "info"
  }
];

export function getRandomSponsor(excludeId = null) {
  const available = excludeId 
    ? SPONSORS_CATALOG.filter(s => s.id !== excludeId) 
    : SPONSORS_CATALOG;
  if (!available.length) return SPONSORS_CATALOG[0];
  const randomIndex = Math.floor(Math.random() * available.length);
  return available[randomIndex];
}

export function getSponsorById(id) {
  return SPONSORS_CATALOG.find(s => s.id === id) || SPONSORS_CATALOG[0];
}

export async function logSponsorClick(sponsorId, isDemo = false, userId = null) {
  try {
    await logActivity(userId || "anonymous", isDemo, {
      action: "CLICK_PATROCINIO",
      category: "PUBLICIDAD",
      details: `Interacción con anuncio: ${sponsorId}`
    });
  } catch (error) {
    console.error("Error al registrar click en patrocinio:", error);
  }
}
