import { roundCurrency } from "../utils/formatters";

const CACHE_KEY = "fintrack_dolar_cache";
const TTL_MS = 3 * 60 * 1000;

const dolarListeners = new Set();
let inFlightFetch = null;
let lastSnapshot = null;
let storageListenerAttached = false;

function readCachedPayload() {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.warn("No se pudo leer la caché local de cotizaciones:", err);
    return null;
  }
}

function notifyDolarListeners(snapshot) {
  if (!snapshot) return;
  lastSnapshot = snapshot;
  dolarListeners.forEach((cb) => {
    try {
      cb(snapshot);
    } catch (err) {
      console.warn("Error notificando actualización de cotizaciones:", err);
    }
  });
}

export function getCachedDolarSnapshot() {
  if (lastSnapshot) return lastSnapshot;
  const cached = readCachedPayload();
  if (cached?.rates) {
    lastSnapshot = {
      rates: cached.rates,
      ratesLatam: cached.ratesLatam || DEFAULT_RATES_LATAM,
      rawList: cached.rawList || [],
      timestamp: cached.timestamp,
      isStale: Date.now() - (cached.timestamp || 0) >= TTL_MS
    };
    return lastSnapshot;
  }
  return null;
}

export function subscribeDolarRates(listener) {
  if (typeof listener !== "function") return () => {};
  dolarListeners.add(listener);

  if (typeof window !== "undefined" && !storageListenerAttached) {
    storageListenerAttached = true;
    window.addEventListener("storage", (e) => {
      if (e.key === CACHE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed?.rates) {
            notifyDolarListeners({
              rates: parsed.rates,
              ratesLatam: parsed.ratesLatam || DEFAULT_RATES_LATAM,
              rawList: parsed.rawList || [],
              timestamp: parsed.timestamp,
              isStale: false
            });
          }
        } catch {
          // Ignorar payload inválido entre pestañas
        }
      }
    });
  }

  return () => {
    dolarListeners.delete(listener);
  };
}

export const DEFAULT_RATES_LATAM = {
  ARS: 1550,
  BRL: 5.85,
  MXN: 19.60,
  CLP: 1030,
  COP: 3600,
  PEN: 3.48,
  UYU: 40.50,
  EUR: 0.91,
  USD: 1.00,
  USDT: 1.00
};

const DEFAULT_RATES = {
  blue: { compra: 1530, venta: 1550, nombre: "Dólar Blue" },
  oficial: { compra: 1510, venta: 1560, nombre: "Dólar Oficial" },
  bolsa: { compra: 1550, venta: 1580, nombre: "Dólar MEP" }
};

export function getRateForCurrency(currencyCode, rates, ratesLatam) {
  if (!currencyCode || currencyCode === "USD" || currencyCode === "USDT") return 1;
  if (currencyCode === "ARS") {
    return Number(rates?.blue?.venta || ratesLatam?.ARS || DEFAULT_RATES_LATAM.ARS);
  }
  return Number(ratesLatam?.[currencyCode] || DEFAULT_RATES_LATAM[currencyCode] || 1);
}

export function convertCurrency(amount, fromCurrency = "ARS", toCurrency = "ARS", rates = null, ratesLatam = null) {
  const cleanAmount = Number(amount);
  if (!Number.isFinite(cleanAmount)) return 0;
  if (!fromCurrency || !toCurrency || fromCurrency === toCurrency) {
    return roundCurrency(cleanAmount);
  }
  const fromRate = getRateForCurrency(fromCurrency, rates, ratesLatam);
  const toRate = getRateForCurrency(toCurrency, rates, ratesLatam);
  if (!fromRate || !toRate) return roundCurrency(cleanAmount);
  const inUsd = cleanAmount / fromRate;
  return roundCurrency(inUsd * toRate);
}

