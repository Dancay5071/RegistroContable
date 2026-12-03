import {
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  collection,
  getDocs,
  query,
  where,
  serverTimestamp
} from "firebase/firestore";
import { db } from "./firebase";
import { logActivity } from "./auditService";

const BILLING_CACHE_KEY = "fintrack_billing_config_v1";
const BILLING_DEMO_KEY = "fintrack_billing_demo_v1";
const REQUESTS_DEMO_KEY = "fintrack_payment_requests_demo_v1";
const BILLING_TTL_MS = 10 * 60 * 1000;

let memoryBilling = null;
let memoryBillingLoadedAt = 0;

function getEnvVar(key) {
  try {
    return (import.meta.env && import.meta.env[key]) ? String(import.meta.env[key]).trim() : "";
  } catch {
    return "";
  }
}

export function isValidPaymentUrl(url) {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith("https://")) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes(".")) return false;
    if (host.startsWith("ejemplo.") || host === "example.com") return false;
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function sanitizeWhatsappNumber(raw) {
  if (!raw || typeof raw !== "string") return "";
  return raw.replace(/[^0-9]/g, "");
}

export function getDefaultBillingConfig() {
  return {
    monthlyLink: isValidPaymentUrl(getEnvVar("VITE_MP_LINK_MONTHLY")) ? getEnvVar("VITE_MP_LINK_MONTHLY") : "",
    annualLink: isValidPaymentUrl(getEnvVar("VITE_MP_LINK_ANNUAL")) ? getEnvVar("VITE_MP_LINK_ANNUAL") : "",
    whatsapp: sanitizeWhatsappNumber(getEnvVar("VITE_ADMIN_WHATSAPP")),
    contactEmail: getEnvVar("VITE_ADMIN_EMAIL") || "daniela.cabrera5071@gmail.com"
  };
}

export function mergeBillingConfig(overrides = null) {
  const defaults = getDefaultBillingConfig();
  if (!overrides || typeof overrides !== "object") return defaults;
  return {
    monthlyLink: isValidPaymentUrl(overrides.monthlyLink) ? overrides.monthlyLink.trim() : defaults.monthlyLink,
    annualLink: isValidPaymentUrl(overrides.annualLink) ? overrides.annualLink.trim() : defaults.annualLink,
    whatsapp: sanitizeWhatsappNumber(overrides.whatsapp || defaults.whatsapp),
    contactEmail: (overrides.contactEmail || defaults.contactEmail || "daniela.cabrera5071@gmail.com").trim()
  };
}

export function getCachedBillingConfig(isDemo = false) {
  if (isDemo) {
    try {
      const raw = localStorage.getItem(BILLING_DEMO_KEY);
      return mergeBillingConfig(raw ? JSON.parse(raw) : null);
    } catch {
      return getDefaultBillingConfig();
    }
  }
  if (memoryBilling && Date.now() - memoryBillingLoadedAt < BILLING_TTL_MS) {
    return memoryBilling;
  }
  try {
    const raw = localStorage.getItem(BILLING_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.data && Date.now() - (parsed.timestamp || 0) < BILLING_TTL_MS) {
        memoryBilling = mergeBillingConfig(parsed.data);
        memoryBillingLoadedAt = parsed.timestamp;
        return memoryBilling;
      }
    }
  } catch {
    return getDefaultBillingConfig();
  }
  return getDefaultBillingConfig();
}

export async function loadBillingConfig(isDemo = false, force = false) {
  if (isDemo) {
    return getCachedBillingConfig(true);
  }
  if (!force && memoryBilling && Date.now() - memoryBillingLoadedAt < BILLING_TTL_MS) {
    return memoryBilling;
  }
  try {
    const ref = doc(db, "appConfig", "billing");
    const snap = await getDoc(ref);
    const merged = mergeBillingConfig(snap.exists() ? snap.data() : null);
    memoryBilling = merged;
    memoryBillingLoadedAt = Date.now();
    try {
      localStorage.setItem(BILLING_CACHE_KEY, JSON.stringify({ data: merged, timestamp: memoryBillingLoadedAt }));
    } catch {
      return merged;
    }
    return merged;
  } catch {
    return getCachedBillingConfig(false);
  }
}

