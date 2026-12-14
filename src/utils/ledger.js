import { roundCurrency } from "./formatters";

export const clampNonNegative = (val) => Math.max(0, roundCurrency(val));

export function computeLedgerFromTransactions(transactions = []) {
  let montoActual = 0;
  let totalAhorros = 0;
  let totalAhorrosUSD = 0;
  let totalAhorrosEUR = 0;
  const resumenesPorMes = {};

  const ensureMes = (clave) => {
    if (!resumenesPorMes[clave]) {
      resumenesPorMes[clave] = {
        totalIngresos: 0,
        totalGastos: 0,
        totalAhorros: 0,
        totalExtracciones: 0,
        totalAhorrosDesdeSaldo: 0,
        totalExtraccionesHaciaSaldo: 0
      };
    }
    return resumenesPorMes[clave];
  };

  transactions.forEach((tx) => {
    if (!tx || !tx.tipo) return;
    const clave = tx.claveMesAnio || (tx.mes && tx.anio ? `${tx.mes}_${tx.anio}` : null);
    const monto = roundCurrency(tx.monto || 0);

    if (tx.tipo === "gasto") {
      const pagado = (tx.estadoPago || "pagado") === "pagado";
      if (pagado) {
        montoActual = roundCurrency(montoActual - monto);
        if (clave) {
          const r = ensureMes(clave);
          r.totalGastos = roundCurrency(r.totalGastos + monto);
        }
      }
    } else if (tx.tipo === "ingreso") {
      const ahorro = roundCurrency(tx.ahorro || 0);
      montoActual = roundCurrency(montoActual + monto);
      totalAhorros = roundCurrency(totalAhorros + ahorro);
      if (clave) {
        const r = ensureMes(clave);
        r.totalIngresos = roundCurrency(r.totalIngresos + monto);
        r.totalAhorros = roundCurrency(r.totalAhorros + ahorro);
      }
    } else if (tx.tipo === "ahorro") {
      const moneda = tx.moneda || "ARS";
      if (moneda === "USD") {
        totalAhorrosUSD = roundCurrency(totalAhorrosUSD + monto);
      } else if (moneda === "EUR") {
        totalAhorrosEUR = roundCurrency(totalAhorrosEUR + monto);
      } else {
        totalAhorros = roundCurrency(totalAhorros + monto);
        if (clave) {
          const r = ensureMes(clave);
          r.totalAhorros = roundCurrency(r.totalAhorros + monto);
        }
      }
      if (tx.afectaSaldo) {
        const impacto = roundCurrency(
          tx.montoSaldoImpacto !== undefined && tx.montoSaldoImpacto !== null ? tx.montoSaldoImpacto : monto
        );
        if (impacto > 0) {
          montoActual = roundCurrency(montoActual - impacto);
          if (clave) {
            const r = ensureMes(clave);
            r.totalAhorrosDesdeSaldo = roundCurrency(r.totalAhorrosDesdeSaldo + impacto);
          }
        }
      }
    } else if (tx.tipo === "extraccion") {
      const moneda = tx.moneda || "ARS";
      if (moneda === "USD") {
        totalAhorrosUSD = roundCurrency(totalAhorrosUSD - monto);
      } else if (moneda === "EUR") {
        totalAhorrosEUR = roundCurrency(totalAhorrosEUR - monto);
      } else {
        totalAhorros = roundCurrency(totalAhorros - monto);
        if (clave) {
          const r = ensureMes(clave);
          r.totalExtracciones = roundCurrency(r.totalExtracciones + monto);
        }
      }
      if (tx.afectaSaldo) {
        const impacto = roundCurrency(
          tx.montoSaldoImpacto !== undefined && tx.montoSaldoImpacto !== null ? tx.montoSaldoImpacto : monto
        );
        if (impacto > 0) {
          montoActual = roundCurrency(montoActual + impacto);
          if (clave) {
            const r = ensureMes(clave);
            r.totalExtraccionesHaciaSaldo = roundCurrency(r.totalExtraccionesHaciaSaldo + impacto);
          }
        }
      }
    }
  });

  return {
    balances: {
      montoActual: roundCurrency(montoActual),
      totalAhorros: clampNonNegative(totalAhorros),
      totalAhorrosUSD: clampNonNegative(totalAhorrosUSD),
      totalAhorrosEUR: clampNonNegative(totalAhorrosEUR)
    },
    resumenesPorMes
  };
}
