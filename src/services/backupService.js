import { db } from "./firebase";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  writeBatch,
  Timestamp,
  serverTimestamp
} from "firebase/firestore";
import { getDemoStore, saveDemoStore, getDemoAllTransacciones } from "./demoData";
import { logActivity } from "./auditService";
import { encryptBackupPayload, decryptBackupPayload } from "./cryptoService";
import { roundCurrency } from "../utils/formatters";
import { computeLedgerFromTransactions } from "../utils/ledger";

const BATCH_CHUNK_SIZE = 400;

function calculateLegacyChecksum(dataStr) {
  let hash = 0;
  for (let i = 0; i < dataStr.length; i++) {
    const char = dataStr.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(16);
}

async function computePayloadSha256(payloadObj) {
  const { checksum: _c, checksumVersion: _cv, ...canonicalPayload } = payloadObj;
  const serialized = JSON.stringify(canonicalPayload);
  if (globalThis.crypto?.subtle?.digest) {
    const bytes = new TextEncoder().encode(serialized);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return { checksum: hex, checksumVersion: "sha256-v1" };
  }
  return { checksum: calculateLegacyChecksum(serialized), checksumVersion: "legacy-v1" };
}

function toFirestoreTimestamp(rawValue) {
  if (!rawValue) return null;
  if (rawValue instanceof Timestamp) return rawValue;
  if (typeof rawValue?.toDate === "function") return Timestamp.fromDate(rawValue.toDate());
  const parsed = new Date(rawValue);
  if (!isNaN(parsed.getTime())) {
    return Timestamp.fromDate(parsed);
  }
  return null;
}

async function commitInChunks(items, applyFn) {
  for (let i = 0; i < items.length; i += BATCH_CHUNK_SIZE) {
    const batch = writeBatch(db);
    const chunk = items.slice(i, i + BATCH_CHUNK_SIZE);
    chunk.forEach((item) => applyFn(batch, item));
    await batch.commit();
  }
}

export async function createFullBackup(user, isDemo, { password = null } = {}) {
  let balances = { montoActual: 0, totalAhorros: 0, totalAhorrosUSD: 0, totalAhorrosEUR: 0 };
  let transacciones = [];
  let resumenesMensuales = {};

  if (isDemo || !user) {
    const demo = getDemoStore();
    balances = {
      montoActual: roundCurrency(demo.balances?.montoActual || 0),
      totalAhorros: roundCurrency(demo.balances?.totalAhorros || 0),
      totalAhorrosUSD: roundCurrency(demo.balances?.totalAhorrosUSD || 0),
      totalAhorrosEUR: roundCurrency(demo.balances?.totalAhorrosEUR || 0)
    };
    transacciones = getDemoAllTransacciones().map((t) => ({
      ...t,
      claveMesAnio: t.claveMesAnio || `${t.mes}_${t.anio}`,
      fecha: t.fecha || new Date().toISOString()
    }));
    resumenesMensuales = computeLedgerFromTransactions(transacciones).resumenesPorMes;
  } else {
    const balancesRef = doc(db, "users", user.uid, "config", "balances");
    const transRef = collection(db, "users", user.uid, "transacciones");
    const resRef = collection(db, "users", user.uid, "resumenesMensuales");

    const [balSnap, transSnap, resSnap] = await Promise.all([
      getDoc(balancesRef),
      getDocs(transRef),
      getDocs(resRef)
    ]);

    if (balSnap.exists()) {
      balances = balSnap.data();
    }

    transSnap.forEach((d) => {
      const data = d.data();
      const cleanData = { ...data, id: d.id };
      if (cleanData.createdAt?.toDate) {
        cleanData.fecha = cleanData.createdAt.toDate().toISOString();
        delete cleanData.createdAt;
      }
      if (cleanData.updatedAt?.toDate) {
        cleanData.updatedAt = cleanData.updatedAt.toDate().toISOString();
      }
      if (cleanData.fechaPago?.toDate) {
        cleanData.fechaPago = cleanData.fechaPago.toDate().toISOString();
      }
      transacciones.push(cleanData);
    });

    resSnap.forEach((d) => {
      resumenesMensuales[d.id] = d.data();
    });
  }

  const userEmail = user?.email || (isDemo ? "demo@fintrack.app" : "usuario@fintrack.app");
  const now = new Date();
  const dateStr = now.toISOString();

  const backupData = {
    app: "FinTrack",
    version: "1.1",
    createdAt: dateStr,
    user: userEmail,
    stats: {
      totalTransacciones: transacciones.length,
      gastosCount: transacciones.filter((t) => t.tipo === "gasto").length,
      ingresosCount: transacciones.filter((t) => t.tipo === "ingreso").length,
      ahorrosCount: transacciones.filter((t) => t.tipo === "ahorro" || t.tipo === "extraccion").length
    },
    balances,
    transacciones,
    resumenesMensuales
  };

  const { checksum, checksumVersion } = await computePayloadSha256(backupData);
  backupData.checksumVersion = checksumVersion;
  backupData.checksum = checksum;

  try {
    localStorage.setItem("fintrack_last_backup_date", dateStr);
  } catch {}

  if (password && password.trim().length > 0) {
    const encryptedPayload = await encryptBackupPayload(JSON.stringify(backupData, null, 2), password);
    const encContent = JSON.stringify(encryptedPayload, null, 2);

    await logActivity(user?.uid, isDemo, {
      action: "EXPORTAR_RESPALDO_CIFRADO",
      category: "RESPALDOS",
      details: `Copia de seguridad cifrada con AES-256 (${transacciones.length} transacciones)`
    });

    return {
      filename: `FinTrack_Backup_Cifrado_${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}.json`,
      jsonContent: encContent,
      stats: backupData.stats,
      createdAt: dateStr,
      isEncrypted: true
    };
  }

  await logActivity(user?.uid, isDemo, {
    action: "EXPORTAR_RESPALDO",
    category: "RESPALDOS",
    details: `Copia de seguridad generada (${transacciones.length} transacciones respaldadas)`
  });

  return {
    filename: `FinTrack_Backup_${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}.json`,
    jsonContent: JSON.stringify(backupData, null, 2),
    stats: backupData.stats,
    createdAt: dateStr,
    isEncrypted: false
  };
}

export function downloadBackupFile(filename, jsonContent) {
  const blob = new Blob([jsonContent], { type: "application/json;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function parseAndValidateBackup(jsonString, password = null) {
  try {
    const data = JSON.parse(jsonString);

    if (!data || typeof data !== "object") {
      return { valid: false, error: "El archivo no contiene un objeto JSON válido." };
    }

    if (data.app !== "FinTrack") {
      return { valid: false, error: "El archivo seleccionado no es una copia de seguridad oficial de FinTrack." };
    }

    if (data.encrypted === true) {
      if (!password) {
        return {
          valid: false,
          isEncrypted: true,
          error: "Este archivo de respaldo está protegido con cifrado AES-256. Ingresa la contraseña para desbloquearlo."
        };
      }
      try {
        const decryptedStr = await decryptBackupPayload(data, password);
        return parseAndValidateBackup(decryptedStr);
      } catch (err) {
        return {
          valid: false,
          isEncrypted: true,
          error: err.message || "Contraseña de descifrado incorrecta."
        };
      }
    }

    if (!data.balances || typeof data.balances !== "object") {
      return { valid: false, error: "Estructura de balances ausente o inválida en el respaldo." };
    }

    if (!Array.isArray(data.transacciones)) {
      return { valid: false, error: "Lista de transacciones ausente o corrupta." };
    }

    if (data.checksumVersion === "sha256-v1" && data.checksum) {
      const { checksum: expectedSha256 } = await computePayloadSha256(data);
      if (expectedSha256 !== data.checksum) {
        return {
          valid: false,
          error: "El archivo de respaldo fue alterado o está dañado (checksum SHA-256 inválido)."
        };
      }
    }

    const gastos = data.transacciones.filter((t) => t.tipo === "gasto").length;
    const ingresos = data.transacciones.filter((t) => t.tipo === "ingreso").length;
    const ahorros = data.transacciones.filter((t) => t.tipo === "ahorro" || t.tipo === "extraccion").length;

    return {
      valid: true,
      stats: {
        total: data.transacciones.length,
        gastos,
        ingresos,
        ahorros,
        createdAt: data.createdAt || "Fecha desconocida",
        user: data.user || "Desconocido",
        balances: data.balances
      },
      data
    };
  } catch (err) {
    return { valid: false, error: `Error de sintaxis JSON: ${err.message}` };
  }
}

export async function restoreFullBackup(user, isDemo, backupData) {
  const { balances, transacciones, resumenesMensuales } = backupData;

  if (isDemo || !user) {
    const freshDemo = {
      balances: {
        montoActual: roundCurrency(balances.montoActual || 0),
        totalAhorros: Math.max(0, roundCurrency(balances.totalAhorros || 0)),
        totalAhorrosUSD: Math.max(0, roundCurrency(balances.totalAhorrosUSD || 0)),
        totalAhorrosEUR: Math.max(0, roundCurrency(balances.totalAhorrosEUR || 0))
      },
      gastosPorMes: {},
      ingresosPorMes: {},
      ahorrosPorMes: {},
      extraccionPorMes: {},
      ahorrosDetallados: []
    };

    (transacciones || []).forEach((t) => {
      const clave = t.claveMesAnio || `${t.mes}_${t.anio}`;
      if (t.tipo === "gasto") {
        if (!freshDemo.gastosPorMes[clave]) freshDemo.gastosPorMes[clave] = [];
        freshDemo.gastosPorMes[clave].push({
          id: t.id,
          descripcion: t.descripcion,
          monto: roundCurrency(t.monto),
          categoria: t.categoria || "Otros",
          estadoPago: t.estadoPago || "pagado",
          ...(t.fechaVencimiento ? { fechaVencimiento: t.fechaVencimiento } : {}),
          fecha: t.fecha || new Date().toISOString()
        });
      } else if (t.tipo === "ingreso") {
        if (!freshDemo.ingresosPorMes[clave]) freshDemo.ingresosPorMes[clave] = [];
        const ahorro = roundCurrency(t.ahorro || 0);
        freshDemo.ingresosPorMes[clave].push({
          id: t.id,
          descripcion: t.descripcion,
          monto: roundCurrency(t.monto),
          montoBruto: roundCurrency(t.montoBruto || (Number(t.monto || 0) + ahorro)),
          ahorro,
          porcentajeAhorro: t.porcentajeAhorro || 0,
          categoria: t.categoria || "Sueldo",
          fecha: t.fecha || new Date().toISOString()
        });
        if (ahorro > 0) {
          if (!freshDemo.ahorrosPorMes[clave]) freshDemo.ahorrosPorMes[clave] = { totalAhorros: 0 };
          freshDemo.ahorrosPorMes[clave].totalAhorros = roundCurrency(freshDemo.ahorrosPorMes[clave].totalAhorros + ahorro);
        }
      } else if (t.tipo === "ahorro" || t.tipo === "extraccion") {
        const monto = roundCurrency(t.monto);
        freshDemo.ahorrosDetallados.push({
          id: t.id || `aho_${Math.random()}`,
          tipo: t.tipo,
          monto,
          moneda: t.moneda || "ARS",
          categoria: t.categoria || "Emergencia",
          descripcion: t.descripcion || "",
          afectaSaldo: Boolean(t.afectaSaldo),
          ...(t.montoSaldoImpacto !== undefined ? { montoSaldoImpacto: roundCurrency(t.montoSaldoImpacto) } : {}),
          mes: t.mes,
          anio: Number(t.anio),
          fecha: t.fecha || new Date().toISOString()
        });
        if ((t.moneda || "ARS") === "ARS") {
          if (t.tipo === "ahorro") {
            if (!freshDemo.ahorrosPorMes[clave]) freshDemo.ahorrosPorMes[clave] = { totalAhorros: 0 };
            freshDemo.ahorrosPorMes[clave].totalAhorros = roundCurrency(freshDemo.ahorrosPorMes[clave].totalAhorros + monto);
          } else {
            if (!freshDemo.extraccionPorMes[clave]) freshDemo.extraccionPorMes[clave] = [];
            freshDemo.extraccionPorMes[clave].push({ monto });
          }
        }
      }
    });

    saveDemoStore(freshDemo);
  } else {
    const userId = user.uid;
    const balancesRef = doc(db, "users", userId, "config", "balances");
    const transRef = collection(db, "users", userId, "transacciones");
    const resumenesRef = collection(db, "users", userId, "resumenesMensuales");

    const [oldTransSnap, oldResSnap] = await Promise.all([
      getDocs(transRef),
      getDocs(resumenesRef)
    ]);

    const oldTransRefs = [];
    oldTransSnap.forEach((d) => oldTransRefs.push(d.ref));

    const oldResRefs = [];
    oldResSnap.forEach((d) => oldResRefs.push(d.ref));

    // 1. Insertar las transacciones restauradas primero para evitar pérdida de datos si se corta la red
    const txToInsert = (transacciones || []).map((t) => {
      const { id: _ignoredId, ...rest } = t;
      const createdAtTs = toFirestoreTimestamp(t.createdAt || t.fecha) || serverTimestamp();
      const restored = {
        ...rest,
        monto: roundCurrency(t.monto),
        anio: Number(t.anio),
        claveMesAnio: t.claveMesAnio || `${t.mes}_${t.anio}`,
        createdAt: createdAtTs
      };
      if (t.fechaPago) {
        const pagoTs = toFirestoreTimestamp(t.fechaPago);
        if (pagoTs) restored.fechaPago = pagoTs;
      }
      return restored;
    });

    await commitInChunks(txToInsert, (batch, txPayload) => {
      const itemRef = doc(transRef);
      batch.set(itemRef, txPayload);
    });

    // 2. Eliminar registros previos en lotes de 400 (evita límite duro de 500 ops de Firestore)
    await commitInChunks(oldTransRefs, (batch, ref) => {
      batch.delete(ref);
    });

    // 3. Reemplazar resúmenes mensuales de forma segura y paginada
    const targetResumenes =
      resumenesMensuales && typeof resumenesMensuales === "object" && Object.keys(resumenesMensuales).length > 0
        ? resumenesMensuales
        : computeLedgerFromTransactions(transacciones || []).resumenesPorMes;

    await commitInChunks(oldResRefs, (batch, ref) => {
      if (!(ref.id in targetResumenes)) {
        batch.delete(ref);
      }
    });

    await commitInChunks(Object.entries(targetResumenes), (batch, [clave, rData]) => {
      batch.set(doc(db, "users", userId, "resumenesMensuales", clave), rData);
    });

    // 4. Actualizar balances al final, cuando el libro ya está íntegro
    await setDoc(balancesRef, {
      montoActual: roundCurrency(balances.montoActual || 0),
      totalAhorros: Math.max(0, roundCurrency(balances.totalAhorros || 0)),
      totalAhorrosUSD: Math.max(0, roundCurrency(balances.totalAhorrosUSD || 0)),
      totalAhorrosEUR: Math.max(0, roundCurrency(balances.totalAhorrosEUR || 0)),
      restoredAt: serverTimestamp()
    }, { merge: false });
  }

  await logActivity(user?.uid, isDemo, {
    action: "RESTAURAR_RESPALDO",
    category: "RESPALDOS",
    details: `Respaldo restaurado con éxito (${transacciones.length} registros aplicados)`
  });

  window.dispatchEvent(new CustomEvent("fintrack-backup-restored"));
}