export async function saveBillingConfig(configInput, isDemo = false, userId = null) {
  const clean = {
    monthlyLink: isValidPaymentUrl(configInput.monthlyLink) ? configInput.monthlyLink.trim() : "",
    annualLink: isValidPaymentUrl(configInput.annualLink) ? configInput.annualLink.trim() : "",
    whatsapp: sanitizeWhatsappNumber(configInput.whatsapp || ""),
    contactEmail: (configInput.contactEmail || "daniela.cabrera5071@gmail.com").trim()
  };

  if (isDemo) {
    localStorage.setItem(BILLING_DEMO_KEY, JSON.stringify(clean));
    window.dispatchEvent(new CustomEvent("fintrack:billingUpdated", { detail: clean }));
    return clean;
  }

  const ref = doc(db, "appConfig", "billing");
  await setDoc(ref, {
    ...clean,
    updatedBy: userId || "admin",
    updatedAt: serverTimestamp()
  }, { merge: true });

  memoryBilling = clean;
  memoryBillingLoadedAt = Date.now();
  try {
    localStorage.setItem(BILLING_CACHE_KEY, JSON.stringify({ data: clean, timestamp: memoryBillingLoadedAt }));
  } catch {
    memoryBilling = clean;
  }

  window.dispatchEvent(new CustomEvent("fintrack:billingUpdated", { detail: clean }));

  await logActivity(userId || "admin", false, {
    action: "ACTUALIZAR_LINKS_COBRO",
    category: "SUSCRIPCION",
    details: "Configuración de links de Mercado Pago actualizada"
  });

  return clean;
}

export function buildWhatsappProofUrl(whatsappNumber, { userEmail, userId, planType }) {
  const cleanPhone = sanitizeWhatsappNumber(whatsappNumber);
  if (!cleanPhone) return "";
  const planLabel = planType === "annual" ? "Plan Anual Pro ($32.000 ARS)" : "Plan Mensual Pro ($3.900 ARS)";
  const text = `Hola! Acabo de abonar el ${planLabel} en FinTrack. Mi correo de cuenta es: ${userEmail || "sin email"} (ID: ${(userId || "").slice(0, 8)}). Adjunto mi comprobante para activar FinTrack Pro.`;
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
}

