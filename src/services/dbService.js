import { 
  db 
} from "./firebase";
import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  setDoc, 
  onSnapshot, 
  query, 
  where, 
  orderBy,
  limit,
  runTransaction,
  writeBatch,
  serverTimestamp 
} from "firebase/firestore";
import { MESES, roundCurrency } from "../utils/formatters";
import { clampNonNegative, computeLedgerFromTransactions } from "../utils/ledger";

export { computeLedgerFromTransactions };

export function listenUserBalances(userId, callback) {
  if (!userId) return () => {};

  const balancesDoc = doc(db, "users", userId, "config", "balances");

  return onSnapshot(balancesDoc, (docSnap) => {
    if (docSnap.exists()) {
      const data = docSnap.data();
      callback({
        montoActual: Number(data.montoActual || 0),
        totalAhorros: Number(data.totalAhorros || data.totalAhorrosARS || 0),
        totalAhorrosUSD: Number(data.totalAhorrosUSD || 0),
        totalAhorrosEUR: Number(data.totalAhorrosEUR || 0)
      });
    } else {
      setDoc(balancesDoc, { 
        montoActual: 0, 
        totalAhorros: 0,
        totalAhorrosUSD: 0,
        totalAhorrosEUR: 0
      }, { merge: true });
      callback({ montoActual: 0, totalAhorros: 0, totalAhorrosUSD: 0, totalAhorrosEUR: 0 });
    }
  }, (error) => {
    console.error("Error al escuchar balances del usuario:", error);
    callback({ montoActual: 0, totalAhorros: 0, totalAhorrosUSD: 0, totalAhorrosEUR: 0 });
  });
}

export async function addGastoUser(userId, {
  mes,
  anio,
  descripcion,
  monto,
  moneda = "ARS",
  montoOriginal = null,
  monedaBase = null,
  tipoCambio = 1,
  categoria = "Otros",
  fechaVencimiento,
  estadoPago = "pagado"
}) {
  const clave = `${mes}_${anio}`;
  const transaccionesRef = collection(db, "users", userId, "transacciones");
  const newTxRef = doc(transaccionesRef);
  const balancesRef = doc(db, "users", userId, "config", "balances");
  const resumenRef = doc(db, "users", userId, "resumenesMensuales", clave);

  const montoBase = roundCurrency(monto);
  const estadoFinal = estadoPago || (fechaVencimiento ? "pendiente" : "pagado");

  const payload = {
    tipo: "gasto",
    descripcion: descripcion.trim(),
    categoria: categoria || "Otros",
    monto: montoBase,
    moneda: moneda || "ARS",
    mes,
    anio: Number(anio),
    claveMesAnio: clave,
    estadoPago: estadoFinal,
    createdAt: serverTimestamp()
  };
  if (montoOriginal !== null && montoOriginal !== undefined) {
    payload.montoOriginal = roundCurrency(montoOriginal);
    payload.monedaBase = monedaBase || "ARS";
    payload.tipoCambio = Number(tipoCambio) || 1;
  }
  if (fechaVencimiento) {
    payload.fechaVencimiento = fechaVencimiento;
  }

  await runTransaction(db, async (transaction) => {
    let balData = {};
    let resData = {};
    if (estadoFinal === "pagado") {
      const [balSnap, resSnap] = await Promise.all([
        transaction.get(balancesRef),
        transaction.get(resumenRef)
      ]);
      balData = balSnap.exists() ? balSnap.data() : {};
      resData = resSnap.exists() ? resSnap.data() : {};
    }

    transaction.set(newTxRef, payload);

    if (estadoFinal === "pagado") {
      transaction.set(balancesRef, {
        montoActual: roundCurrency((balData.montoActual || 0) - montoBase)
      }, { merge: true });
      transaction.set(resumenRef, {
        totalGastos: clampNonNegative((resData.totalGastos || 0) + montoBase)
      }, { merge: true });
    }
  });

  return newTxRef.id;
}

