import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";
import { logActivity } from "./auditService";

const CACHE_KEY = "fintrack_affiliates_cache_v1";
const DEMO_KEY = "fintrack_affiliates_demo_v1";
const CACHE_TTL_MS = 10 * 60 * 1000;

let memoryOverrides = null;
let memoryLoadedAt = 0;

function getEnvVar(key) {
  try {
    return (import.meta.env && import.meta.env[key]) ? String(import.meta.env[key]).trim() : "";
  } catch {
    return "";
  }
}

export function isValidReferralUrl(url) {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith("https://")) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes(".")) return false;
    if (host.startsWith("ejemplo.") || host === "example.com" || host.endsWith(".example.com")) {
      return false;
    }
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const SPONSORS_CATALOG = [
  {
    id: "fintrack_pro",
    provider: "FinTrack Pro",
    envKey: null,
    howToGet: "Anuncio interno activo automáticamente conectado a tu checkout de Mercado Pago.",
    title: "FinTrack Pro — Potencia tu Análisis",
    description: "Exporta tus finanzas a Power BI y Excel con esquemas estrella y fórmulas DAX avanzadas, 100% sin anuncios.",
    badge: "Recomendado",
    ctaText: "Ver Planes Pro",
    isInternalPro: true,
    link: null,
    icon: "bi-stars",
    color: "#f59e0b",
    badgeVariant: "warning"
  },
  {
    id: "mercadopago",
    provider: "Mercado Pago",
    envKey: "VITE_REF_MERCADOPAGO",
    howToGet: "App Mercado Pago → Invitá y ganá → Copiar enlace",
    title: "Mercado Pago — Cuenta Digital y Rendimientos",
    description: "Abre tu cuenta gratuita, haz rendir tu dinero a diario y accede a descuentos y reintegros con tu enlace de invitación.",
    badge: "Beneficio FinTech",
    ctaText: "Abrir Cuenta",
    isInternalPro: false,
    link: "",
    icon: "bi-wallet2",
    color: "#009ee3",
    badgeVariant: "info"
  },
  {
    id: "lemon_cash",
    provider: "Lemon Cash",
    envKey: "VITE_REF_LEMON",
    howToGet: "App Lemon Cash → Perfil → Invitar amigos → Copiar link",
    title: "Lemon Cash — Tarjeta Internacional con Cashback",
    description: "Solicita tu tarjeta prepaga sin costo de mantenimiento y recibe reintegros en cada compra local o internacional.",
    badge: "Cashback",
    ctaText: "Pedir Tarjeta",
    isInternalPro: false,
    link: "",
    icon: "bi-credit-card-2-front-fill",
    color: "#00b341",
    badgeVariant: "success"
  },
  {
    id: "belo",
    provider: "Belo",
    envKey: "VITE_REF_BELO",
    howToGet: "App Belo → Invitar amigos → Copiar tu enlace",
    title: "Belo — Dólares Digitales y Cobros Globales",
    description: "Recibe pagos del exterior, ahorra en dólares digitales y paga suscripciones internacionales sin comisiones ocultas.",
    badge: "Divisas",
    ctaText: "Crear Cuenta",
    isInternalPro: false,
    link: "",
    icon: "bi-currency-exchange",
    color: "#6366f1",
    badgeVariant: "primary"
  },
  {
    id: "uala",
    provider: "Ualá",
    envKey: "VITE_REF_UALA",
    howToGet: "App Ualá → Invitá y ganá → Compartir link",
    title: "Ualá — Cuenta Remunerada con Interés Diario",
    description: "Haz crecer tus saldos disponibles todos los días con liquidez inmediata las 24 horas y tarjeta sin mantenimiento.",
    badge: "Rendimiento",
    ctaText: "Conocer Beneficio",
    isInternalPro: false,
    link: "",
    icon: "bi-piggy-bank-fill",
    color: "#0284c7",
    badgeVariant: "primary"
  },
  {
    id: "naranjax",
    provider: "Naranja X",
    envKey: "VITE_REF_NARANJAX",
    howToGet: "App Naranja X → Invitar amigos → Copiar enlace",
    title: "Naranja X — Frascos de Ahorro y Rendimiento",
    description: "Organiza tus metas en frascos con tasa competitiva y disponibilidad directa desde tu celular.",
    badge: "Ahorro",
    ctaText: "Explorar Cuenta",
    isInternalPro: false,
    link: "",
    icon: "bi-safe2-fill",
    color: "#f97316",
    badgeVariant: "warning"
  },
  {
    id: "broker_mep",
    provider: "Broker Inversiones (IOL / Cocos / Balanz)",
    envKey: "VITE_REF_BROKER",
    howToGet: "Tu broker (IOL, Cocos, Balanz, Interactive Brokers) → Programa de referidos",
    title: "Invierte en Dólar MEP, CEDEARs y Fondos",
    description: "Abre tu cuenta comitente sin costo de mantenimiento y opera bonos, acciones globales y dólar bolsa regulado.",
    badge: "Inversiones",
    ctaText: "Abrir Comitente",
    isInternalPro: false,
    link: "",
    icon: "bi-graph-up-arrow",
    color: "#10b981",
    badgeVariant: "success"
  }
];

