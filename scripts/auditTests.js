globalThis.window = {
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {}
};
globalThis.CustomEvent = class CustomEvent {
  constructor(name, opts) {
    this.name = name;
    this.detail = opts?.detail;
  }
};
const memoryStorage = {};
globalThis.localStorage = {
  getItem: (key) => memoryStorage[key] || null,
  setItem: (key, val) => { memoryStorage[key] = String(val); },
  removeItem: (key) => { delete memoryStorage[key]; },
  clear: () => { Object.keys(memoryStorage).forEach((k) => delete memoryStorage[k]); }
};

import { 
  formatoNumber, 
  formatoMoneda, 
  formatoCompacto, 
  sanitizeTextInput, 
  getDiasRestantes, 
  MESES, 
  MONEDAS,
  MONEDAS_LATAM,
  MONEDAS_GLOBAL,
  getMonedaInfo,
  roundCurrency
} from "../src/utils/formatters.js";
import { 
  getCategoriaGasto, 
  getCategoriaIngreso, 
  getCategoriaAhorro, 
  CATEGORIAS_GASTO, 
  CATEGORIAS_INGRESO, 
  CATEGORIAS_AHORRO 
} from "../src/utils/categories.js";
import {
  getRateForCurrency,
  convertCurrency,
  DEFAULT_RATES_LATAM
} from "../src/services/dolarService.js";
import { 
  normalizeTransactions, 
  generatePowerBiFlatCSV, 
  generateStarSchemaFactCSV, 
  generateStarSchemaDimCategoriasCSV, 
  generateStarSchemaDimTiempoCSV, 
  DAX_MEASURES, 
  POWER_QUERY_M_TEMPLATE 
} from "../src/utils/powerBiExport.js";
import { 
  getDemoStore, 
  getDemoResumenAnual, 
  getDemoBalances, 
  getDemoGastosPendientes, 
  getDemoUltimasTransacciones, 
  getDemoAllTransacciones, 
  getDemoGastos, 
  getDemoIngresos, 
  getDemoAhorrosPorMes,
  setDemoSubscription,
  addDemoAhorro,
  addDemoExtraccion,
  getDemoDetalleAhorros,
  updateDemoAhorro,
  deleteDemoAhorro
} from "../src/services/demoData.js";
import { 
  SPONSORS_CATALOG, 
  getRandomSponsor, 
  getSponsorById,
  isValidReferralUrl,
  getActiveSponsors,
  resolveSponsorLink
} from "../src/services/sponsorshipService.js";
import { 
  calculateSubscription 
} from "../src/services/dbService.js";
import { computeLedgerFromTransactions } from "../src/utils/ledger.js";
import { getMonthWindowInfo, buildMonthlyClosingAdvice } from "../src/utils/monthlyAdvice.js";
import {
  resetDemoData,
  addDemoIngreso,
  updateDemoIngreso,
  deleteDemoIngreso
} from "../src/services/demoData.js";
import {
  createFullBackup,
  parseAndValidateBackup,
  restoreFullBackup
} from "../src/services/backupService.js";
import {
  isValidPaymentUrl,
  sanitizeWhatsappNumber,
  buildWhatsappProofUrl,
  buildEmailProofUrl,
  saveBillingConfig,
  loadBillingConfig,
  submitPaymentRequest,
  listPaymentRequestsAdmin,
  approvePaymentRequestAdmin
} from "../src/services/subscriptionService.js";

let passed = 0;
let failed = 0;
const results = [];

function assert(condition, testName, details = "") {
  if (condition) {
    passed++;
    results.push({ status: "PASS", name: testName });
  } else {
    failed++;
    results.push({ status: "FAIL", name: testName, details });
    console.error(`[FAIL] ${testName} - ${details}`);
  }
}

