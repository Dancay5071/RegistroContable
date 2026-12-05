<div align="center">
  <img src="public/fintrack-icon.svg" alt="Logo de FinTrack" width="56" height="56" />
  <h1>FinTrack — Plataforma de Gestión Financiera Personal y SaaS</h1>
  <p>
    <strong>Progressive Web App (PWA)</strong> para control patrimonial, presupuestos, ahorros multimoneda, calendario de vencimientos y analítica financiera en tiempo real.
  </p>
  <p>
    <a href="https://fintrack-finanzas.web.app"><strong>Abrir aplicación en producción</strong></a>
  </p>
</div>

> Construida sobre **React 19**, **Vite 8**, **Bootstrap 5.3**, **Chart.js 4**, **Firebase 10** (Firestore en tiempo real, Authentication, Hosting & Cloud Functions v2), cifrado local **Web Crypto AES-GCM 256-bit**, exportación dimensional a **Power BI / Excel** y pasarela **Mercado Pago Checkout Pro**.

---

## Tabla de contenidos

- [Tecnologías principales](#tecnologías-principales)
- [Módulos y funcionalidades](#módulos-y-funcionalidades)
- [Atajos de teclado y accesibilidad (WCAG 2.1 AA)](#atajos-de-teclado-y-accesibilidad-wcag-21-aa)
- [Instalación y ejecución local](#instalación-y-ejecución-local)
- [Variables de entorno](#variables-de-entorno)
- [Pruebas de auditoría y compilación](#pruebas-de-auditoría-y-compilación)
- [Despliegue en Firebase y CI/CD](#despliegue-en-firebase-y-cicd)
- [Estructura del repositorio](#estructura-del-repositorio)
- [Principios de diseño e identidad visual](#principios-de-diseño-e-identidad-visual)
- [Licencia](#licencia)

---

## Tecnologías principales

- **Frontend core:** React 19 + React Router 7 (SPA con `React.lazy`, `Suspense` y carga diferida de rutas).
- **Bundler y code-splitting:** Vite 8 con Rollup manual chunks (`vendor-react`, `firebase`, `charts`).
- **Estilos y UX/UI:** Bootstrap 5.3 + Bootstrap Icons 1.13 + CSS Custom Properties para 5 temas completos y responsive mobile-first.
- **Visualización de datos:** Chart.js 4 (gráficos de donas por categoría de gasto y barras comparativas mensuales).
- **Backend y persistencia:** Firebase 10 (`onSnapshot` en Firestore, reglas estrictas en `firestore.rules`, Authentication con Google OAuth y Email/Password).
- **Serverless backend:** Firebase Cloud Functions v2 (Node.js 20, `firebase-admin`, `mercadopago` SDK v2, validación de tokens Firebase Auth y firma HMAC de webhooks).
- **Seguridad y cifrado cliente:** Web Crypto API (`PBKDF2` con 100.000 iteraciones + `AES-GCM` de 256 bits) y verificación de integridad `SHA-256`.
- **PWA:** Web App Manifest (`public/manifest.json`) instalable en Android, iOS, Windows y macOS.

---

## Módulos y funcionalidades

### 1. Dashboard financiero y KPIs en tiempo real
- **Balance neto e integridad contable (`src/utils/ledger.js`):** Aritmética decimal precisa en centavos (sin errores de coma flotante IEEE-754) para calcular `Ingresos - Gastos + Resto acumulado`, movimientos pendientes y saldos globales.
- **Resumen analítico:** Gráficos de torta por categoría (`ExpenseCategoryChart`) y evolución mensual ingresos/gastos/ahorros (`MonthlyComparisonChart`), con selector de pestañas en móviles y resumen anual en matriz de 12 meses (`Resumen.jsx`).
- **Botón flotante y navegación móvil:** Acceso rápido (`FloatingActionButton.jsx`) en escritorio, barra inferior fija (`MobileBottomNav.jsx`) en móvil y selector táctil horizontal de categorías (`CategoryChipSelector.jsx`).

### 2. Sistema multimoneda y dólar en vivo (10 divisas)
- **Moneda principal configurable (`CurrencyModal` + `CurrencyContext`):** Soporte para **10 monedas** organizadas por región:
  - **LATAM:** `ARS` ($), `BRL` (R$), `MXN` (Mex$), `CLP` (CLP$), `COP` (COL$), `PEN` (S/), `UYU` ($U).
  - **Global / Cripto:** `USD` (US$), `EUR` (€), `USDT` (₮).
- **Cotizaciones en vivo (`dolarService.js` + `useDolar.js`):** Píldora reactiva en el `Navbar` para alternar/comparar cotizaciones (**Dólar Blue**, **Oficial**, **MEP** y equivalencias LATAM/EUR), tabla comparativa respecto a 1 USD y calculadora rápida integrada.
- **Ahorros con impacto en saldo (`afectaSaldo`):** Permite aportar o extraer en distintas monedas convirtiendo automáticamente el equivalente exacto respecto al **Saldo Disponible** en la moneda de cuenta.

### 3. Calendario financiero y control de vencimientos
- **Calendario mensual interactivo (`Calendario.jsx`):** Vista día a día de ingresos, gastos y fechas de vencimiento con panel de detalle lateral.
- **Semáforo de alertas (`VencimientosContext` + `VencimientosModal`):** Insignia con contador en tiempo real en el `Navbar`:
  - **Vencido:** Compromisos con fecha límite superada.
  - **Por vencer:** Pagos dentro de los próximos 7 días.
  - **Al día:** Confirmación visual cuando no hay deudas próximas.
- **Liquidación en 1 clic:** Marcar un gasto pendiente como pagado actualiza el flujo de efectivo y registra el evento en auditoría.

### 4. Power BI y Excel Analytics Hub (`PowerBiExportModal.jsx`)
- **Dataset plano unificado (CSV):** Exportación UTF-8 con BOM y selector de delimitador regional (`;` Español/Argentina o `,` Inglés/USA) con 23 atributos listos para Excel o Power BI.
- **Modelo dimensional Estrella (Star Schema):** Descarga individual o en paquete de `Fact_Transacciones.csv`, `Dim_Categorias.csv` y `Dim_Tiempo.csv`.
- **Kit DAX y Power Query M:** 8 medidas DAX listas para copiar por categoría, script Power Query M parametrizado para tipado automático y guía paso a paso en 3 pasos.
- **Reportes de impresión/PDF:** Reglas `@media print` limpias desde `ConsultarGasto`, `ConsultarIngreso` y `Resumen`.

### 5. Seguridad, auditoría contable y respaldos cifrados
- **Modo Privacidad (`Alt + P`) y Tab Shield:** Desenfoca al instante importes y saldos; *Tab Shield* oculta valores automáticamente al cambiar de pestaña o minimizar el navegador.
- **Bloqueo de pantalla (`ScreenLockModal.jsx`):** Protección de terminal tras inactividad con PIN rápido de 4 dígitos o contraseña de sesión.
- **Respaldos JSON cifrados (`cryptoService.js` + `backupService.js`):** Exportación e importación de copia de seguridad completa con cifrado opcional `PBKDF2 + AES-GCM 256-bit`, checksum de integridad y herramienta de **auditoría y reconciliación contable**.
- **Bitácora de actividad (`auditService.js`):** Historial filtrable por categoría (*Seguridad*, *Gastos*, *Ingresos*, *Ahorros*, *Respaldos*).
- **Confirmación de alto impacto (`SecurityConfirmModal.jsx`):** Diálogos previos antes de eliminar movimientos o aplicar acciones sensibles.

### 6. Sistema SaaS, Mercado Pago, anuncios y panel administrador
- **Prueba gratuita de 60 días y Plan Gratuito con anuncios:** Acceso completo durante 60 días; luego continúa operativo con avisos no intrusivos (`SponsorBanner` y `SponsorAdModal` periódico) o actualización a **FinTrack Pro** sin publicidad y con acceso al Hub de Power BI.
- **Planes Pro flexibles:** **Plan Mensual** (`$3.900 ARS`) y **Plan Anual** (`$32.000 ARS`, `-32% OFF`) mediante **Mercado Pago Checkout Pro** (`createCheckoutSession`, `mercadopagoWebhook` y `cancelSubscription`).
- **Administración interna (`BillingAdminPanel` & `AffiliateAdminPanel`):** Panel restringido por UID/email propietario para configurar links de cobro, datos de soporte, aprobar solicitudes manuales y gestionar enlaces de referidos verificados (`sponsorshipService.js`).

### 7. Personalización, temas y modo demo
- **5 temas completos (`ThemeContext.jsx`):** **Clásica Pastel**, **Mint**, **Ocean**, **Lavender** y **Modo Oscuro (`[data-theme="dark"]`)** con variables CSS consistentes en tarjetas, tablas, inputs, badges, modales y gráficos.
- **Fondos personalizables (`CustomizeModal.jsx`):** Degradados *Mesh* o imagen propia comprimida en el cliente mediante Canvas HTML5.
- **Modo Demo interactivo (`demoData.js`):** Prueba inmediata sin registro con datos precargados y simulador de planes en `localStorage`.

---

## Atajos de teclado y accesibilidad (WCAG 2.1 AA)

- **Landmarks y salto directo:** Enlace `.skip-link` (*Saltar al contenido principal* -> `#main-content`), `<nav>` desktop/móvil y `<footer>`.
- **Foco y movimiento reducido:** Contorno `:focus-visible` de `3px` de alto contraste y soporte completo para `@media (prefers-reduced-motion: reduce)`.
- **Trampa de foco (`useFocusTrap.js`):** Atrapamiento de `Tab`/`Shift+Tab`, soporte `Escape` y retorno automático de foco al elemento disparador en los **14 modales** (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`), incluido `ScreenLockModal` y los modales de edición inline.
- **Formularios y ARIA completos:** Asociación `htmlFor`/`id` en campos de formulario, `aria-invalid`/`aria-describedby` en errores, `aria-live="polite"`/`role="status"` en notificaciones toast, `role="tablist"`/`role="tab"`/`role="tabpanel"` en pestañas, `aria-pressed` en selectores de tema/chips y `role="img"` con resumen numérico dinámico en gráficos `<canvas>`.
- **Navegación espacial por flechas (`useArrowNavigation.js`):** Recorrido con `↑`, `↓`, `←`, `→` en `Navbar`, pestañas y campos de modales, tablas de movimientos y celdas del `Calendario`, respetando la edición natural dentro de inputs de texto.
- **Atajos globales:**
  - `Alt + N`: Nuevo movimiento rápido.
  - `Alt + V`: Modal de vencimientos.
  - `Alt + H` / `Alt + C` / `Alt + R`: Inicio, Calendario o Resumen anual.
  - `Alt + G` / `Alt + I` / `Alt + A`: Consultar Gastos, Ingresos o Ahorros.
  - `Alt + P`: Activar/desactivar Modo Privacidad.
  - `Escape`: Cerrar modal o menú activo.

---

## Instalación y ejecución local

**Requisitos:** Node.js 20+ y npm.

```bash
# 1. Instalar dependencias del frontend
npm install

# 2. Copiar plantilla de variables de entorno y completar credenciales
cp .env.example .env

# 3. Iniciar servidor de desarrollo (puerto 3000)
npm run dev
```

*(En Windows PowerShell, si la política de ejecución restringe `npm.ps1`, usar `npm.cmd`.)*

Si también vas a ejecutar o desplegar Cloud Functions:

```bash
cd functions
npm install
cp .env.example .env
```

---

## Variables de entorno

### Frontend (`.env` en la raíz, basado en [`.env.example`](.env.example))

| Variable | Descripción |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | API Key pública del proyecto Firebase Web |
| `VITE_FIREBASE_AUTH_DOMAIN` | Dominio de Auth (`*.firebaseapp.com`) |
| `VITE_FIREBASE_PROJECT_ID` | ID del proyecto Firebase |
| `VITE_FIREBASE_STORAGE_BUCKET` | Bucket de almacenamiento Firebase |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Sender ID de Firebase |
| `VITE_FIREBASE_APP_ID` | App ID de Firebase Web |
| `VITE_MP_LINK_MONTHLY` | *(Opcional)* Link fallback de pago mensual Mercado Pago |
| `VITE_MP_LINK_ANNUAL` | *(Opcional)* Link fallback de pago anual Mercado Pago |
| `VITE_ADMIN_WHATSAPP` | *(Opcional)* Teléfono de soporte/facturación |
| `VITE_ADMIN_EMAIL` | *(Opcional)* Correo del propietario/admin |
| `VITE_REF_*` | *(Opcional)* Enlaces de referidos (`MERCADOPAGO`, `LEMON`, `BELO`, `UALA`, `NARANJAX`, `BROKER`) |

### Backend Cloud Functions (`functions/.env`, basado en [`functions/.env.example`](functions/.env.example))

| Variable | Descripción |
| --- | --- |
| `MERCADOPAGO_ACCESS_TOKEN` | Access Token privado de Mercado Pago |
| `MERCADOPAGO_WEBHOOK_SECRET` | Clave secreta para validar firma HMAC de notificaciones webhook |
| `APP_URL` | URL pública de retorno post-checkout (`https://fintrack-finanzas.web.app`) |

---

## Pruebas de auditoría y compilación

```bash
# Ejecutar suite de auditoría contable, seguridad y validaciones (140 checks)
npm run test:audit

# Compilar artefactos optimizados para producción en dist/
npm run build

# Previsualizar el build de producción localmente
npm run preview
```

---

## Despliegue en Firebase y CI/CD

El proyecto cuenta con configuración completa en [`firebase.json`](firebase.json) (headers de seguridad `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` y rewrite SPA), reglas en [`firestore.rules`](firestore.rules) y workflows de GitHub Actions en `.github/workflows/` para previews de Pull Requests y despliegue automático a Firebase Hosting.

```bash
# Despliegue manual completo (Hosting, Firestore Rules y Cloud Functions)
firebase deploy
```

---

## Estructura del repositorio

```text
RegistroContable/
├── .github/workflows/                 # CI/CD automático para Firebase Hosting
├── dist/                              # Artefactos compilados de producción
├── functions/                         # Cloud Functions v2 (Node.js 20)
│   ├── .env.example                   # Plantilla de credenciales de Mercado Pago
│   ├── index.js                       # createCheckoutSession, mercadopagoWebhook, cancelSubscription
│   └── package.json                   # Dependencias serverless
├── public/
│   ├── fintrack-icon.svg              # Isotipo vectorial oficial
│   └── manifest.json                  # Manifiesto PWA
├── scripts/
│   ├── auditTests.js                  # Suite de 140 pruebas de integridad, ledger y seguridad
│   └── loader.mjs                     # Loader ESM personalizado para pruebas Node
├── src/
│   ├── components/
│   │   ├── charts/
│   │   │   ├── ExpenseCategoryChart.jsx
│   │   │   └── MonthlyComparisonChart.jsx
│   │   ├── AffiliateAdminPanel.jsx    # Gestión de enlaces de referidos verificados
│   │   ├── BillingAdminPanel.jsx      # Administración de cobros, links y solicitudes
│   │   ├── CategoryChipSelector.jsx   # Selector táctil de categorías
│   │   ├── CurrencyModal.jsx          # Moneda principal (10 divisas) y comparativa USD
│   │   ├── CustomizeModal.jsx         # Paletas, modo oscuro y fondos
│   │   ├── FinTrackLogo.jsx           # Logotipo vectorial
│   │   ├── FloatingActionButton.jsx   # Acción rápida flotante desktop
│   │   ├── Footer.jsx                 # Pie de página accesible
│   │   ├── Loader.jsx                 # Spinners e indicadores de carga
│   │   ├── LoginModal.jsx             # Google OAuth, Email/Password y Modo Demo
│   │   ├── MobileBottomNav.jsx        # Navegación inferior fija en móviles
│   │   ├── MonthYearSelect.jsx        # Selectores accesibles de mes y año
│   │   ├── Navbar.jsx                 # Barra superior, dólar en vivo, alertas y perfil
│   │   ├── PowerBiExportModal.jsx     # CSV plano, Star Schema, DAX y Power Query M
│   │   ├── QuickMovementModal.jsx     # Modal rápido para gastos, ingresos y ahorros
│   │   ├── ScreenLockModal.jsx        # Bloqueo por inactividad con PIN/contraseña
│   │   ├── SecurityAuditModal.jsx     # Respaldos AES-256, reconciliación y bitácora
│   │   ├── SecurityConfirmModal.jsx   # Confirmaciones críticas de seguridad
│   │   ├── SponsorAdModal.jsx         # Aviso patrocinado periódico post-trial
│   │   ├── SponsorBanner.jsx          # Banner integrado en vistas gratuitas
│   │   ├── SubscriptionModal.jsx      # Planes Pro, estado de prueba y Checkout Pro
│   │   └── VencimientosModal.jsx      # Control y pago de vencimientos
│   ├── context/
│   │   ├── AuthContext.jsx
│   │   ├── BalanceContext.jsx
│   │   ├── CurrencyContext.jsx
│   │   ├── PowerBiExportContext.jsx
│   │   ├── PrivacyContext.jsx
│   │   ├── QuickMovementContext.jsx
│   │   ├── SecurityContext.jsx
│   │   ├── SubscriptionContext.jsx
│   │   ├── ThemeContext.jsx
│   │   ├── ToastContext.jsx
│   │   └── VencimientosContext.jsx
│   ├── hooks/
│   │   ├── useArrowNavigation.js
│   │   ├── useDolar.js
│   │   └── useFocusTrap.js
│   ├── pages/
│   │   ├── Ahorro.jsx
│   │   ├── Calendario.jsx
│   │   ├── ConsultarGasto.jsx
│   │   ├── ConsultarIngreso.jsx
│   │   ├── Home.jsx
│   │   ├── NuevoGasto.jsx
│   │   ├── NuevoIngreso.jsx
│   │   └── Resumen.jsx
│   ├── services/
│   │   ├── auditService.js
│   │   ├── backupService.js
│   │   ├── cryptoService.js
│   │   ├── dbService.js
│   │   ├── demoData.js
│   │   ├── dolarService.js
│   │   ├── firebase.js
│   │   ├── sponsorshipService.js
│   │   └── subscriptionService.js
│   ├── utils/
│   │   ├── categories.js
│   │   ├── exportUtils.js
│   │   ├── formatters.js
│   │   ├── ledger.js
│   │   └── powerBiExport.js
│   ├── App.css
│   ├── App.jsx
│   └── main.jsx
├── .env.example
├── .firebaserc
├── firebase.json
├── firestore.rules
├── index.html
├── package.json
└── vite.config.js
```

---

## Principios de diseño e identidad visual

1. **Numerales tabulares (`tnum`):** Alineación decimal exacta en balances, tablas y KPIs mediante `.tabular-nums`.
2. **Iconografía vectorial coherente:** Uso uniforme de Bootstrap Icons con atributos `aria-hidden="true"` cuando acompañan texto visible.
3. **Contraste y 5 temas consistentes:** Paletas Pastel, Mint, Ocean, Lavender y Oscuro con variables dedicadas para inputs, bordes, alertas y badges (contraste ≥ 4.5:1).
4. **Diseño adaptable Mobile-First:** Controles táctiles accesibles, navegación inferior móvil, tarjetas optimizadas para pantallas pequeñas y soporte `@media print`.

---

## Licencia

Este proyecto fue desarrollado bajo estándares de código limpio y arquitectura escalable. Todos los derechos reservados.
