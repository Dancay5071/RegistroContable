import { useState, useEffect, useCallback } from "react";
import {
  getDolarRates,
  getRateForCurrency,
  getCachedDolarSnapshot,
  subscribeDolarRates,
  DEFAULT_RATES_LATAM
} from "../services/dolarService";

export function useDolar() {
  const initialSnapshot = getCachedDolarSnapshot();
  const [rates, setRates] = useState(() => initialSnapshot?.rates || null);
  const [ratesLatam, setRatesLatam] = useState(() => initialSnapshot?.ratesLatam || DEFAULT_RATES_LATAM);
  const [loading, setLoading] = useState(() => !initialSnapshot?.rates);
  const [isStale, setIsStale] = useState(() => Boolean(initialSnapshot?.isStale));
  const [timestamp, setTimestamp] = useState(() => initialSnapshot?.timestamp || null);

  const applySnapshot = useCallback((res) => {
    if (!res) return;
    if (res.rates) setRates(res.rates);
    if (res.ratesLatam) setRatesLatam(res.ratesLatam);
    setIsStale(Boolean(res.isStale));
    if (res.timestamp) setTimestamp(res.timestamp);
    setLoading(false);
  }, []);

  const cargarCotizaciones = useCallback(async (force = false) => {
    try {
      const res = await getDolarRates(force);
      applySnapshot(res);
    } catch (err) {
      console.error("Error en useDolar:", err);
      setLoading(false);
    }
  }, [applySnapshot]);

  useEffect(() => {
    const unsubscribe = subscribeDolarRates(applySnapshot);
    cargarCotizaciones(false);

    const interval = setInterval(() => {
      cargarCotizaciones(false);
    }, 3 * 60 * 1000);

    const handleVisibilityOrFocus = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        cargarCotizaciones(false);
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      unsubscribe();
      clearInterval(interval);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [applySnapshot, cargarCotizaciones]);

  const blue = rates?.blue || { compra: 1530, venta: 1550, nombre: "Dólar Blue" };
  const oficial = rates?.oficial || { compra: 1510, venta: 1560, nombre: "Dólar Oficial" };
  const mep = rates?.bolsa || { compra: 1550, venta: 1580, nombre: "Dólar MEP" };

  const getRate = useCallback((currencyCode) => {
    return getRateForCurrency(currencyCode, rates, ratesLatam);
  }, [rates, ratesLatam]);

  const convertirUSDaARS = useCallback((montoUSD, tipo = "blue") => {
    const cotizacion = rates?.[tipo]?.venta || blue?.venta || DEFAULT_RATES_LATAM.ARS;
    return Number(montoUSD || 0) * cotizacion;
  }, [rates, blue]);

  const convertirARSaUSD = useCallback((montoARS, tipo = "blue") => {
    const cotizacion = rates?.[tipo]?.venta || blue?.venta || DEFAULT_RATES_LATAM.ARS;
    return cotizacion > 0 ? Number(montoARS || 0) / cotizacion : 0;
  }, [rates, blue]);

  const convertirUSDaMoneda = useCallback((montoUSD, targetCurrency = "ARS") => {
    const r = getRate(targetCurrency);
    return Number(montoUSD || 0) * r;
  }, [getRate]);

  return {
    rates,
    ratesLatam,
    blue,
    oficial,
    mep,
    loading,
    isStale,
    timestamp,
    getRate,
    convertirUSDaMoneda,
    refresh: () => cargarCotizaciones(true),
    convertirUSDaARS,
    convertirARSaUSD
  };
}
