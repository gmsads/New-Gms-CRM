const express = require('express');
const cors    = require('cors'); // refreshed

const app = express();

// Behind nginx (docker-compose): trust the first proxy so req.ip is the real client,
// otherwise every user shares nginx's IP and rate limits apply to the whole company.
app.set('trust proxy', 1);

// ── CORS ──────────────────────────────────────────────────────────────────────
const envOrigins = process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean) : [];
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:3000',
  'https://crm.globalmarketingsolutions.in',
  ...envOrigins
];

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (Postman, curl, server-to-server)
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    // Other sites get no CORS headers, so the browser blocks them (a clean refusal, not a 500).
    callback(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
}));

// Preflight (OPTIONS) requests are answered by the cors() middleware above, using the same allow-list.

app.use(express.json({
  limit: '50mb',
  // Keep the raw bytes for webhook signature verification (X-Hub-Signature-256)
  verify: (req, res, buf) => { if (req.originalUrl.startsWith('/api/webhooks')) req.rawBody = buf; },
}));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Strip Mongo operators ($ne, $gt, $where...) and prototype keys from every JSON/form body.
app.use(require('./api/middlewares/sanitize').sanitizeBody);

// Security Middlewares
try {
  const helmet = require('helmet');
  const mongoSanitize = require('express-mongo-sanitize');
  const xss = require('xss-clean');
  app.use(helmet({ crossOriginResourcePolicy: false }));
  // app.use(mongoSanitize());
  // app.use(xss()); // Disabled: Causes "Cannot set property query" crash on newer Express versions
} catch (e) {
  console.error('[SECURITY] Missing security packages. Run npm install helmet express-mongo-sanitize xss-clean');
}


const { globalLimiter } = require('./api/middlewares/rateLimiter');
const healthController = require('./api/controllers/health.controller');
const logger = require('./utils/logger');
const safeUrl = require('./utils/safeUrl');

// Global Rate Limiting
app.use(globalLimiter);

const path = require('path');

// Request logging middleware
app.use((req, res, next) => {
  logger.info(`${req.method} ${safeUrl(req)}`);
  next();
});

// Serve static files (like uploaded brochures)
// Uploaded files are user content: never let one run script on this origin.
// SVG/HTML/XML get a sandboxing CSP; everything else keeps helmet's CSP and nosniff.
// Files shipped with the app come from public/uploads; with STORAGE_PROVIDER=R2, everything
// else is read from the R2 bucket (see utils/objectStorage.js).
const fileStore = require('./utils/objectStorage');
const uploadsStatic = express.static(fileStore.PUBLIC_UPLOADS, {
  dotfiles: 'deny',
  setHeaders: (res, filePath) => fileStore.setSafeHeaders(res, filePath),
});
app.use(['/uploads', '/api/uploads'], fileStore.closePrivate); // call recordings are never public
app.use('/uploads', uploadsStatic, fileStore.serveFromBucket);
app.use('/api/uploads', uploadsStatic, fileStore.serveFromBucket);

// The "this call is recorded" message, which Exotel plays to both sides.
app.get('/api/audio/call-recorded.wav', (req, res) => res.sendFile(path.join(__dirname, '../assets/call-recorded.wav'), { maxAge: '1d' }));

// ── Health check ────────────────────────────────────────────────────────────
app.get('/', (req, res) => res.json({ status: 'GMS CRM API running', time: new Date() }));
app.get('/health', healthController.checkHealth);

// ── Auth (no extra deps) ─────────────────────────────────────────────────────
try {
  const authRoutes = require('./api/routes/auth.routes');
  app.use('/api/auth', authRoutes);
  console.log('[ROUTES] ✅ auth');
} catch (e) { console.error('[ROUTES] ❌ auth:', e.message); }

try {
  const permRoutes = require('./api/routes/permission.routes');
  app.use('/api/permissions', permRoutes);
  console.log('[ROUTES] ✅ permissions');
} catch (e) { console.error('[ROUTES] ❌ permissions:', e.message); }

try {
  const integrationRoutes = require('./api/routes/integration.routes');
  app.use('/api/integrations', integrationRoutes);
  console.log('[ROUTES] ✅ integrations');
} catch (e) { console.error('[ROUTES] ❌ integrations:', e.message); }

// ── Core modules ─────────────────────────────────────────────────────────────
const coreRoutes = [
  ['/api/clients',   './api/routes/client.routes'],
  ['/api/campaigns', './api/routes/campaign.routes'],
  ['/api/tasks',     './api/routes/task.routes'],
  ['/api/targets',   './api/routes/target.routes'],
  ['/api/reports/daily-work', './api/routes/dailyWork.routes'],
];
for (const [path, mod] of coreRoutes) {
  try { 
    const router = require(mod);
    app.use(path, router); 
    console.log(`[ROUTES] ✅ ${path}`); 
  }
  catch (e) { console.error(`[ROUTES] ❌ ${path}:`, e.message); }
}

// Queue Monitoring Dashboard (Admin Only)
const { serverAdapter } = require('./services/queues/queueManager');
if (serverAdapter) {
  const { protect, authorize } = require('./guards/auth.guard');
  app.use('/api/admin/queues', protect, authorize('ADMIN'), serverAdapter.getRouter());
}

