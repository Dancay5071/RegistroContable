const crypto = require("crypto");
const { onRequest } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const cors = require("cors")({ origin: true });
const { MercadoPagoConfig, Preference, Payment } = require("mercadopago");

admin.initializeApp();

const getMercadoPagoClient = () => {
  const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN || "";
  return new MercadoPagoConfig({ accessToken });
};

async function verifyFirebaseAuth(req) {
  const authHeader = req.headers.authorization || req.headers.Authorization || "";
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    const err = new Error("Token de autenticación faltante.");
    err.statusCode = 401;
    throw err;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    const err = new Error("Token de autenticación inválido.");
    err.statusCode = 401;
    throw err;
  }
  try {
    return await admin.auth().verifyIdToken(idToken);
  } catch {
    const err = new Error("Sesión inválida o expirada.");
    err.statusCode = 401;
    throw err;
  }
}

function verifyMercadoPagoSignature(req, paymentId) {
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  if (!secret) {
    return true;
  }

  const signatureHeader = req.headers["x-signature"];
  const requestId = req.headers["x-request-id"];
  if (!signatureHeader || !requestId || !paymentId) {
    return false;
  }

  const parts = {};
  String(signatureHeader).split(",").forEach((segment) => {
    const [rawKey, rawVal] = segment.split("=");
    if (rawKey && rawVal) {
      parts[rawKey.trim()] = rawVal.trim();
    }
  });

  if (!parts.ts || !parts.v1) {
    return false;
  }

  const manifest = `id:${String(paymentId).toLowerCase()};request-id:${requestId};ts:${parts.ts};`;
  const expected = crypto.createHmac("sha256", secret).update(manifest).digest("hex");

  try {
    const expectedBuf = Buffer.from(expected, "hex");
    const receivedBuf = Buffer.from(parts.v1, "hex");
    return expectedBuf.length === receivedBuf.length && crypto.timingSafeEqual(expectedBuf, receivedBuf);
  } catch {
    return false;
  }
}

exports.createCheckoutSession = onRequest({ cors: true, region: "us-central1" }, async (req, res) => {
  return cors(req, res, async () => {
    if (req.method !== "POST") {
      return res.status(405).json({ error: "Method Not Allowed" });
    }

    try {
      const decodedToken = await verifyFirebaseAuth(req);
      const { userId: bodyUserId, userEmail: bodyEmail, planType } = req.body || {};

      if (bodyUserId && bodyUserId !== decodedToken.uid) {
        return res.status(403).json({ error: "No autorizado para operar sobre otro usuario." });
      }

      const userId = decodedToken.uid;
      const userEmail = decodedToken.email || bodyEmail;

      if (!userId || !userEmail) {
        return res.status(400).json({ error: "Faltan parámetros requeridos (userId, userEmail)" });
      }

      const client = getMercadoPagoClient();
      const preference = new Preference(client);

      const isAnnual = planType === "annual";
      const title = isAnnual
        ? "FinTrack Pro - Suscripción Anual (12 Meses)"
        : "FinTrack Pro - Suscripción Mensual";
      const unitPrice = isAnnual ? 32000 : 3900;
      const appUrl = process.env.APP_URL || "https://fintrack-finanzas.web.app";

      const preferenceData = {
        items: [
          {
            id: isAnnual ? "fintrack_pro_annual" : "fintrack_pro_monthly",
            title,
            description: "Acceso total e ilimitado a FinTrack Gestión Financiera Pro",
            quantity: 1,
            currency_id: "ARS",
            unit_price: unitPrice
          }
        ],
        payer: {
          email: userEmail
        },
        external_reference: userId,
        metadata: {
          userId,
          userEmail,
          planType: isAnnual ? "annual" : "monthly"
        },
        back_urls: {
          success: `${appUrl}/?payment=success&plan=${isAnnual ? "annual" : "monthly"}`,
          failure: `${appUrl}/?payment=failure`,
          pending: `${appUrl}/?payment=pending`
        },
        auto_return: "approved",
        statement_descriptor: "FINTRACK PRO"
      };

      const response = await preference.create({ body: preferenceData });

      return res.status(200).json({
        success: true,
        initPoint: response.init_point,
        sandboxInitPoint: response.sandbox_init_point,
        preferenceId: response.id
      });
    } catch (error) {
      console.error("Error al crear sesión de Mercado Pago:", error);
      const status = error.statusCode || 500;
      return res.status(status).json({
        error: status === 401 ? error.message : "Error interno al crear checkout",
        details: status === 401 ? undefined : error.message
      });
    }
  });
});