export async function pagarGastoPendienteUser(userId, id, gasto = null) {
  const transaccionRef = doc(db, "users", userId, "transacciones", id);
  const balancesRef = doc(db, "users", userId, "config", "balances");

  await runTransaction(db, async (transaction) => {
    const txSnap = await transaction.get(transaccionRef);
    if (!txSnap.exists()) {
      throw new Error("El gasto pendiente ya no existe.");
    }
    const txData = txSnap.data();
    if (txData.estadoPago !== "pendiente") {
      throw new Error("Este gasto ya fue marcado como pagado.");
    }

    const clave = txData.claveMesAnio || `${txData.mes}_${txData.anio}` || (gasto ? `${gasto.mes}_${gasto.anio}` : "");
    const resumenRef = doc(db, "users", userId, "resumenesMensuales", clave);

    const [balSnap, resSnap] = await Promise.all([
      transaction.get(balancesRef),
      transaction.get(resumenRef)
    ]);
    const balData = balSnap.exists() ? balSnap.data() : {};
    const resData = resSnap.exists() ? resSnap.data() : {};
    const monto = roundCurrency(txData.monto);

    transaction.update(transaccionRef, {
      estadoPago: "pagado",
      fechaPago: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    transaction.set(balancesRef, {
      montoActual: roundCurrency((balData.montoActual || 0) - monto)
    }, { merge: true });
    transaction.set(resumenRef, {
      totalGastos: clampNonNegative((resData.totalGastos || 0) + monto)
    }, { merge: true });
  });
}

export function listenGastosPendientesUser(userId, callback) {
  if (!userId) return () => {};
  const transaccionesRef = collection(db, "users", userId, "transacciones");
  const q = query(
    transaccionesRef,
    where("estadoPago", "==", "pendiente")
  );

  return onSnapshot(q, (snap) => {
    const items = [];
    snap.forEach((d) => {
      const data = d.data();
      if (data.tipo === "gasto") {
        items.push({ id: d.id, ...data });
      }
    });
    callback(items);
  }, (err) => {
    console.error("Error al escuchar gastos pendientes:", err);
    callback([]);
  });
}

export async function getGastosUser(userId, mes, anio) {
  const clave = `${mes}_${anio}`;
  const transaccionesRef = collection(db, "users", userId, "transacciones");
  const q = query(
    transaccionesRef,
    where("tipo", "==", "gasto"),
    where("claveMesAnio", "==", clave)
  );

  const snap = await getDocs(q);
  const items = [];
  snap.forEach((d) => {
    items.push({ id: d.id, ...d.data() });
  });

  items.sort((a, b) => {
    const timeA = a.fecha ? new Date(a.fecha).getTime() : (a.createdAt?.toMillis ? a.createdAt.toMillis() : (a.createdAt ? new Date(a.createdAt).getTime() : 0));
    const timeB = b.fecha ? new Date(b.fecha).getTime() : (b.createdAt?.toMillis ? b.createdAt.toMillis() : (b.createdAt ? new Date(b.createdAt).getTime() : 0));
    return timeB - timeA;
  });

  return items;
}

export async function updateGastoUser(userId, id, { mes, anio, descripcion, monto, categoria, fechaVencimiento, estadoPago }) {
  const transaccionRef = doc(db, "users", userId, "transacciones", id);
  const balancesRef = doc(db, "users", userId, "config", "balances");

  await runTransaction(db, async (transaction) => {
    const txSnap = await transaction.get(transaccionRef);
    if (!txSnap.exists()) {
      throw new Error("El gasto no existe o fue eliminado.");
    }
    const txData = txSnap.data();
    const clave = txData.claveMesAnio || `${mes}_${anio}`;
    const resumenRef = doc(db, "users", userId, "resumenesMensuales", clave);

    const [balSnap, resSnap] = await Promise.all([
      transaction.get(balancesRef),
      transaction.get(resumenRef)
    ]);
    const balData = balSnap.exists() ? balSnap.data() : {};
    const resData = resSnap.exists() ? resSnap.data() : {};

    const oldMonto = roundCurrency(txData.monto);
    const newMonto = roundCurrency(monto);
    const prevPaid = (txData.estadoPago || "pagado") === "pagado";
    const nextPaid = (estadoPago || (prevPaid ? "pagado" : "pendiente")) === "pagado";

    const updatePayload = {
      descripcion: descripcion.trim(),
      monto: newMonto,
      updatedAt: serverTimestamp()
    };
    if (categoria) updatePayload.categoria = categoria;
    if (fechaVencimiento !== undefined) updatePayload.fechaVencimiento = fechaVencimiento;
    if (estadoPago) updatePayload.estadoPago = estadoPago;

    let saldoDelta = 0;
    let resumenDelta = 0;
    if (prevPaid && nextPaid) {
      const diferencia = roundCurrency(newMonto - oldMonto);
      saldoDelta = -diferencia;
      resumenDelta = diferencia;
    } else if (!prevPaid && nextPaid) {
      saldoDelta = -newMonto;
      resumenDelta = newMonto;
    } else if (prevPaid && !nextPaid) {
      saldoDelta = oldMonto;
      resumenDelta = -oldMonto;
    }

    transaction.update(transaccionRef, updatePayload);

    if (saldoDelta !== 0) {
      transaction.set(balancesRef, {
        montoActual: roundCurrency((balData.montoActual || 0) + saldoDelta)
      }, { merge: true });
    }
    if (resumenDelta !== 0) {
      transaction.set(resumenRef, {
        totalGastos: clampNonNegative((resData.totalGastos || 0) + resumenDelta)
      }, { merge: true });
    }
  });
}

export async function deleteGastoUser(userId, id, { mes, anio } = {}) {
  const transaccionRef = doc(db, "users", userId, "transacciones", id);
  const balancesRef = doc(db, "users", userId, "config", "balances");

  await runTransaction(db, async (transaction) => {
    const txSnap = await transaction.get(transaccionRef);
    if (!txSnap.exists()) return;

    const txData = txSnap.data();
    const isPaid = (txData.estadoPago || "pagado") === "pagado";
    const monto = roundCurrency(txData.monto);
    const clave = txData.claveMesAnio || (mes && anio ? `${mes}_${anio}` : `${txData.mes}_${txData.anio}`);
    const resumenRef = doc(db, "users", userId, "resumenesMensuales", clave);

    let balData = {};
    let resData = {};
    if (isPaid) {
      const [balSnap, resSnap] = await Promise.all([
        transaction.get(balancesRef),
        transaction.get(resumenRef)
      ]);
      balData = balSnap.exists() ? balSnap.data() : {};
      resData = resSnap.exists() ? resSnap.data() : {};
    }

    transaction.delete(transaccionRef);

    if (isPaid) {
      transaction.set(balancesRef, {
        montoActual: roundCurrency((balData.montoActual || 0) + monto)
      }, { merge: true });
      transaction.set(resumenRef, {
        totalGastos: clampNonNegative((resData.totalGastos || 0) - monto)
      }, { merge: true });
    }
  });
}

export async function addIngresoUser(userId, {
  mes,
  anio,
  descripcion,
  montoBruto,
  moneda = "ARS",
  montoOriginal = null,
  monedaBase = null,
  tipoCambio = 1,
  porcentajeAhorro = 0,
  montoAhorro = 0,
  categoria = "Sueldo"
}) {
  const clave = `${mes}_${anio}`;
  const bruto = roundCurrency(montoBruto);
  let ahorro = 0;
  let porcentajeFinal = 0;

  if (montoAhorro !== undefined && montoAhorro !== null && Number(montoAhorro) > 0) {
    ahorro = Math.min(bruto, roundCurrency(montoAhorro));
    porcentajeFinal = bruto > 0 ? (ahorro / bruto) * 100 : 0;
  } else {
    porcentajeFinal = Number(porcentajeAhorro || 0);
    ahorro = Math.min(bruto, roundCurrency((bruto * porcentajeFinal) / 100));
  }

  const ingresoNeto = roundCurrency(Math.max(0, bruto - ahorro));
  if (ingresoNeto <= 0) {
    throw new Error("El monto neto acreditado al saldo debe ser mayor a 0. Para destinar el 100% a ahorro, regístralo en el módulo de Ahorros.");
  }

  const transaccionesRef = collection(db, "users", userId, "transacciones");
  const newTxRef = doc(transaccionesRef);
  const balancesRef = doc(db, "users", userId, "config", "balances");
  const resumenRef = doc(db, "users", userId, "resumenesMensuales", clave);

  const payload = {
    tipo: "ingreso",
    descripcion: descripcion.trim(),
    categoria: categoria || "Sueldo",
    monto: ingresoNeto,
    montoBruto: bruto,
    ahorro,
    porcentajeAhorro: Number(porcentajeFinal.toFixed(1)),
    moneda: moneda || "ARS",
    mes,
    anio: Number(anio),
    claveMesAnio: clave,
    createdAt: serverTimestamp()
  };
  if (montoOriginal !== null && montoOriginal !== undefined) {
    payload.montoOriginal = roundCurrency(montoOriginal);
    payload.monedaBase = monedaBase || "ARS";
    payload.tipoCambio = Number(tipoCambio) || 1;
  }

  await runTransaction(db, async (transaction) => {
    const [balSnap, resSnap] = await Promise.all([
      transaction.get(balancesRef),
      transaction.get(resumenRef)
    ]);
    const balData = balSnap.exists() ? balSnap.data() : {};
    const resData = resSnap.exists() ? resSnap.data() : {};

    transaction.set(newTxRef, payload);
    transaction.set(balancesRef, {
      montoActual: roundCurrency((balData.montoActual || 0) + ingresoNeto),
      totalAhorros: clampNonNegative((balData.totalAhorros || 0) + ahorro)
    }, { merge: true });
    transaction.set(resumenRef, {
      totalIngresos: clampNonNegative((resData.totalIngresos || 0) + ingresoNeto),
      totalAhorros: clampNonNegative((resData.totalAhorros || 0) + ahorro)
    }, { merge: true });
  });

  return newTxRef.id;
}

export async function getIngresosUser(userId, mes, anio) {
  const clave = `${mes}_${anio}`;
  const transaccionesRef = collection(db, "users", userId, "transacciones");
  const q = query(
    transaccionesRef,
    where("tipo", "==", "ingreso"),
    where("claveMesAnio", "==", clave)
  );

  const snap = await getDocs(q);
  const items = [];
  snap.forEach((d) => {
    items.push({ id: d.id, ...d.data() });
  });

  items.sort((a, b) => {
    const timeA = a.fecha ? new Date(a.fecha).getTime() : (a.createdAt?.toMillis ? a.createdAt.toMillis() : (a.createdAt ? new Date(a.createdAt).getTime() : 0));
    const timeB = b.fecha ? new Date(b.fecha).getTime() : (b.createdAt?.toMillis ? b.createdAt.toMillis() : (b.createdAt ? new Date(b.createdAt).getTime() : 0));
    return timeB - timeA;
  });

  return items;
}

export async function updateIngresoUser(userId, id, { mes, anio, descripcion, monto, categoria, ahorro: newAhorroInput }) {
  const transaccionRef = doc(db, "users", userId, "transacciones", id);
  const balancesRef = doc(db, "users", userId, "config", "balances");

  await runTransaction(db, async (transaction) => {
    const txSnap = await transaction.get(transaccionRef);
    if (!txSnap.exists()) {
      throw new Error("El ingreso no existe o fue eliminado.");
    }
    const txData = txSnap.data();
    const clave = txData.claveMesAnio || `${mes}_${anio}`;
    const resumenRef = doc(db, "users", userId, "resumenesMensuales", clave);

    const [balSnap, resSnap] = await Promise.all([
      transaction.get(balancesRef),
      transaction.get(resumenRef)
    ]);
    const balData = balSnap.exists() ? balSnap.data() : {};
    const resData = resSnap.exists() ? resSnap.data() : {};

    const oldNeto = roundCurrency(txData.monto);
    const oldAhorro = roundCurrency(txData.ahorro || 0);
    const newNeto = roundCurrency(monto);
    const newAhorro = newAhorroInput !== undefined ? clampNonNegative(newAhorroInput) : oldAhorro;
    const newBruto = roundCurrency(newNeto + newAhorro);
    const newPorcentaje = newBruto > 0 ? Number(((newAhorro / newBruto) * 100).toFixed(1)) : 0;

    const diffNeto = roundCurrency(newNeto - oldNeto);
    const diffAhorro = roundCurrency(newAhorro - oldAhorro);

    const updatePayload = {
      descripcion: descripcion.trim(),
      monto: newNeto,
      montoBruto: newBruto,
      ahorro: newAhorro,
      porcentajeAhorro: newPorcentaje,
      updatedAt: serverTimestamp()
    };
    if (categoria) updatePayload.categoria = categoria;

    transaction.update(transaccionRef, updatePayload);

    if (diffNeto !== 0 || diffAhorro !== 0) {
      const balUpdate = {};
      const resUpdate = {};
      if (diffNeto !== 0) {
        balUpdate.montoActual = roundCurrency((balData.montoActual || 0) + diffNeto);
        resUpdate.totalIngresos = clampNonNegative((resData.totalIngresos || 0) + diffNeto);
      }
      if (diffAhorro !== 0) {
        balUpdate.totalAhorros = clampNonNegative((balData.totalAhorros || 0) + diffAhorro);
        resUpdate.totalAhorros = clampNonNegative((resData.totalAhorros || 0) + diffAhorro);
      }
      transaction.set(balancesRef, balUpdate, { merge: true });
      transaction.set(resumenRef, resUpdate, { merge: true });
    }
  });
}

export async function deleteIngresoUser(userId, id, { mes, anio } = {}) {
  const transaccionRef = doc(db, "users", userId, "transacciones", id);
  const balancesRef = doc(db, "users", userId, "config", "balances");

  await runTransaction(db, async (transaction) => {
    const txSnap = await transaction.get(transaccionRef);
    if (!txSnap.exists()) return;

    const txData = txSnap.data();
    const neto = roundCurrency(txData.monto);
    const ahorro = roundCurrency(txData.ahorro || 0);
    const clave = txData.claveMesAnio || (mes && anio ? `${mes}_${anio}` : `${txData.mes}_${txData.anio}`);
    const resumenRef = doc(db, "users", userId, "resumenesMensuales", clave);

    const [balSnap, resSnap] = await Promise.all([
      transaction.get(balancesRef),
      transaction.get(resumenRef)
    ]);
    const balData = balSnap.exists() ? balSnap.data() : {};
    const resData = resSnap.exists() ? resSnap.data() : {};

    transaction.delete(transaccionRef);

    const balUpdate = {
      montoActual: roundCurrency((balData.montoActual || 0) - neto)
    };
    const resUpdate = {
      totalIngresos: clampNonNegative((resData.totalIngresos || 0) - neto)
    };

    if (ahorro > 0) {
      balUpdate.totalAhorros = clampNonNegative((balData.totalAhorros || 0) - ahorro);
      resUpdate.totalAhorros = clampNonNegative((resData.totalAhorros || 0) - ahorro);
    }

    transaction.set(balancesRef, balUpdate, { merge: true });
    transaction.set(resumenRef, resUpdate, { merge: true });
  });
}

export async function addAhorroDirectoUser(userId, { mes, anio, monto, moneda = "ARS", categoria = "Emergencia", descripcion = "", afectaSaldo = false, montoSaldoImpacto = null }) {
  const clave = `${mes}_${anio}`;
  const transaccionesRef = collection(db, "users", userId, "transacciones");
  const newTxRef = doc(transaccionesRef);
  const balancesRef = doc(db, "users", userId, "config", "balances");
  const resumenRef = doc(db, "users", userId, "resumenesMensuales", clave);

  const montoNum = roundCurrency(monto);
  const impactoSaldo = afectaSaldo ? roundCurrency(montoSaldoImpacto !== null && montoSaldoImpacto !== undefined ? montoSaldoImpacto : montoNum) : 0;

  await runTransaction(db, async (transaction) => {
    const [balSnap, resSnap] = await Promise.all([
      transaction.get(balancesRef),
      (moneda === "ARS" || afectaSaldo) ? transaction.get(resumenRef) : Promise.resolve(null)
    ]);
    const balData = balSnap.exists() ? balSnap.data() : {};
    const resData = resSnap && resSnap.exists() ? resSnap.data() : {};

    transaction.set(newTxRef, {
      tipo: "ahorro",
      monto: montoNum,
      moneda,
      categoria,
      descripcion: descripcion.trim() || `Ahorro en ${categoria}`,
      afectaSaldo: Boolean(afectaSaldo),
      montoSaldoImpacto: impactoSaldo,
      mes,
      anio: Number(anio),
      claveMesAnio: clave,
      createdAt: serverTimestamp()
    });

    const balanceUpdate = {};
    if (moneda === "USD") {
      balanceUpdate.totalAhorrosUSD = clampNonNegative((balData.totalAhorrosUSD || 0) + montoNum);
    } else if (moneda === "EUR") {
      balanceUpdate.totalAhorrosEUR = clampNonNegative((balData.totalAhorrosEUR || 0) + montoNum);
    } else {
      balanceUpdate.totalAhorros = clampNonNegative((balData.totalAhorros || 0) + montoNum);
    }

    if (afectaSaldo && impactoSaldo > 0) {
      balanceUpdate.montoActual = roundCurrency((balData.montoActual || 0) - impactoSaldo);
    }

    transaction.set(balancesRef, balanceUpdate, { merge: true });

    const resUpdate = {};
    if (moneda === "ARS") {
      resUpdate.totalAhorros = clampNonNegative((resData.totalAhorros || 0) + montoNum);
    }
    if (afectaSaldo && impactoSaldo > 0) {
      resUpdate.totalAhorrosDesdeSaldo = clampNonNegative((resData.totalAhorrosDesdeSaldo || 0) + impactoSaldo);
    }
    if (Object.keys(resUpdate).length > 0) {
      transaction.set(resumenRef, resUpdate, { merge: true });
    }
  });
}

export async function addExtraccionUser(userId, { mes, anio, monto, moneda = "ARS", categoria = "Emergencia", descripcion = "", afectaSaldo = false, montoSaldoImpacto = null }) {
  const clave = `${mes}_${anio}`;
  const transaccionesRef = collection(db, "users", userId, "transacciones");
  const newTxRef = doc(transaccionesRef);
  const balancesRef = doc(db, "users", userId, "config", "balances");
  const resumenRef = doc(db, "users", userId, "resumenesMensuales", clave);

  const montoNum = roundCurrency(monto);
  const impactoSaldo = afectaSaldo ? roundCurrency(montoSaldoImpacto !== null && montoSaldoImpacto !== undefined ? montoSaldoImpacto : montoNum) : 0;

  await runTransaction(db, async (transaction) => {
    const [balSnap, resSnap] = await Promise.all([
      transaction.get(balancesRef),
      (moneda === "ARS" || afectaSaldo) ? transaction.get(resumenRef) : Promise.resolve(null)
    ]);
    const balData = balSnap.exists() ? balSnap.data() : {};
    const resData = resSnap && resSnap.exists() ? resSnap.data() : {};

    transaction.set(newTxRef, {
      tipo: "extraccion",
      monto: montoNum,
      moneda,
      categoria,
      descripcion: descripcion.trim() || `Extracción de ${categoria}`,
      afectaSaldo: Boolean(afectaSaldo),
      montoSaldoImpacto: impactoSaldo,
      mes,
      anio: Number(anio),
      claveMesAnio: clave,
      createdAt: serverTimestamp()
    });

    const balanceUpdate = {};
    if (moneda === "USD") {
      balanceUpdate.totalAhorrosUSD = clampNonNegative((balData.totalAhorrosUSD || 0) - montoNum);
    } else if (moneda === "EUR") {
      balanceUpdate.totalAhorrosEUR = clampNonNegative((balData.totalAhorrosEUR || 0) - montoNum);
    } else {
      balanceUpdate.totalAhorros = clampNonNegative((balData.totalAhorros || 0) - montoNum);
    }

    if (afectaSaldo && impactoSaldo > 0) {
      balanceUpdate.montoActual = roundCurrency((balData.montoActual || 0) + impactoSaldo);
    }

    transaction.set(balancesRef, balanceUpdate, { merge: true });

    const resUpdate = {};
    if (moneda === "ARS") {
      resUpdate.totalExtracciones = clampNonNegative((resData.totalExtracciones || 0) + montoNum);
    }
    if (afectaSaldo && impactoSaldo > 0) {
      resUpdate.totalExtraccionesHaciaSaldo = clampNonNegative((resData.totalExtraccionesHaciaSaldo || 0) + impactoSaldo);
    }
    if (Object.keys(resUpdate).length > 0) {
      transaction.set(resumenRef, resUpdate, { merge: true });
    }
  });
}

export async function getDetalleAhorrosUser(userId) {
  if (!userId) return [];
  try {
    const transaccionesRef = collection(db, "users", userId, "transacciones");
    const q = query(transaccionesRef, where("tipo", "in", ["ahorro", "extraccion"]));
    const snap = await getDocs(q);
    const ahorros = [];
    snap.forEach((d) => {
      ahorros.push({ id: d.id, ...d.data() });
    });

    ahorros.sort((a, b) => {
      const timeA = a.fecha ? new Date(a.fecha).getTime() : (a.createdAt?.toMillis ? a.createdAt.toMillis() : (a.createdAt ? new Date(a.createdAt).getTime() : 0));
      const timeB = b.fecha ? new Date(b.fecha).getTime() : (b.createdAt?.toMillis ? b.createdAt.toMillis() : (b.createdAt ? new Date(b.createdAt).getTime() : 0));
      return timeB - timeA;
    });

    return ahorros;
  } catch (error) {
    console.error("Error al obtener detalle de ahorros:", error);
    return [];
  }
}

export async function updateAhorroUser(userId, id, oldItem, { descripcion, monto, moneda = "ARS", categoria }) {
  const transaccionRef = doc(db, "users", userId, "transacciones", id);
  const balancesRef = doc(db, "users", userId, "config", "balances");

  await runTransaction(db, async (transaction) => {
    const txSnap = await transaction.get(transaccionRef);
    if (!txSnap.exists()) {
      throw new Error("El registro de ahorro no existe.");
    }
    const stored = txSnap.data();
    const clave = stored.claveMesAnio || `${oldItem.mes}_${oldItem.anio}`;
    const resumenRef = doc(db, "users", userId, "resumenesMensuales", clave);

    const oldMonto = roundCurrency(stored.monto);
    const newMonto = roundCurrency(monto);
    const oldMoneda = stored.moneda || "ARS";
    const newMoneda = moneda || "ARS";
    const esExtraccion = stored.tipo === "extraccion";
    const afectaSaldo = Boolean(stored.afectaSaldo);
    const oldImpacto = afectaSaldo ? roundCurrency(stored.montoSaldoImpacto !== undefined ? stored.montoSaldoImpacto : oldMonto) : 0;
    let newImpacto = oldImpacto;

    if (afectaSaldo) {
      if (oldMoneda === newMoneda && oldMonto > 0 && Math.abs(oldImpacto - oldMonto) > 0.001) {
        newImpacto = roundCurrency((oldImpacto / oldMonto) * newMonto);
      } else {
        newImpacto = newMonto;
      }
    }

    const [balSnap, resSnap] = await Promise.all([
      transaction.get(balancesRef),
      (oldMoneda === "ARS" || newMoneda === "ARS" || afectaSaldo) ? transaction.get(resumenRef) : Promise.resolve(null)
    ]);
    const balData = balSnap.exists() ? balSnap.data() : {};
    const resData = resSnap && resSnap.exists() ? resSnap.data() : {};

    const updateFields = {
      descripcion: descripcion.trim(),
      monto: newMonto,
      moneda: newMoneda,
      categoria,
      updatedAt: serverTimestamp()
    };
    if (afectaSaldo) {
      updateFields.montoSaldoImpacto = newImpacto;
    }

    transaction.update(transaccionRef, updateFields);

    const getBalField = (m) => m === "USD" ? "totalAhorrosUSD" : m === "EUR" ? "totalAhorrosEUR" : "totalAhorros";
    const balanceUpdate = {};

    if (oldMoneda === newMoneda) {
      const diff = esExtraccion ? -(newMonto - oldMonto) : (newMonto - oldMonto);
      if (diff !== 0) {
        const field = getBalField(newMoneda);
        balanceUpdate[field] = clampNonNegative((balData[field] || 0) + diff);
      }
    } else {
      const oldField = getBalField(oldMoneda);
      const newField = getBalField(newMoneda);
      const oldDiff = esExtraccion ? oldMonto : -oldMonto;
      const newDiff = esExtraccion ? -newMonto : newMonto;
      balanceUpdate[oldField] = clampNonNegative((balData[oldField] || 0) + oldDiff);
      balanceUpdate[newField] = clampNonNegative((balData[newField] || 0) + newDiff);
    }

    if (afectaSaldo) {
      const impactoDiff = roundCurrency(newImpacto - oldImpacto);
      if (impactoDiff !== 0) {
        const saldoDelta = esExtraccion ? impactoDiff : -impactoDiff;
        balanceUpdate.montoActual = roundCurrency((balData.montoActual || 0) + saldoDelta);
      }
    }

    if (Object.keys(balanceUpdate).length > 0) {
      transaction.set(balancesRef, balanceUpdate, { merge: true });
    }

    if (oldMoneda === "ARS" || newMoneda === "ARS" || afectaSaldo) {
      const resumenUpdate = {};
      if (oldMoneda === "ARS" && newMoneda === "ARS") {
        const diff = roundCurrency(newMonto - oldMonto);
        if (esExtraccion) {
          resumenUpdate.totalExtracciones = clampNonNegative((resData.totalExtracciones || 0) + diff);
        } else {
          resumenUpdate.totalAhorros = clampNonNegative((resData.totalAhorros || 0) + diff);
        }
      } else if (oldMoneda === "ARS") {
        if (esExtraccion) {
          resumenUpdate.totalExtracciones = clampNonNegative((resData.totalExtracciones || 0) - oldMonto);
        } else {
          resumenUpdate.totalAhorros = clampNonNegative((resData.totalAhorros || 0) - oldMonto);
        }
      } else if (newMoneda === "ARS") {
        if (esExtraccion) {
          resumenUpdate.totalExtracciones = clampNonNegative((resData.totalExtracciones || 0) + newMonto);
        } else {
          resumenUpdate.totalAhorros = clampNonNegative((resData.totalAhorros || 0) + newMonto);
        }
      }
      if (afectaSaldo) {
        const impactoDiff = roundCurrency(newImpacto - oldImpacto);
        if (impactoDiff !== 0) {
          const saldoField = esExtraccion ? "totalExtraccionesHaciaSaldo" : "totalAhorrosDesdeSaldo";
          resumenUpdate[saldoField] = clampNonNegative((resData[saldoField] || 0) + impactoDiff);
        }
      }
      if (Object.keys(resumenUpdate).length > 0) {
        transaction.set(resumenRef, resumenUpdate, { merge: true });
      }
    }
  });
}

export async function deleteAhorroUser(userId, id, item = {}) {
  const transaccionRef = doc(db, "users", userId, "transacciones", id);
  const balancesRef = doc(db, "users", userId, "config", "balances");

  await runTransaction(db, async (transaction) => {
    const txSnap = await transaction.get(transaccionRef);
    if (!txSnap.exists()) return;

    const stored = txSnap.data();
    const monto = roundCurrency(stored.monto);
    const moneda = stored.moneda || "ARS";
    const esExtraccion = stored.tipo === "extraccion";
    const clave = stored.claveMesAnio || `${stored.mes || item.mes}_${stored.anio || item.anio}`;
    const resumenRef = doc(db, "users", userId, "resumenesMensuales", clave);

    const [balSnap, resSnap] = await Promise.all([
      transaction.get(balancesRef),
      (moneda === "ARS" || stored.afectaSaldo) ? transaction.get(resumenRef) : Promise.resolve(null)
    ]);
    const balData = balSnap.exists() ? balSnap.data() : {};
    const resData = resSnap && resSnap.exists() ? resSnap.data() : {};

    transaction.delete(transaccionRef);

    const getBalField = (m) => m === "USD" ? "totalAhorrosUSD" : m === "EUR" ? "totalAhorrosEUR" : "totalAhorros";
    const field = getBalField(moneda);
    const diff = esExtraccion ? monto : -monto;
    const balanceUpdate = {
      [field]: clampNonNegative((balData[field] || 0) + diff)
    };

    if (stored.afectaSaldo) {
      const impacto = roundCurrency(stored.montoSaldoImpacto !== undefined ? stored.montoSaldoImpacto : monto);
      if (impacto > 0) {
        const saldoDelta = esExtraccion ? -impacto : impacto;
        balanceUpdate.montoActual = roundCurrency((balData.montoActual || 0) + saldoDelta);
      }
    }

    transaction.set(balancesRef, balanceUpdate, { merge: true });

    const delResUpdate = {};
    if (moneda === "ARS") {
      const resField = esExtraccion ? "totalExtracciones" : "totalAhorros";
      delResUpdate[resField] = clampNonNegative((resData[resField] || 0) - monto);
    }
    if (stored.afectaSaldo) {
      const impacto = roundCurrency(stored.montoSaldoImpacto !== undefined ? stored.montoSaldoImpacto : monto);
      if (impacto > 0) {
        const saldoField = esExtraccion ? "totalExtraccionesHaciaSaldo" : "totalAhorrosDesdeSaldo";
        delResUpdate[saldoField] = clampNonNegative((resData[saldoField] || 0) - impacto);
      }
    }
    if (Object.keys(delResUpdate).length > 0) {
      transaction.set(resumenRef, delResUpdate, { merge: true });
    }
  });
}

export async function getAhorrosYearUser(userId, anio) {
  const snaps = await Promise.all(
    MESES.map((mes) => getDoc(doc(db, "users", userId, "resumenesMensuales", `${mes}_${anio}`)))
  );

  return MESES.map((mes, idx) => {
    const snap = snaps[idx];
    let ahorros = 0;
    let extracciones = 0;
    if (snap.exists()) {
      const data = snap.data();
      ahorros = Number(data.totalAhorros || 0);
      extracciones = Number(data.totalExtracciones || 0);
    }
    return {
      mes,
      monto: roundCurrency(ahorros - extracciones)
    };
  });
}

export async function getResumenAnualUser(userId, anio) {
  const targetAnio = Number(anio);
  const ahorrosQuery = query(
    collection(db, "users", userId, "transacciones"),
    where("tipo", "in", ["ahorro", "extraccion"])
  );

  const [snaps, ahorrosSnap] = await Promise.all([
    Promise.all(
      MESES.map((mes) => getDoc(doc(db, "users", userId, "resumenesMensuales", `${mes}_${anio}`)))
    ),
    getDocs(ahorrosQuery).catch(() => null)
  ]);

  const ahorrosDesdeSaldoPorMes = new Array(MESES.length).fill(0);
  const extraccionesHaciaSaldoPorMes = new Array(MESES.length).fill(0);

  if (ahorrosSnap) {
    ahorrosSnap.forEach((d) => {
      const tx = d.data();
      if (!tx?.afectaSaldo) return;
      const txAnio = tx.anio !== undefined ? Number(tx.anio) : Number(String(tx.claveMesAnio || "").split("_")[1]);
      if (txAnio !== targetAnio) return;
      const txMes = tx.mes || String(tx.claveMesAnio || "").split("_")[0];
      const mesIdx = MESES.indexOf(txMes);
      if (mesIdx === -1) return;
      const impacto = roundCurrency(
        tx.montoSaldoImpacto !== undefined && tx.montoSaldoImpacto !== null ? tx.montoSaldoImpacto : (tx.monto || 0)
      );
      if (impacto <= 0) return;
      if (tx.tipo === "extraccion") {
        extraccionesHaciaSaldoPorMes[mesIdx] = roundCurrency(extraccionesHaciaSaldoPorMes[mesIdx] + impacto);
      } else {
        ahorrosDesdeSaldoPorMes[mesIdx] = roundCurrency(ahorrosDesdeSaldoPorMes[mesIdx] + impacto);
      }
    });
  }

  const ingresosMensuales = [];
  const gastosMensuales = [];
  const ahorrosMensuales = [];
  const extraccionesMensuales = [];
  const restosMesAnterior = [];
  const restosTotales = [];

  let totalAnualIngresos = 0;
  let totalAnualGastos = 0;
  let totalAnualAhorros = 0;
  let totalAnualExtracciones = 0;

  for (let i = 0; i < MESES.length; i++) {
    const snap = snaps[i];
    let ing = 0;
    let gas = 0;
    let aho = 0;
    let ext = 0;
    let ahoDesdeSaldo = ahorrosDesdeSaldoPorMes[i];
    let extHaciaSaldo = extraccionesHaciaSaldoPorMes[i];

    if (snap.exists()) {
      const data = snap.data();
      ing = roundCurrency(data.totalIngresos || 0);
      gas = roundCurrency(data.totalGastos || 0);
      aho = roundCurrency(data.totalAhorros || 0);
      ext = roundCurrency(data.totalExtracciones || 0);
      if (!ahorrosSnap) {
        ahoDesdeSaldo = roundCurrency(data.totalAhorrosDesdeSaldo || 0);
        extHaciaSaldo = roundCurrency(data.totalExtraccionesHaciaSaldo || 0);
      }
    }

    ingresosMensuales.push(ing);
    gastosMensuales.push(gas);
    ahorrosMensuales.push(aho);
    extraccionesMensuales.push(ext);

    totalAnualIngresos = roundCurrency(totalAnualIngresos + ing);
    totalAnualGastos = roundCurrency(totalAnualGastos + gas);
    totalAnualAhorros = roundCurrency(totalAnualAhorros + aho);
    totalAnualExtracciones = roundCurrency(totalAnualExtracciones + ext);

    const prevAhoDesdeSaldo = i === 0 ? 0 : (ahorrosSnap ? ahorrosDesdeSaldoPorMes[i - 1] : roundCurrency(snaps[i - 1]?.data()?.totalAhorrosDesdeSaldo || 0));
    const prevExtHaciaSaldo = i === 0 ? 0 : (ahorrosSnap ? extraccionesHaciaSaldoPorMes[i - 1] : roundCurrency(snaps[i - 1]?.data()?.totalExtraccionesHaciaSaldo || 0));

    const restoAnt = i === 0
      ? 0
      : roundCurrency(
          ingresosMensuales[i - 1]
          - gastosMensuales[i - 1]
          - prevAhoDesdeSaldo
          + prevExtHaciaSaldo
          + restosMesAnterior[i - 1]
        );
    restosMesAnterior.push(restoAnt);

    const restoTot = roundCurrency(ing - gas - ahoDesdeSaldo + extHaciaSaldo + restoAnt);
    restosTotales.push(restoTot);
  }

  return {
    ingresosMensuales,
    gastosMensuales,
    ahorrosMensuales,
    extraccionesMensuales,
    restosMesAnterior,
    restosTotales,
    totalAnualIngresos,
    totalAnualGastos,
    totalAnualAhorros,
    totalAnualExtracciones,
    ahorroNetoAnual: roundCurrency(totalAnualAhorros - totalAnualExtracciones)
  };
}

export async function reconcileUserLedger(userId) {
  if (!userId) throw new Error("Se requiere usuario autenticado.");

  const transRef = collection(db, "users", userId, "transacciones");
  const balancesRef = doc(db, "users", userId, "config", "balances");
  const resumenesColRef = collection(db, "users", userId, "resumenesMensuales");

  const [transSnap, balSnap, resSnap] = await Promise.all([
    getDocs(transRef),
    getDoc(balancesRef),
    getDocs(resumenesColRef)
  ]);

  const transactions = [];
  transSnap.forEach((d) => transactions.push({ id: d.id, ...d.data() }));

  const currentBal = balSnap.exists() ? balSnap.data() : {};
  const previousBalances = {
    montoActual: roundCurrency(currentBal.montoActual || 0),
    totalAhorros: roundCurrency(currentBal.totalAhorros || currentBal.totalAhorrosARS || 0),
    totalAhorrosUSD: roundCurrency(currentBal.totalAhorrosUSD || 0),
    totalAhorrosEUR: roundCurrency(currentBal.totalAhorrosEUR || 0)
  };

  const { balances: reconciledBalances, resumenesPorMes } = computeLedgerFromTransactions(transactions);

  const hadBalanceDiscrepancy =
    Math.abs(previousBalances.montoActual - reconciledBalances.montoActual) > 0.009 ||
    Math.abs(previousBalances.totalAhorros - reconciledBalances.totalAhorros) > 0.009 ||
    Math.abs(previousBalances.totalAhorrosUSD - reconciledBalances.totalAhorrosUSD) > 0.009 ||
    Math.abs(previousBalances.totalAhorrosEUR - reconciledBalances.totalAhorrosEUR) > 0.009;

  await setDoc(balancesRef, {
    ...reconciledBalances,
    reconciledAt: serverTimestamp()
  }, { merge: true });

  const existingResumenMap = {};
  resSnap.forEach((d) => {
    existingResumenMap[d.id] = d.data();
  });

  const allKeys = new Set([...Object.keys(existingResumenMap), ...Object.keys(resumenesPorMes)]);
  const entriesToWrite = [];
  let hadSummaryDiscrepancy = false;

  allKeys.forEach((clave) => {
    const target = resumenesPorMes[clave] || {
      totalIngresos: 0,
      totalGastos: 0,
      totalAhorros: 0,
      totalExtracciones: 0,
      totalAhorrosDesdeSaldo: 0,
      totalExtraccionesHaciaSaldo: 0
    };
    const curr = existingResumenMap[clave] || {};
    if (
      Math.abs(roundCurrency(curr.totalIngresos || 0) - target.totalIngresos) > 0.009 ||
      Math.abs(roundCurrency(curr.totalGastos || 0) - target.totalGastos) > 0.009 ||
      Math.abs(roundCurrency(curr.totalAhorros || 0) - target.totalAhorros) > 0.009 ||
      Math.abs(roundCurrency(curr.totalExtracciones || 0) - target.totalExtracciones) > 0.009 ||
      Math.abs(roundCurrency(curr.totalAhorrosDesdeSaldo || 0) - target.totalAhorrosDesdeSaldo) > 0.009 ||
      Math.abs(roundCurrency(curr.totalExtraccionesHaciaSaldo || 0) - target.totalExtraccionesHaciaSaldo) > 0.009
    ) {
      hadSummaryDiscrepancy = true;
    }
    entriesToWrite.push([clave, target]);
  });

  const chunkSize = 400;
  for (let i = 0; i < entriesToWrite.length; i += chunkSize) {
    const batch = writeBatch(db);
    entriesToWrite.slice(i, i + chunkSize).forEach(([clave, target]) => {
      batch.set(doc(db, "users", userId, "resumenesMensuales", clave), target, { merge: true });
    });
    await batch.commit();
  }

  return {
    transactionsProcessed: transactions.length,
    monthsUpdated: entriesToWrite.length,
    previousBalances,
    reconciledBalances,
    hadDiscrepancy: hadBalanceDiscrepancy || hadSummaryDiscrepancy
  };
}

export async function getUltimasTransaccionesUser(userId, limitCount = 5) {
  if (!userId) return [];
  try {
    const transaccionesRef = collection(db, "users", userId, "transacciones");
    const q = query(transaccionesRef, orderBy("createdAt", "desc"), limit(limitCount));
    const snap = await getDocs(q);
    const items = [];
    snap.forEach((d) => {
      items.push({ id: d.id, ...d.data() });
    });

    if (items.length > 0) {
      return items;
    }

    // Fallback acotado para registros antiguos sin campo createdAt
    const fallbackSnap = await getDocs(query(transaccionesRef, limit(50)));
    const fallbackItems = [];
    fallbackSnap.forEach((d) => {
      fallbackItems.push({ id: d.id, ...d.data() });
    });

    fallbackItems.sort((a, b) => {
      const timeA = a.fecha ? new Date(a.fecha).getTime() : (a.createdAt?.toMillis ? a.createdAt.toMillis() : (a.createdAt ? new Date(a.createdAt).getTime() : 0));
      const timeB = b.fecha ? new Date(b.fecha).getTime() : (b.createdAt?.toMillis ? b.createdAt.toMillis() : (b.createdAt ? new Date(b.createdAt).getTime() : 0));
      return timeB - timeA;
    });

    return fallbackItems.slice(0, limitCount);
  } catch (error) {
    console.error("Error al obtener últimas transacciones:", error);
    return [];
  }
}

export async function getAllUserTransacciones(userId) {
  if (!userId) return [];
  try {
    const transaccionesRef = collection(db, "users", userId, "transacciones");
    const snap = await getDocs(transaccionesRef);
    const items = [];
    snap.forEach((d) => {
      items.push({ id: d.id, ...d.data() });
    });
    return items;
  } catch (error) {
    console.error("Error al obtener todas las transacciones:", error);
    return [];
  }
}

const ADMIN_EMAILS = [
  "daniela.cabrera5071@gmail.com"
];

const ADMIN_UIDS = [
  "ONUJ8S3ouofXHd0dhSOjqEsjuSu2",
  "2iGgKLkQYsUuIncCv7ZxXFnax1E2"
];

export function getUserEmail(user = null, fallbackEmail = null) {
  if (fallbackEmail && typeof fallbackEmail === "string" && fallbackEmail.trim()) {
    return fallbackEmail.trim();
  }
  if (user?.email && typeof user.email === "string" && user.email.trim()) {
    return user.email.trim();
  }
  if (Array.isArray(user?.providerData)) {
    const providerMatch = user.providerData.find(
      (provider) => provider?.email && typeof provider.email === "string" && provider.email.trim()
    );
    if (providerMatch) {
      return providerMatch.email.trim();
    }
  }
  return null;
}

export function isUserAdmin(email, user = null) {
  if (user?.uid && ADMIN_UIDS.includes(user.uid)) {
    return true;
  }
  const candidateEmail = (getUserEmail(user, email) || "").toLowerCase().trim();
  if (candidateEmail && ADMIN_EMAILS.includes(candidateEmail)) {
    return true;
  }
  return false;
}

export function calculateSubscription(data = {}, userCreationTime = null, userEmail = null, userObj = null) {
  const TOTAL_TRIAL_DAYS = 60;
  const TOTAL_TRIAL_MS = TOTAL_TRIAL_DAYS * 24 * 60 * 60 * 1000;

  const isAdmin = isUserAdmin(userEmail, userObj);

  if (isAdmin) {
    return {
      status: "active",
      plan: "admin_unlimited",
      isPro: true,
      isTrialActive: false,
      isExpired: false,
      isTrialExpired: false,
      canWrite: true,
      hasAds: false,
      daysLeft: null,
      percentUsed: 100,
      trialStartDate: data?.trialStartDate || null,
      trialEndDate: null,
      label: "Cuenta Administrador",
      badgeText: "Admin Pro",
      badgeVariant: "success",
      isAdmin: true
    };
  }

  if (data?.status === "active") {
    const nextBillingMs = data.nextBillingDate ? new Date(data.nextBillingDate).getTime() : null;
    const isProStillValid = !nextBillingMs || isNaN(nextBillingMs) || nextBillingMs > Date.now();

    if (isProStillValid) {
      return {
        status: "active",
        plan: data.plan || "pro_monthly",
        isPro: true,
        isTrialActive: false,
        isExpired: false,
        isTrialExpired: false,
        canWrite: true,
        hasAds: false,
        daysLeft: null,
        percentUsed: 100,
        trialStartDate: data.trialStartDate || null,
        trialEndDate: data.trialEndDate || null,
        nextBillingDate: data.nextBillingDate || null,
        label: "Plan Pro Activo",
        badgeText: "Pro Activo",
        badgeVariant: "success",
        isAdmin: false
      };
    }

    return {
      status: "free_ads",
      plan: "free_with_ads",
      isPro: false,
      isTrialActive: false,
      isExpired: false,
      isTrialExpired: true,
      canWrite: true,
      hasAds: true,
      daysLeft: 0,
      percentUsed: 100,
      trialStartDate: data.trialStartDate || null,
      trialEndDate: data.trialEndDate || null,
      nextBillingDate: data.nextBillingDate || null,
      label: "Suscripción vencida (Plan Gratuito)",
      badgeText: "Plan Gratuito",
      badgeVariant: "secondary",
      isAdmin: false
    };
  }

  const now = new Date();
  const trialStart = data?.trialStartDate 
    ? new Date(data.trialStartDate) 
    : (userCreationTime ? new Date(userCreationTime) : now);
    
  const trialEnd = data?.trialEndDate 
    ? new Date(data.trialEndDate) 
    : new Date(trialStart.getTime() + TOTAL_TRIAL_MS);

  const diffMs = trialEnd.getTime() - now.getTime();
  const daysLeft = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  const elapsedMs = Math.max(0, TOTAL_TRIAL_MS - diffMs);
  const percentUsed = Math.min(100, Math.max(0, Math.round((elapsedMs / TOTAL_TRIAL_MS) * 100)));

  const isExpired = diffMs <= 0 || data?.status === "expired" || data?.status === "free_ads";
  const isTrialActive = !isExpired;
  const isPro = isTrialActive;

  let badgeText = `${daysLeft} días de prueba`;
  let badgeVariant = "primary";

  if (isExpired) {
    badgeText = "Plan Gratuito";
    badgeVariant = "secondary";
  } else if (daysLeft === 1) {
    badgeText = "1 día de prueba";
    badgeVariant = "warning";
  } else if (daysLeft <= 7) {
    badgeText = `${daysLeft} días de prueba`;
    badgeVariant = "warning";
  }

  return {
    status: isExpired ? "free_ads" : "trial",
    plan: isExpired ? "free_with_ads" : (data?.plan || "free_trial"),
    isPro,
    isTrialActive,
    isExpired: false,
    isTrialExpired: isExpired,
    canWrite: true,
    hasAds: isExpired,
    daysLeft: isExpired ? 0 : daysLeft,
    percentUsed,
    trialStartDate: trialStart.toISOString(),
    trialEndDate: trialEnd.toISOString(),
    label: isExpired 
      ? "Plan Gratuito (Con Anuncios)" 
      : (daysLeft === 1 ? "Último día de prueba" : `Prueba Pro (${daysLeft} días restantes)`),
    badgeText,
    badgeVariant,
    isAdmin: false
  };
}

export function listenSubscriptionStatusUser(userId, userCreationTime, callback, userEmail = null, userObj = null) {
  if (!userId) return () => {};
  
  if (isUserAdmin(userEmail, userObj)) {
    const adminSub = calculateSubscription({ status: "active", plan: "admin_unlimited", isAdmin: true }, userCreationTime, userEmail, userObj);
    const subDocRef = doc(db, "users", userId, "config", "subscription");
    setDoc(subDocRef, {
      status: "active",
      plan: "admin_unlimited",
      isAdmin: true,
      updatedAt: serverTimestamp()
    }, { merge: true }).catch(() => {});
    callback(adminSub);
    return () => {};
  }

  const subDocRef = doc(db, "users", userId, "config", "subscription");

  return onSnapshot(subDocRef, (docSnap) => {
    if (docSnap.exists()) {
      const sub = calculateSubscription(docSnap.data(), userCreationTime, userEmail, userObj);
      callback(sub);
    } else {
      const now = new Date();
      const trialStart = userCreationTime ? new Date(userCreationTime) : now;
      const trialEnd = new Date(trialStart.getTime() + 60 * 24 * 60 * 60 * 1000);
      const initialData = {
        status: "trial",
        trialStartDate: trialStart.toISOString(),
        trialEndDate: trialEnd.toISOString(),
        plan: "free_trial",
        createdAt: serverTimestamp()
      };
      setDoc(subDocRef, initialData, { merge: true }).catch(() => {});
      callback(calculateSubscription(initialData, userCreationTime, userEmail, userObj));
    }
  }, (err) => {
    console.error("Error al escuchar suscripción:", err);
    callback(calculateSubscription({}, userCreationTime, userEmail, userObj));
  });
}