export function buildEmailProofUrl(contactEmail, { userEmail, userId, planType }) {
  const dest = (contactEmail || "daniela.cabrera5071@gmail.com").trim();
  const planLabel = planType === "annual" ? "Plan Anual Pro ($32.000 ARS)" : "Plan Mensual Pro ($3.900 ARS)";
  const subject = `Comprobante FinTrack Pro - ${userEmail || "Usuario"}`;
  const body = `Hola,\n\nAcabo de abonar el ${planLabel} por Mercado Pago.\nCuenta: ${userEmail || "sin email"}\nID de usuario: ${userId || "N/A"}\n\nAdjunto el comprobante de pago para la activación de mi Plan Pro.\n\nGracias!`;
  return `mailto:${dest}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function getDemoRequestsStore() {
  try {
    const raw = localStorage.getItem(REQUESTS_DEMO_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveDemoRequestsStore(list) {
  localStorage.setItem(REQUESTS_DEMO_KEY, JSON.stringify(list));
  window.dispatchEvent(new CustomEvent("fintrack:paymentRequestsUpdated"));
}

export async function submitPaymentRequest({ userId, userEmail, userName = "", planType = "annual", referenceNote = "" }, isDemo = false) {
  if (!userId) throw new Error("Se requiere identificación de usuario");
  const isAnnual = planType === "annual";
  const payload = {
    userId,
    userEmail: (userEmail || "").trim(),
    userName: (userName || "").trim(),
    planType: isAnnual ? "annual" : "monthly",
    amount: isAnnual ? 32000 : 3900,
    referenceNote: (referenceNote || "").trim().slice(0, 120),
    status: "pending",
    createdAtIso: new Date().toISOString()
  };

  if (isDemo) {
    const list = getDemoRequestsStore();
    const record = { id: `req_${Date.now()}`, ...payload };
    list.unshift(record);
    saveDemoRequestsStore(list);
    return record;
  }

  const ref = collection(db, "paymentRequests");
  const docRef = await addDoc(ref, {
    ...payload,
    createdAt: serverTimestamp()
  });

  await logActivity(userId, false, {
    action: "SOLICITAR_ACTIVACION_PRO",
    category: "SUSCRIPCION",
    details: `Solicitud enviada para ${isAnnual ? "Plan Anual Pro" : "Plan Mensual Pro"}`
  });

  return { id: docRef.id, ...payload };
}

export async function listPaymentRequestsAdmin(isDemo = false) {
  if (isDemo) {
    return getDemoRequestsStore();
  }
  const ref = collection(db, "paymentRequests");
  const snap = await getDocs(ref);
  const items = [];
  snap.forEach((d) => {
    items.push({ id: d.id, ...d.data() });
  });
  items.sort((a, b) => {
    const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : new Date(a.createdAtIso || 0).getTime();
    const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : new Date(b.createdAtIso || 0).getTime();
    return tb - ta;
  });
  return items;
}

export async function getUserPendingRequests(userId, isDemo = false) {
  if (!userId) return [];
  if (isDemo) {
    return getDemoRequestsStore().filter((r) => r.userId === userId && r.status === "pending");
  }
  try {
    const ref = collection(db, "paymentRequests");
    const q = query(ref, where("userId", "==", userId));
    const snap = await getDocs(q);
    const items = [];
    snap.forEach((d) => {
      const data = d.data();
      if (data.status === "pending") {
        items.push({ id: d.id, ...data });
      }
    });
    return items;
  } catch {
    return [];
  }
}

export async function approvePaymentRequestAdmin(requestItem, adminUserId = "admin", isDemo = false) {
  if (!requestItem?.userId) throw new Error("Solicitud inválida");
  const isAnnual = requestItem.planType === "annual";
  const daysToAdd = isAnnual ? 365 : 30;
  const now = new Date();
  const nextBilling = new Date(now.getTime() + daysToAdd * 24 * 60 * 60 * 1000);

  if (isDemo) {
    const list = getDemoRequestsStore().map((r) =>
      r.id === requestItem.id ? { ...r, status: "approved", resolvedAtIso: now.toISOString() } : r
    );
    saveDemoRequestsStore(list);
    return { status: "active", plan: isAnnual ? "pro_annual" : "pro_monthly", nextBillingDate: nextBilling.toISOString() };
  }

  const subRef = doc(db, "users", requestItem.userId, "config", "subscription");
  await setDoc(subRef, {
    status: "active",
    plan: isAnnual ? "pro_annual" : "pro_monthly",
    gateway: "mercadopago_direct",
    paymentRequestId: requestItem.id,
    lastPaymentDate: now.toISOString(),
    nextBillingDate: nextBilling.toISOString(),
    approvedBy: adminUserId,
    updatedAt: serverTimestamp()
  }, { merge: true });

  const reqRef = doc(db, "paymentRequests", requestItem.id);
  await updateDoc(reqRef, {
    status: "approved",
    approvedBy: adminUserId,
    resolvedAt: serverTimestamp()
  });

  await logActivity(adminUserId, false, {
    action: "APROBAR_PAGO_PRO",
    category: "SUSCRIPCION",
    details: `Plan ${isAnnual ? "Anual" : "Mensual"} activado para ${requestItem.userEmail || requestItem.userId}`
  });

  return { status: "active", plan: isAnnual ? "pro_annual" : "pro_monthly", nextBillingDate: nextBilling.toISOString() };
}

export async function rejectPaymentRequestAdmin(requestId, adminUserId = "admin", isDemo = false) {
  if (!requestId) return;
  if (isDemo) {
    const list = getDemoRequestsStore().map((r) =>
      r.id === requestId ? { ...r, status: "rejected", resolvedAtIso: new Date().toISOString() } : r
    );
    saveDemoRequestsStore(list);
    return;
  }
  const reqRef = doc(db, "paymentRequests", requestId);
  await updateDoc(reqRef, {
    status: "rejected",
    rejectedBy: adminUserId,
    resolvedAt: serverTimestamp()
  });
}

export async function activateUserProManualAdmin(targetUserId, planType = "monthly", adminUserId = "admin", isDemo = false) {
  const cleanUid = (targetUserId || "").trim();
  if (!cleanUid) throw new Error("Ingresa el ID de usuario a activar");
  const isAnnual = planType === "annual";
  const daysToAdd = isAnnual ? 365 : 30;
  const now = new Date();
  const nextBilling = new Date(now.getTime() + daysToAdd * 24 * 60 * 60 * 1000);

  if (isDemo) {
    return { status: "active", plan: isAnnual ? "pro_annual" : "pro_monthly", nextBillingDate: nextBilling.toISOString() };
  }

  const subRef = doc(db, "users", cleanUid, "config", "subscription");
  await setDoc(subRef, {
    status: "active",
    plan: isAnnual ? "pro_annual" : "pro_monthly",
    gateway: "mercadopago_direct",
    lastPaymentDate: now.toISOString(),
    nextBillingDate: nextBilling.toISOString(),
    approvedBy: adminUserId,
    updatedAt: serverTimestamp()
  }, { merge: true });

  await logActivity(adminUserId, false, {
    action: "ACTIVAR_PRO_MANUAL",
    category: "SUSCRIPCION",
    details: `Activación manual ${isAnnual ? "Anual (365d)" : "Mensual (30d)"} para UID: ${cleanUid}`
  });

  return { status: "active", plan: isAnnual ? "pro_annual" : "pro_monthly", nextBillingDate: nextBilling.toISOString() };
}

export async function cancelSubscriptionAutoRenew(userId) {
  if (!userId) {
    throw new Error("Se requiere identificación de usuario");
  }
  const subRef = doc(db, "users", userId, "config", "subscription");
  await setDoc(subRef, {
    autoRenewCancelled: true,
    cancelledAt: new Date().toISOString(),
    updatedAt: serverTimestamp()
  }, { merge: true });
  return {
    success: true,
    message: "Renovación automática marcada como cancelada. Si usaste suscripción de Mercado Pago, recuerda pausarla también desde tu cuenta de Mercado Pago."
  };
}