exports.mercadopagoWebhook = onRequest({ region: "us-central1" }, async (req, res) => {
  if (req.method !== "POST") {
    return res.status(200).send("OK");
  }

  try {
    const topic = req.query.topic || req.query.type || req.body?.type || req.body?.topic;
    const paymentId = req.query.id || req.query["data.id"] || req.body?.data?.id;

    if (!verifyMercadoPagoSignature(req, paymentId)) {
      console.warn("Webhook rechazado por firma inválida.");
      return res.status(401).send("Invalid signature");
    }

    if (topic === "payment" && paymentId) {
      const db = admin.firestore();
      const paymentLockRef = db.doc(`processedPayments/${String(paymentId)}`);
      const existingPayment = await paymentLockRef.get();
      if (existingPayment.exists) {
        return res.status(200).send("Already processed");
      }

      const client = getMercadoPagoClient();
      const payment = new Payment(client);
      const paymentData = await payment.get({ id: paymentId });

      if (paymentData && paymentData.status === "approved") {
        const userId = paymentData.external_reference || paymentData.metadata?.user_id;
        const planType = paymentData.metadata?.plan_type || "monthly";
        const expectedMinAmount = planType === "annual" ? 32000 : 3900;

        if (userId && Number(paymentData.transaction_amount || 0) >= expectedMinAmount) {
          const isAnnual = planType === "annual";
          const daysToAdd = isAnnual ? 365 : 30;
          const now = new Date();
          const nextBilling = new Date(now.getTime() + daysToAdd * 24 * 60 * 60 * 1000);

          const subDocRef = db.doc(`users/${userId}/config/subscription`);
          const auditRef = db.collection(`users/${userId}/auditLog`).doc();

          const batch = db.batch();
          batch.set(paymentLockRef, {
            userId,
            planType: isAnnual ? "annual" : "monthly",
            amount: paymentData.transaction_amount || 0,
            processedAt: admin.firestore.FieldValue.serverTimestamp()
          });
          batch.set(subDocRef, {
            status: "active",
            plan: isAnnual ? "pro_annual" : "pro_monthly",
            gateway: "mercadopago",
            paymentId: String(paymentId),
            lastPaymentDate: now.toISOString(),
            nextBillingDate: nextBilling.toISOString(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
          }, { merge: true });
          batch.set(auditRef, {
            action: "SUSCRIPCION_ACTIVADA",
            category: "PAGOS",
            details: `Suscripción Pro activada vía Mercado Pago (${isAnnual ? "Plan Anual" : "Plan Mensual"})`,
            monto: paymentData.transaction_amount || 0,
            moneda: "ARS",
            paymentId: String(paymentId),
            timestamp: admin.firestore.FieldValue.serverTimestamp()
          });
          await batch.commit();
        }
      }
    }

    return res.status(200).send("OK");
  } catch (error) {
    console.error("Error al procesar webhook de Mercado Pago:", error);
    return res.status(200).send("OK");
  }
});

exports.cancelSubscription = onRequest({ cors: true, region: "us-central1" }, async (req, res) => {
  return cors(req, res, async () => {
    if (req.method !== "POST") {
      return res.status(405).json({ error: "Method Not Allowed" });
    }

    try {
      const decodedToken = await verifyFirebaseAuth(req);
      const bodyUserId = req.body?.userId;
      if (bodyUserId && bodyUserId !== decodedToken.uid) {
        return res.status(403).json({ error: "No autorizado para cancelar la suscripción de otro usuario." });
      }

      const userId = decodedToken.uid;
      const db = admin.firestore();
      const subDocRef = db.doc(`users/${userId}/config/subscription`);
      const auditRef = db.collection(`users/${userId}/auditLog`).doc();

      const batch = db.batch();
      batch.set(subDocRef, {
        autoRenew: false,
        cancelAtPeriodEnd: true,
        autoRenewCancelled: true,
        cancelledAt: new Date().toISOString(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      batch.set(auditRef, {
        action: "CANCELAR_RENOVACION",
        category: "PAGOS",
        details: "El usuario solicitó la no renovación de su suscripción Pro",
        timestamp: admin.firestore.FieldValue.serverTimestamp()
      });
      await batch.commit();

      return res.status(200).json({
        success: true,
        message: "Renovación automática cancelada. Tu acceso Pro continuará hasta el fin de tu ciclo."
      });
    } catch (error) {
      console.error("Error al cancelar renovación:", error);
      const status = error.statusCode || 500;
      return res.status(status).json({
        error: status === 401 ? error.message : "Error interno al cancelar",
        details: status === 401 ? undefined : error.message
      });
    }
  });
});