const hrRoutesList = [
  ['/api/employees',  './api/routes/employee.routes'],
  ['/api/approvals',  './api/routes/approval.routes'],
  ['/api/attendance', './api/routes/attendance.routes'],
  ['/api/leaves',     './api/routes/leave.routes'],
  ['/api/audit-logs', './api/routes/audit.routes'],
  ['/api/activities', './api/routes/activity.routes'],
  ['/api/hr-recruitment', './api/routes/hrRecruitment.routes'],
  ['/api/hr-compensation', './api/routes/hrCompensation.routes'],
  ['/api/hr-documents', './api/routes/hrDocument.routes'],
  ['/api/hr-dashboard', './api/routes/hrDashboard.routes'],
  ['/api/hr-training', './api/routes/hrTraining.routes'],
  ['/api/hr-exit', './api/routes/hrExit.routes'],
  ['/api/company-assets', './api/routes/companyAsset.routes'],
  ['/api/performance', './api/routes/performance.routes'],
  ['/api/teams', './api/routes/team.routes'],
  ['/api/settings', './api/routes/settings.routes'],
];
for (const [path, mod] of hrRoutesList) {
  try { 
    const router = require(mod);
    app.use(path, router); 
    console.log(`[ROUTES] ✅ ${path}`); 
  }
  catch (e) { console.error(`[ROUTES] ❌ ${path}:`, e.message); }
}

// ── Sales Module ─────────────────────────────────────────────────────────────
const salesRoutes = [
  ['/api/prospects',  './api/routes/prospect.routes'],
  ['/api/quotations', './api/routes/quotation.routes'],
  ['/api/followups',  './api/routes/followup.routes'],
  ['/api/appointments', './api/routes/appointment.routes'],
  ['/api/brochures',  './api/routes/brochure.routes'],
  ['/api/products',   './api/routes/product.routes'],
];
for (const [path, mod] of salesRoutes) {
  try { 
    const router = require(mod);
    app.use(path, router); 
    console.log(`[ROUTES] ✅ ${path}`); 
  }
  catch (e) { console.error(`[ROUTES] ❌ ${path}:`, e.message); }
}

// Helper to load individual modules
const mountModule = (routePath, modulePath) => {
  try { 
    const router = require(modulePath);
    app.use(routePath, router);
    console.log(`[ROUTES] ✅ ${routePath}`); 
  }
  catch (e) { console.error(`[ROUTES] ❌ ${routePath}:`, e.message); }
};

// ── Field Module ─────────────────────────────────────────────────────────────
mountModule('/api/visits', './api/routes/visit.routes');

// ── Sales Execution Module ────────────────────────────────────────────────────
mountModule('/api/orders', './api/routes/order.routes');
mountModule('/api/invoices', './api/routes/invoice.routes');
mountModule('/api/payments', './api/routes/payment.routes');
mountModule('/api/finance-review', './api/routes/financeReview.routes');
mountModule('/api/client-approvals', './api/routes/clientApproval.routes');
mountModule('/api/analytics', './api/routes/analytics.routes');

// ── Operations Module ─────────────────────────────────────────────────────────
mountModule('/api/vendors', './api/routes/vendor.routes');
mountModule('/api/vendor-approvals', './api/routes/vendorApproval.routes');
mountModule('/api/employee-removals', './api/routes/employeeRemoval.routes');
mountModule('/api/promotions', './api/routes/promotion.routes');
mountModule('/api/team-work', './api/routes/teamWork.routes');
mountModule('/api/bank-accounts', './api/routes/bankAccount.routes');
mountModule('/api/cash-book', './api/routes/cashBook.routes');
mountModule('/api/payroll', './api/routes/payroll.routes');
mountModule('/api/handover', './api/routes/handover.routes');
mountModule('/api/pincode', './api/routes/pincode.routes');

mountModule('/api/design', './api/routes/design.routes');
mountModule('/api/production', './api/routes/production.routes');

// ── Service / Field Operations Module ──────────────────────────────────────────
mountModule('/api/service', './api/routes/service.routes');
mountModule('/api/labour', './api/routes/labour.routes');
mountModule('/api/vehicles', './api/routes/vehicle.routes');

// ── Enterprise Lead Management & Tele Sales Module ──────────────────────────────
mountModule('/api/telecrm', './domains/telecrm/routes/telecrm.routes');

// ── Enterprise Communication Center Webhooks ──────────────────────────────────
mountModule('/api/webhooks/leads', './api/routes/leadWebhook.routes');
mountModule('/api/phone-calls', './api/routes/phoneCall.routes');
mountModule('/api/webhooks/apps', './api/routes/appWebhook.routes');
mountModule('/api/webhooks', './api/routes/notificationWebhook.routes');
mountModule('/api/whatsapp', './api/routes/whatsapp.routes');
mountModule('/api/client-updates', './api/routes/clientUpdates.routes');
mountModule('/api/inbox', './api/routes/inbox.routes');
mountModule('/api/communications', './api/routes/communicationChannel.routes');
mountModule('/api/documents', './api/routes/documentSend.routes');
mountModule('/api/public', './api/routes/publicDocument.routes');

// ── Enterprise Workforce Intelligence & Timeline Engine ───────────────────────
mountModule('/api/timeline', './api/routes/timeline.routes');
mountModule('/api/notifications', './api/routes/notification.routes');
mountModule('/api/issues', './api/routes/issue.routes');
mountModule('/api/branches', './api/routes/branch.routes');

// ── 404 catch ────────────────────────────────────────────────────────────────
app.use((req, res) => res.status(404).json({ message: `Route ${req.method} ${req.path} not found` }));

// ── Global error handler ─────────────────────────────────────────────────────
const errorHandler = require('./api/middlewares/error.middleware');
app.use(errorHandler);

module.exports = app;