try {
  assert(formatoNumber(0) === "0,00", "formatoNumber: valor 0 formatea como 0,00");
  assert(formatoNumber(1250) === "1.250,00", "formatoNumber: miles con punto y coma");
  assert(formatoNumber(154800.5) === "154.800,50", "formatoNumber: decimales correctos");
  assert(formatoNumber(null) === "0,00", "formatoNumber: manejo seguro de null");
  assert(formatoNumber(undefined) === "0,00", "formatoNumber: manejo seguro de undefined");
  assert(formatoNumber(NaN) === "0,00", "formatoNumber: manejo seguro de NaN");

  assert(formatoMoneda(100, "ARS") === "$100,00", "formatoMoneda: símbolo ARS");
  assert(formatoMoneda(100, "USD") === "US$100,00", "formatoMoneda: símbolo USD");
  assert(formatoMoneda(100, "EUR") === "€100,00", "formatoMoneda: símbolo EUR");
  assert(formatoMoneda(100, "BRL") === "R$100,00", "formatoMoneda: símbolo BRL");
  assert(formatoMoneda(100, "MXN") === "Mex$100,00", "formatoMoneda: símbolo MXN");
  assert(formatoMoneda(100, "CLP") === "CLP$100,00", "formatoMoneda: símbolo CLP");
  assert(formatoMoneda(100, "COP") === "COL$100,00", "formatoMoneda: símbolo COP");
  assert(formatoMoneda(100, "PEN") === "S/100,00", "formatoMoneda: símbolo PEN");
  assert(formatoMoneda(100, "UYU") === "$U100,00", "formatoMoneda: símbolo UYU");
  assert(MONEDAS.length >= 10, "MONEDAS: soporte completo de catálogo de divisas");
  assert(MONEDAS_LATAM.length >= 7, "MONEDAS_LATAM: al menos 7 monedas de Latinoamérica");
  assert(getMonedaInfo("CLP").flag === "🇨🇱", "getMonedaInfo: bandera de Chile");
  assert(getMonedaInfo("MXN").pais === "México", "getMonedaInfo: país México");
  assert(getMonedaInfo("BRL").pais === "Brasil", "getMonedaInfo: país Brasil");
  assert(DEFAULT_RATES_LATAM.BRL > 0, "DEFAULT_RATES_LATAM: tasa BRL");
  assert(DEFAULT_RATES_LATAM.MXN > 0, "DEFAULT_RATES_LATAM: tasa MXN");
  assert(DEFAULT_RATES_LATAM.CLP > 0, "DEFAULT_RATES_LATAM: tasa CLP");
  assert(DEFAULT_RATES_LATAM.COP > 0, "DEFAULT_RATES_LATAM: tasa COP");
  assert(getRateForCurrency("USD") === 1, "getRateForCurrency: USD retorna 1");
  assert(getRateForCurrency("BRL", {}, { BRL: 5.88 }) === 5.88, "getRateForCurrency: cálculo BRL");
  assert(getRateForCurrency("ARS", { blue: { venta: 1550 } }) === 1550, "getRateForCurrency: cálculo ARS al Blue");

  assert(formatoCompacto(0) === "$0", "formatoCompacto: 0 retorna $0");
  assert(formatoCompacto(500) === "$500", "formatoCompacto: 500 retorna $500");
  assert(formatoCompacto(1000) === "$1k", "formatoCompacto: 1000 retorna $1k");
  assert(formatoCompacto(500000) === "$500k", "formatoCompacto: 500000 retorna $500k");
  assert(formatoCompacto(1000000) === "$1M", "formatoCompacto: 1000000 retorna $1M");
  assert(formatoCompacto(2500000) === "$2,5M", "formatoCompacto: 2500000 retorna $2,5M");
  assert(formatoCompacto(-50000) === "-$50k", "formatoCompacto: números negativos");

  assert(sanitizeTextInput("<script>alert(1)</script>Hola") === "scriptalert(1)/scriptHola", "sanitizeTextInput: neutraliza tags");
  assert(sanitizeTextInput("javascript:test") === "test", "sanitizeTextInput: remueve javascript:");
  assert(sanitizeTextInput("data:text/html") === "text/html", "sanitizeTextInput: remueve data:");
  assert(sanitizeTextInput("   texto con espacios   ") === "texto con espacios", "sanitizeTextInput: trim correcto");
  assert(sanitizeTextInput("a".repeat(200), 50).length === 50, "sanitizeTextInput: recorte por maxLength");

  assert(getDiasRestantes(null) === null, "getDiasRestantes: null retorna null");
  assert(getDiasRestantes("invalid-date") === null, "getDiasRestantes: fecha inválida retorna null");
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().split("T")[0];
  const diasManana = getDiasRestantes(tomorrowStr);
  assert(diasManana >= 0 && diasManana <= 2, "getDiasRestantes: fecha futura positiva");

  assert(CATEGORIAS_GASTO.length >= 10, "Categorias Gasto: mínimo 10 categorías");
  assert(CATEGORIAS_INGRESO.length >= 5, "Categorias Ingreso: mínimo 5 categorías");
  assert(CATEGORIAS_AHORRO.length >= 5, "Categorias Ahorro: mínimo 5 categorías");
  assert(getCategoriaGasto("Supermercado").id === "Supermercado", "getCategoriaGasto: búsqueda exacta");
  assert(getCategoriaGasto("inexistente_xyz").id === "Otros", "getCategoriaGasto: fallback a Otros");
  assert(getCategoriaIngreso("Sueldo").id === "Sueldo", "getCategoriaIngreso: búsqueda exacta");
  assert(getCategoriaAhorro("Emergencia").id === "Emergencia", "getCategoriaAhorro: búsqueda exacta");

  const sampleTransactions = [
    { id: "1", tipo: "gasto", monto: 50000, categoria: "Supermercado", mes: "Noviembre", anio: 2026, fecha: "2026-11-05", moneda: "ARS" },
    { id: "2", tipo: "ingreso", monto: 1200000, montoBruto: 1350000, ahorro: 150000, categoria: "Sueldo", mes: "Noviembre", anio: 2026, fecha: "2026-11-01", moneda: "ARS" },
    { id: "3", tipo: "ahorro", monto: 500, categoria: "Inversiones", mes: "Noviembre", anio: 2026, fecha: "2026-11-10", moneda: "USD" }
  ];

  const normalized = normalizeTransactions(sampleTransactions, 1550);
  assert(normalized.length === 3, "normalizeTransactions: cantidad de transacciones preservada");
  assert(normalized[0].montoARS === 50000, "normalizeTransactions: cálculo ARS en pesos");
  assert(normalized[2].montoARS === 500 * 1550, "normalizeTransactions: conversión USD a ARS");
  assert(normalized[0].tipoMovimiento === "Gasto", "normalizeTransactions: tipo Gasto");
  assert(normalized[1].tipoMovimiento === "Ingreso", "normalizeTransactions: tipo Ingreso");

  const flatCSV = generatePowerBiFlatCSV(sampleTransactions, 1550);
  assert(flatCSV.includes("ID_Transaccion") && flatCSV.includes("Monto_Original"), "generatePowerBiFlatCSV: encabezados válidos");
  assert(flatCSV.includes("Supermercado"), "generatePowerBiFlatCSV: datos presentes");

  const starFact = generateStarSchemaFactCSV(sampleTransactions, 1550);
  assert(starFact.includes("ID_Transaccion") && starFact.includes("Monto_ARS_Equivalente"), "generateStarSchemaFactCSV: encabezados fact table");

  const dimTiempo = generateStarSchemaDimTiempoCSV(sampleTransactions);
  assert(dimTiempo.includes("Fecha") && dimTiempo.includes("Mes_Nombre"), "generateStarSchemaDimTiempoCSV: encabezados tiempo");

  const dimCat = generateStarSchemaDimCategoriasCSV(sampleTransactions);
  assert(dimCat.includes("ID_Categoria") && dimCat.includes("Nombre_Categoria"), "generateStarSchemaDimCategoriasCSV: encabezados categoría");

  assert(Array.isArray(DAX_MEASURES) && DAX_MEASURES.length >= 8, "DAX_MEASURES: catálogo completo de medidas DAX");
  assert(DAX_MEASURES.some((m) => m.nombre.includes("Total Ingresos")), "DAX_MEASURES: contiene Total Ingresos");
  assert(DAX_MEASURES.some((m) => m.nombre.includes("Tasa de Ahorro")), "DAX_MEASURES: contiene Tasa Ahorro");
  assert(POWER_QUERY_M_TEMPLATE.includes("let") && POWER_QUERY_M_TEMPLATE.includes("in"), "POWER_QUERY_M_TEMPLATE: plantilla M válida");

  const store = getDemoStore();
  assert(Boolean(store), "getDemoStore: retorna store válido");
  assert(Boolean(store.gastosPorMes), "getDemoStore: contiene gastosPorMes");
  assert(Boolean(store.ingresosPorMes), "getDemoStore: contiene ingresosPorMes");
  assert(Boolean(store.ahorrosPorMes), "getDemoStore: contiene ahorrosPorMes");

  const curYear = new Date().getFullYear();
  const demoResumen = getDemoResumenAnual(curYear);
  assert(demoResumen.ingresosMensuales.length === 12, "getDemoResumenAnual: 12 meses de ingresos");
  assert(demoResumen.gastosMensuales.length === 12, "getDemoResumenAnual: 12 meses de gastos");
  assert(demoResumen.ahorrosMensuales.length === 12, "getDemoResumenAnual: 12 meses de ahorros");
  assert(demoResumen.totalAnualIngresos > 0, "getDemoResumenAnual: total ingresos mayor a 0");
  assert(demoResumen.totalAnualGastos > 0, "getDemoResumenAnual: total gastos mayor a 0");
  assert(demoResumen.totalAnualAhorros > 0, "getDemoResumenAnual: total ahorros mayor a 0");

  const demoBalances = getDemoBalances();
  assert(demoBalances.montoActual > 0, "getDemoBalances: saldo disponible positivo");
  assert(demoBalances.totalAhorros > 0, "getDemoBalances: ahorro ARS positivo");
  assert(demoBalances.totalAhorrosUSD > 0, "getDemoBalances: ahorro USD positivo");

  const demoPendientes = getDemoGastosPendientes();
  assert(demoPendientes.length > 0, "getDemoGastosPendientes: facturas pendientes presentes");

  const demoRecientes = getDemoUltimasTransacciones(5);
  assert(demoRecientes.length <= 5, "getDemoUltimasTransacciones: respeta límite");
  assert(demoRecientes.length > 0, "getDemoUltimasTransacciones: contiene movimientos");

  const allDemo = getDemoAllTransacciones();
  assert(allDemo.length > 20, "getDemoAllTransacciones: histórico completo con más de 20 movimientos");

  assert(SPONSORS_CATALOG.length >= 6, "sponsorshipService: catálogo con FinTrack Pro y campañas FinTech");
  assert(SPONSORS_CATALOG.every(s => s.id && s.title && s.description && s.ctaText), "sponsorshipService: integridad de campos requeridos");
  assert(!!getRandomSponsor().id, "sponsorshipService: getRandomSponsor retorna sponsor válido");
  assert(getSponsorById("fintrack_pro").isInternalPro === true, "sponsorshipService: fintrack_pro es anuncio interno");
  assert(isValidReferralUrl("https://mpago.la/abc123") === true, "isValidReferralUrl: acepta URL HTTPS válida");
  assert(isValidReferralUrl("http://mpago.la/abc123") === false, "isValidReferralUrl: rechaza HTTP inseguro");
  assert(isValidReferralUrl("javascript:alert(1)") === false, "isValidReferralUrl: rechaza protocolo javascript");
  assert(isValidReferralUrl("https://ejemplo.fintech/ref") === false, "isValidReferralUrl: rechaza dominio de ejemplo");
  assert(getActiveSponsors({}).length === 1 && getActiveSponsors({})[0].id === "fintrack_pro", "getActiveSponsors: sin links configurados solo muestra FinTrack Pro");
  const activeWithRefs = getActiveSponsors({
    mercadopago: { link: "https://mpago.la/testref", enabled: true },
    lemon_cash: { link: "https://lemon.me/testref", enabled: true },
    belo: { link: "https://ejemplo.invalido/test", enabled: true }
  });
  assert(activeWithRefs.length === 3, "getActiveSponsors: activa solo campañas con URL HTTPS real (excluye ejemplo)");
  assert(resolveSponsorLink(SPONSORS_CATALOG.find(s => s.id === "mercadopago"), { mercadopago: "https://mpago.la/real" }) === "https://mpago.la/real", "resolveSponsorLink: resuelve enlace override correctamente");

  const subPro = calculateSubscription({ status: "active" });
  assert(subPro.hasAds === false, "calculateSubscription: Plan Pro no tiene publicidad");
  assert(subPro.canWrite === true, "calculateSubscription: Plan Pro puede escribir");

  const subExpired = calculateSubscription({ status: "expired" });
  assert(subExpired.hasAds === true, "calculateSubscription: Plan Vencido/Free activa anuncios");
  assert(subExpired.canWrite === true, "calculateSubscription: Plan Vencido/Free puede registrar movimientos");
  assert(subExpired.badgeText === "Plan Gratuito", "calculateSubscription: Badge correcto para Plan Gratuito");

  const demoFree = setDemoSubscription("free_ads");
  assert(demoFree.hasAds === true, "setDemoSubscription: modo free_ads activa publicidad");
  assert(demoFree.canWrite === true, "setDemoSubscription: modo free_ads permite escribir");

  const balAntes = { ...getDemoBalances() };
  const gastosAntes = getDemoGastos("Diciembre", 2026).length;
  addDemoAhorro("Diciembre", 2026, 50000, "ARS", "Emergencia", "Transferencia desde sueldo", true, 50000);
  const balDespuesAporte = getDemoBalances();
  assert(balDespuesAporte.montoActual === balAntes.montoActual - 50000, "addDemoAhorro con afectaSaldo: descuenta del Saldo Disponible");
  assert(balDespuesAporte.totalAhorros === balAntes.totalAhorros + 50000, "addDemoAhorro con afectaSaldo: suma al Total Ahorrado");
  assert(getDemoGastos("Diciembre", 2026).length === gastosAntes, "addDemoAhorro con afectaSaldo: no infla los gastos del mes");

  const ahorroCreado = getDemoDetalleAhorros().find((a) => a.descripcion === "Transferencia desde sueldo");
  assert(Boolean(ahorroCreado && ahorroCreado.afectaSaldo === true), "addDemoAhorro: guarda marca afectaSaldo");

  updateDemoAhorro(ahorroCreado.id, {
    descripcion: "Transferencia editada",
    monto: 80000,
    moneda: "ARS",
    categoria: "Emergencia"
  });
  const balDespuesEdit = getDemoBalances();
  assert(balDespuesEdit.montoActual === balAntes.montoActual - 80000, "updateDemoAhorro con afectaSaldo: reajusta Saldo Disponible al editar");
  assert(balDespuesEdit.totalAhorros === balAntes.totalAhorros + 80000, "updateDemoAhorro con afectaSaldo: reajusta Total Ahorrado al editar");

  deleteDemoAhorro(ahorroCreado.id);
  const balDespuesDelete = getDemoBalances();
  assert(balDespuesDelete.montoActual === balAntes.montoActual, "deleteDemoAhorro con afectaSaldo: reintegra Saldo Disponible al eliminar");
  assert(balDespuesDelete.totalAhorros === balAntes.totalAhorros, "deleteDemoAhorro con afectaSaldo: revierte Total Ahorrado al eliminar");

  addDemoExtraccion("Diciembre", 2026, 20000, "ARS", "Emergencia", "Retiro a saldo", true, 20000);
  const balDespuesExt = getDemoBalances();
  assert(balDespuesExt.montoActual === balAntes.montoActual + 20000, "addDemoExtraccion con afectaSaldo: suma al Saldo Disponible");
  assert(balDespuesExt.totalAhorros === balAntes.totalAhorros - 20000, "addDemoExtraccion con afectaSaldo: descuenta del Total Ahorrado");

  const balUsdAntes = { ...getDemoBalances() };
  addDemoAhorro("Diciembre", 2026, 100, "USD", "Inversiones", "Compra USD desde saldo", true, 150000);
  const balUsdDespues = getDemoBalances();
  assert(balUsdDespues.totalAhorrosUSD === balUsdAntes.totalAhorrosUSD + 100, "addDemoAhorro USD con afectaSaldo: suma 100 USD a ahorros");
  assert(balUsdDespues.montoActual === balUsdAntes.montoActual - 150000, "addDemoAhorro USD con afectaSaldo: descuenta equivalente en Saldo Disponible");

  assert(isValidPaymentUrl("https://mpago.la/2xAbCdE") === true, "isValidPaymentUrl: acepta link HTTPS de Mercado Pago");
  assert(isValidPaymentUrl("http://mpago.la/inseguro") === false, "isValidPaymentUrl: rechaza HTTP");
  assert(isValidPaymentUrl("javascript:alert(1)") === false, "isValidPaymentUrl: rechaza javascript:");
  assert(sanitizeWhatsappNumber("+54 9 11 4567-8900") === "5491145678900", "sanitizeWhatsappNumber: limpia caracteres no numéricos");
  assert(buildWhatsappProofUrl("+54 9 11 4567-8900", { userEmail: "test@demo.com", userId: "uid123", planType: "annual" }).startsWith("https://wa.me/5491145678900?text="), "buildWhatsappProofUrl: construye link de WhatsApp válido");
  assert(buildEmailProofUrl("admin@test.com", { userEmail: "test@demo.com", userId: "uid123", planType: "monthly" }).startsWith("mailto:admin@test.com?subject="), "buildEmailProofUrl: construye link mailto válido");

  const expiredActive = calculateSubscription({ status: "active", plan: "pro_monthly", nextBillingDate: "2020-01-01T00:00:00.000Z" });
  assert(expiredActive.hasAds === true && expiredActive.isPro === false, "calculateSubscription: Plan Pro vencido vuelve automáticamente a Plan Gratuito");

  const validActive = calculateSubscription({ status: "active", plan: "pro_annual", nextBillingDate: "2099-01-01T00:00:00.000Z" });
  assert(validActive.hasAds === false && validActive.isPro === true, "calculateSubscription: Plan Pro vigente mantiene acceso sin anuncios");

  const spoofedAdmin = calculateSubscription({ status: "active", plan: "admin_unlimited", isAdmin: true }, null, "intruso@correo.com", { uid: "fake_uid", email: "intruso@correo.com" });
  assert(spoofedAdmin.isAdmin === false, "calculateSubscription: rechaza escalada a isAdmin desde documento Firestore no autorizado");

  assert(roundCurrency(0.1 + 0.2) === 0.3, "roundCurrency: elimina error de coma flotante (0.1 + 0.2 === 0.3)");
  assert(convertCurrency(100, "USD", "ARS", { blue: { venta: 1500 } }, { ARS: 1500 }) === 150000, "convertCurrency: convierte 100 USD a ARS correctamente");
  assert(convertCurrency(1500, "ARS", "ARS") === 1500, "convertCurrency: misma moneda mantiene valor");

  const ledgerSample = [
    { tipo: "ingreso", monto: 80000, ahorro: 20000, mes: "Enero", anio: 2026 },
    { tipo: "gasto", monto: 15000, estadoPago: "pagado", mes: "Enero", anio: 2026 },
    { tipo: "gasto", monto: 5000, estadoPago: "pendiente", mes: "Enero", anio: 2026 },
    { tipo: "ahorro", monto: 10000, moneda: "ARS", afectaSaldo: true, montoSaldoImpacto: 10000, mes: "Enero", anio: 2026 },
    { tipo: "ahorro", monto: 100, moneda: "USD", afectaSaldo: false, mes: "Enero", anio: 2026 },
    { tipo: "extraccion", monto: 20, moneda: "USD", afectaSaldo: false, mes: "Enero", anio: 2026 }
  ];
  const computedLedger = computeLedgerFromTransactions(ledgerSample);
  assert(computedLedger.balances.montoActual === 55000, "computeLedgerFromTransactions: Saldo Disponible ignora gastos pendientes y descuenta ahorros con afectaSaldo");
  assert(computedLedger.balances.totalAhorros === 30000, "computeLedgerFromTransactions: suma ahorro de ingreso + ahorro directo ARS");
  assert(computedLedger.balances.totalAhorrosUSD === 80, "computeLedgerFromTransactions: calcula neto de ahorros y extracciones USD");
  assert(computedLedger.resumenesPorMes["Enero_2026"].totalGastos === 15000, "computeLedgerFromTransactions: resumen mensual solo incluye gastos pagados");
  assert(computedLedger.resumenesPorMes["Enero_2026"].totalAhorrosDesdeSaldo === 10000, "computeLedgerFromTransactions: registra ahorros descontados del Saldo Disponible");

  resetDemoData();
  const anioActualTest = new Date().getFullYear();
  const mesActualTest = MESES[new Date().getMonth()];
  const mesIdxTest = MESES.indexOf(mesActualTest);
  const resAntesAhorro = getDemoResumenAnual(anioActualTest).restosTotales[mesIdxTest];
  addDemoAhorro(mesActualTest, anioActualTest, 5000, "ARS", "Emergencia", "Transferencia desde saldo", true, 5000);
  addDemoAhorro(mesActualTest, anioActualTest, 9000, "ARS", "Inversion", "Fondo externo previo", false, 0);
  const resDespuesAhorro = getDemoResumenAnual(anioActualTest).restosTotales[mesIdxTest];
  assert(roundCurrency(resAntesAhorro - resDespuesAhorro) === 5000, "getDemoResumenAnual: Resto neto excluye ahorro descontado del saldo e ignora ahorro externo");
  resetDemoData();

  const balIngAntes = { ...getDemoBalances() };
  const ingCreado = addDemoIngreso("Diciembre", 2026, {
    descripcion: "Bono Test Auditoria",
    montoBruto: 100000,
    porcentajeAhorro: 20,
    categoria: "Sueldo"
  });
  updateDemoIngreso("Diciembre", 2026, ingCreado.id, {
    descripcion: "Bono Editado",
    monto: 90000,
    categoria: "Sueldo"
  });
  const balIngEdit = getDemoBalances();
  assert(balIngEdit.montoActual === roundCurrency(balIngAntes.montoActual + 90000), "updateDemoIngreso: ajusta Saldo Disponible y preserva ahorro");
  assert(balIngEdit.totalAhorros === roundCurrency(balIngAntes.totalAhorros + 20000), "updateDemoIngreso: mantiene ahorro original al editar neto");
  deleteDemoIngreso("Diciembre", 2026, ingCreado.id);
  const balIngDel = getDemoBalances();
  assert(balIngDel.montoActual === roundCurrency(balIngAntes.montoActual), "deleteDemoIngreso: revierte Saldo Disponible");
  assert(balIngDel.totalAhorros === roundCurrency(balIngAntes.totalAhorros), "deleteDemoIngreso: revierte ahorro asociado al ingreso eliminado");

  await saveBillingConfig({
    monthlyLink: "https://mpago.la/testMonthly",
    annualLink: "https://mpago.la/testAnnual",
    whatsapp: "+54 9 11 5555-6666",
    contactEmail: "admin@fintrack.app"
  }, true, "admin_demo");
  const loadedCfg = await loadBillingConfig(true);
  assert(loadedCfg.monthlyLink === "https://mpago.la/testMonthly", "billingConfig: guarda y recupera link mensual en demo");
  assert(loadedCfg.annualLink === "https://mpago.la/testAnnual", "billingConfig: guarda y recupera link anual en demo");

  const createdReq = await submitPaymentRequest({
    userId: "user_test_1",
    userEmail: "cliente@correo.com",
    planType: "annual",
    referenceNote: "MP #123456"
  }, true);
  assert(createdReq.status === "pending" && createdReq.amount === 32000, "submitPaymentRequest: crea solicitud pendiente por $32.000");

  const reqsBefore = await listPaymentRequestsAdmin(true);
  assert(reqsBefore.some((r) => r.id === createdReq.id && r.status === "pending"), "listPaymentRequestsAdmin: lista solicitud pendiente");

  await approvePaymentRequestAdmin(createdReq, "admin_demo", true);
  const reqsAfter = await listPaymentRequestsAdmin(true);
  assert(reqsAfter.find((r) => r.id === createdReq.id)?.status === "approved", "approvePaymentRequestAdmin: marca solicitud como aprobada");

  const plainBackup = await createFullBackup(null, true);
  const plainParsed = await parseAndValidateBackup(plainBackup.jsonContent);
  assert(plainParsed.valid === true && plainParsed.stats.total > 20, "backupService: genera y valida respaldo plano con SHA-256");

  const tamperedObj = JSON.parse(plainBackup.jsonContent);
  tamperedObj.balances.montoActual = 999999999;
  const tamperedValidation = await parseAndValidateBackup(JSON.stringify(tamperedObj));
  assert(tamperedValidation.valid === false, "backupService: detecta manipulación mediante checksum SHA-256");

  const encryptedBackup = await createFullBackup(null, true, { password: "ClaveSegura2026" });
  const lockedCheck = await parseAndValidateBackup(encryptedBackup.jsonContent);
  assert(lockedCheck.valid === false && lockedCheck.isEncrypted === true, "backupService: exige contraseña para respaldo cifrado AES-256");

  const unlockedCheck = await parseAndValidateBackup(encryptedBackup.jsonContent, "ClaveSegura2026");
  assert(unlockedCheck.valid === true && unlockedCheck.stats.total === plainParsed.stats.total, "backupService: descifra y valida respaldo AES-256 correctamente");

  await restoreFullBackup(null, true, unlockedCheck.data);
  const restoredBalances = getDemoBalances();
  assert(restoredBalances.montoActual === roundCurrency(unlockedCheck.data.balances.montoActual), "backupService: restaura balances íntegros en modo demo");

  const midMonthInfo = getMonthWindowInfo(new Date(2026, 11, 15));
  assert(midMonthInfo.isEndOfMonth === false, "monthlyAdvice: mitad de mes no activa ventana de cierre");
  const eomInfo = getMonthWindowInfo(new Date(2026, 11, 27));
  assert(eomInfo.isEndOfMonth === true && eomInfo.daysRemaining === 4, "monthlyAdvice: últimos días del mes activan ventana de cierre");

  const adviceHidden = buildMonthlyClosingAdvice({
    gastosMes: [{ categoria: "Comida", monto: 50000, estadoPago: "pagado" }],
    resumenAnual: { ingresosMensuales: new Array(12).fill(200000), gastosMensuales: new Array(12).fill(50000) },
    mesIdx: 11,
    referenceDate: new Date(2026, 11, 15)
  });
  assert(adviceHidden.visible === false, "monthlyAdvice: oculta tarjeta fuera del cierre de fin de mes");

  const adviceConcentracion = buildMonthlyClosingAdvice({
    gastosMes: [
      { categoria: "Comida", monto: 60000, estadoPago: "pagado" },
      { categoria: "Supermercado", monto: 40000, estadoPago: "pagado" }
    ],
    resumenAnual: { ingresosMensuales: new Array(12).fill(200000), gastosMensuales: new Array(12).fill(100000) },
    mesIdx: 11,
    referenceDate: new Date(2026, 11, 28)
  });
  assert(
    adviceConcentracion.visible === true && adviceConcentracion.messageType === "concentracion" && adviceConcentracion.topCategoria?.id === "Comida",
    "monthlyAdvice: detecta concentración dominante de categoría y sugiere recorte"
  );

  const adviceDeficit = buildMonthlyClosingAdvice({
    gastosMes: [{ categoria: "Compras", monto: 120000, estadoPago: "pagado" }],
    resumenAnual: { ingresosMensuales: new Array(12).fill(100000), gastosMensuales: new Array(12).fill(120000) },
    mesIdx: 11,
    referenceDate: new Date(2026, 11, 30)
  });
  assert(adviceDeficit.visible === true && adviceDeficit.variant === "danger" && adviceDeficit.messageType === "deficit", "monthlyAdvice: detecta déficit cuando gastos superan ingresos");

  const adviceSuperavit = buildMonthlyClosingAdvice({
    gastosMes: [
      { categoria: "Supermercado", monto: 20000, estadoPago: "pagado" },
      { categoria: "Servicios", monto: 20000, estadoPago: "pagado" },
      { categoria: "Transporte", monto: 20000, estadoPago: "pagado" }
    ],
    resumenAnual: { ingresosMensuales: new Array(12).fill(200000), gastosMensuales: new Array(12).fill(60000) },
    mesIdx: 11,
    referenceDate: new Date(2026, 11, 29)
  });
  assert(adviceSuperavit.visible === true && adviceSuperavit.variant === "success" && adviceSuperavit.actionType === "ahorro", "monthlyAdvice: recomienda ahorrar el excedente en cierre saludable");

  console.log(`\n========================================`);
  console.log(`TOTAL TESTS: ${passed + failed}`);
  console.log(`PASSED: ${passed}`);
  console.log(`FAILED: ${failed}`);
  console.log(`STATUS: ${failed === 0 ? "ALL CHECKS PASSED SUCCESSFULLY" : "SOME CHECKS FAILED"}`);
  console.log(`========================================\n`);

  if (failed > 0) process.exit(1);
} catch (err) {
  console.error("Excepción crítica durante la ejecución del test runner:", err);
  process.exit(1);
}