export function resolveSponsorLink(sponsor, overrides = null) {
  if (!sponsor || sponsor.isInternalPro) return null;
  const overrideEntry = overrides && overrides[sponsor.id];
  if (overrideEntry !== undefined && overrideEntry !== null) {
    if (typeof overrideEntry === "string") {
      return isValidReferralUrl(overrideEntry) ? overrideEntry.trim() : "";
    }
    if (typeof overrideEntry === "object") {
      if (overrideEntry.enabled === false) return "";
      const candidate = overrideEntry.link || "";
      return isValidReferralUrl(candidate) ? candidate.trim() : "";
    }
  }
  const envLink = sponsor.envKey ? getEnvVar(sponsor.envKey) : "";
  if (isValidReferralUrl(envLink)) return envLink;
  if (isValidReferralUrl(sponsor.link)) return sponsor.link.trim();
  return "";
}

export function getActiveSponsors(overrides = null) {
  return SPONSORS_CATALOG
    .map((sponsor) => {
      if (sponsor.isInternalPro) return sponsor;
      const resolvedLink = resolveSponsorLink(sponsor, overrides);
      if (!resolvedLink) return null;
      return { ...sponsor, link: resolvedLink };
    })
    .filter(Boolean);
}

export function getRandomSponsor(excludeId = null, overrides = null) {
  const active = getActiveSponsors(overrides);
  const available = excludeId
    ? active.filter((s) => s.id !== excludeId)
    : active;
  const pool = available.length > 0 ? available : active;
  if (!pool.length) return SPONSORS_CATALOG[0];
  const randomIndex = Math.floor(Math.random() * pool.length);
  return pool[randomIndex];
}

export function getSponsorById(id, overrides = null) {
  const base = SPONSORS_CATALOG.find((s) => s.id === id) || SPONSORS_CATALOG[0];
  if (base.isInternalPro) return base;
  return { ...base, link: resolveSponsorLink(base, overrides) };
}

export function getCachedAffiliateOverrides(isDemo = false) {
  if (isDemo) {
    try {
      const raw = localStorage.getItem(DEMO_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }
  if (memoryOverrides && Date.now() - memoryLoadedAt < CACHE_TTL_MS) {
    return memoryOverrides;
  }
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.data && Date.now() - (parsed.timestamp || 0) < CACHE_TTL_MS) {
        memoryOverrides = parsed.data;
        memoryLoadedAt = parsed.timestamp;
        return parsed.data;
      }
    }
  } catch {
    return {};
  }
  return {};
}

export async function loadAffiliateOverrides(isDemo = false, force = false) {
  if (isDemo) {
    return getCachedAffiliateOverrides(true);
  }
  if (!force && memoryOverrides && Date.now() - memoryLoadedAt < CACHE_TTL_MS) {
    return memoryOverrides;
  }
  try {
    const ref = doc(db, "appConfig", "affiliates");
    const snap = await getDoc(ref);
    const data = snap.exists() ? (snap.data()?.links || {}) : {};
    memoryOverrides = data;
    memoryLoadedAt = Date.now();
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ data, timestamp: memoryLoadedAt }));
    } catch {
      return data;
    }
    return data;
  } catch {
    return getCachedAffiliateOverrides(false);
  }
}

export async function saveAffiliateOverrides(linksMap, isDemo = false, userId = null) {
  const sanitized = {};
  SPONSORS_CATALOG.forEach((s) => {
    if (s.isInternalPro) return;
    const rawVal = linksMap[s.id];
    const urlStr = typeof rawVal === "string" ? rawVal.trim() : (rawVal?.link || "").trim();
    if (urlStr && isValidReferralUrl(urlStr)) {
      sanitized[s.id] = { link: urlStr, enabled: true };
    } else {
      sanitized[s.id] = { link: "", enabled: false };
    }
  });

  if (isDemo) {
    localStorage.setItem(DEMO_KEY, JSON.stringify(sanitized));
    window.dispatchEvent(new CustomEvent("fintrack:affiliatesUpdated", { detail: sanitized }));
    return sanitized;
  }

  const ref = doc(db, "appConfig", "affiliates");
  await setDoc(ref, {
    links: sanitized,
    updatedBy: userId || "admin",
    updatedAt: serverTimestamp()
  }, { merge: true });

  memoryOverrides = sanitized;
  memoryLoadedAt = Date.now();
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ data: sanitized, timestamp: memoryLoadedAt }));
  } catch {
    memoryOverrides = sanitized;
  }

  window.dispatchEvent(new CustomEvent("fintrack:affiliatesUpdated", { detail: sanitized }));

  await logActivity(userId || "admin", false, {
    action: "ACTUALIZAR_AFILIADOS",
    category: "PUBLICIDAD",
    details: `Enlaces de referidos actualizados (${Object.values(sanitized).filter((x) => x.enabled).length} activos)`
  });

  return sanitized;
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