export async function getDolarRates(forceRefresh = false) {
  const cachedPayload = readCachedPayload();
  const now = Date.now();
  const isFresh = cachedPayload && (now - cachedPayload.timestamp < TTL_MS);

  if (isFresh && !forceRefresh) {
    const freshSnapshot = {
      rates: cachedPayload.rates,
      ratesLatam: cachedPayload.ratesLatam || DEFAULT_RATES_LATAM,
      rawList: cachedPayload.rawList || [],
      timestamp: cachedPayload.timestamp,
      isStale: false
    };
    if (!lastSnapshot || (freshSnapshot.timestamp || 0) > (lastSnapshot.timestamp || 0)) {
      notifyDolarListeners(freshSnapshot);
    }
    return freshSnapshot;
  }

  if (inFlightFetch && !forceRefresh) {
    return inFlightFetch;
  }

  const runFetch = async () => {
    try {
      const [dolarRes, erRes] = await Promise.allSettled([
        fetch("https://dolarapi.com/v1/dolares", {
          headers: { Accept: "application/json" },
          cache: "no-store"
        }).then((r) => (r.ok ? r.json() : null)),
        fetch("https://open.er-api.com/v6/latest/USD", {
          headers: { Accept: "application/json" },
          cache: "no-store"
        }).then((r) => (r.ok ? r.json() : null))
      ]);

      const byCasa = {};
      let rawList = [];
      if (dolarRes.status === "fulfilled" && Array.isArray(dolarRes.value)) {
        rawList = dolarRes.value;
        rawList.forEach((item) => {
          byCasa[item.casa] = {
            compra: Number(item.compra),
            venta: Number(item.venta),
            nombre: item.nombre,
            fechaActualizacion: item.fechaActualizacion
          };
        });
      }

      const latamRates = { ...DEFAULT_RATES_LATAM };
      if (erRes.status === "fulfilled" && erRes.value?.rates) {
        const r = erRes.value.rates;
        if (r.BRL) latamRates.BRL = Number(r.BRL);
        if (r.MXN) latamRates.MXN = Number(r.MXN);
        if (r.CLP) latamRates.CLP = Number(r.CLP);
        if (r.COP) latamRates.COP = Number(r.COP);
        if (r.PEN) latamRates.PEN = Number(r.PEN);
        if (r.UYU) latamRates.UYU = Number(r.UYU);
        if (r.EUR) latamRates.EUR = Number(r.EUR);
      }

      if (byCasa.blue?.venta) {
        latamRates.ARS = byCasa.blue.venta;
      }

      const finalRates = Object.keys(byCasa).length > 0 ? byCasa : (cachedPayload?.rates || DEFAULT_RATES);
      const fetchedAt = Date.now();

      const payload = {
        timestamp: fetchedAt,
        rates: finalRates,
        ratesLatam: latamRates,
        rawList
      };

      if (typeof localStorage !== "undefined") {
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
        } catch (saveErr) {
          console.warn("No se pudo guardar la cotización en localStorage:", saveErr);
        }
      }

      const snapshot = {
        rates: finalRates,
        ratesLatam,
        rawList,
        timestamp: fetchedAt,
        isStale: Object.keys(byCasa).length === 0
      };
      notifyDolarListeners(snapshot);
      return snapshot;
    } catch (error) {
      console.warn("Fallo al consultar cotizaciones, aplicando fallback:", error.message);

      if (cachedPayload && cachedPayload.rates) {
        const staleCache = {
          rates: cachedPayload.rates,
          ratesLatam: cachedPayload.ratesLatam || DEFAULT_RATES_LATAM,
          rawList: cachedPayload.rawList || [],
          timestamp: cachedPayload.timestamp,
          isStale: true
        };
        notifyDolarListeners(staleCache);
        return staleCache;
      }

      const fallbackSnapshot = {
        rates: DEFAULT_RATES,
        ratesLatam: DEFAULT_RATES_LATAM,
        rawList: [],
        timestamp: Date.now(),
        isStale: true
      };
      notifyDolarListeners(fallbackSnapshot);
      return fallbackSnapshot;
    } finally {
      inFlightFetch = null;
    }
  };

  inFlightFetch = runFetch();
  return inFlightFetch;
}
