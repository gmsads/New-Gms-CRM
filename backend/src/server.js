const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');

const envFile = process.env.NODE_ENV === 'production' ? '.env.production' : '.env.development';
const envPath = path.resolve(__dirname, '..', envFile);

if (fs.existsSync(envPath)) {
  console.log(`[Config] Loading environment from ${envFile}`);
  dotenv.config({ path: envPath });
} else {
  // Fallback to default .env for backwards compatibility
  dotenv.config();
}

const mongoose = require('mongoose');
mongoose.plugin(require('./core/plugins/softDelete.plugin'));
const app       = process.env.GMS_RAILWAY_STAGING === '1' ? require('./railway-staging-app') : require('./app');
const connectDB = require('./config/db');

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  // 1. Connect to MongoDB first
  await connectDB();

  // 1b. Run Enterprise Migrations
  const migrationService = require('./services/migration.service');
  await migrationService.runMigrations();

  // 2. Then start HTTP server
  const server = app.listen(PORT, () => {
    console.log(`✅ Server running in ${process.env.NODE_ENV} mode on port ${PORT}`);
    console.log(`   API: http://localhost:${PORT}/api`);
  });

  // 3. Initialize Socket.IO
  const socketManager = require('./socket/socketManager');
  const io = socketManager.initSocket(server);
  
  // Inject socket instance into NotificationWorkflowService
  const notificationWorkflow = require('./services/workflows/notificationWorkflow.service');
  notificationWorkflow.setSocketIo(io);

  // Do not start outbound communication, lead intake or outbox workers in isolated staging.
  let eccStatus = 'disabled (staging)';
  if (process.env.GMS_STAGING !== '1') {
    // 4. Initialize Enterprise Communication Center Workers
    eccStatus = 'enabled';
    try {
      const { startEventBusWorker } = require('./services/workers/eventBusWorker');
      const { startCommunicationWorker } = require('./services/workers/communicationWorker');
      startEventBusWorker();
      startCommunicationWorker();
      require('./domains/whatsapp/autoReply.service').start();
    } catch (workerErr) {
      eccStatus = 'disabled';
    }
  
    // On its own, so trouble in a worker above cannot stop enquiries from being picked up.
    try { require('./domains/integration/leadIntake.service').start(); } catch (err) { console.error('[Lead sources] Did not start:', err.message); }
    try { require('./domains/integration/outbox.service').start(); } catch (err) { console.error('[Integrations] Did not start:', err.message); }
  }

  // The isolated, opt-in Vistara test worker has independent fail-closed guards.
  // Never start the normal production integration/ECC workers in staging.
  if (process.env.GMS_STAGING === '1' && process.env.GMS_VISTARA_ENABLED === '1') {
    try { require('./domains/integration/stagingVistara.service').start(); }
    catch { console.error('[Staging Vistara] Worker not started.'); }
  }

  // 5. Output Clean Startup Summary
  const cacheFactory = require('./services/cache/cacheFactory');
  const queueFactory = require('./services/queues/queueFactory');
  
  console.log('\n====================================');
  console.log('GMS CRM');
  console.log(`Environment : ${process.env.NODE_ENV || 'development'}`);
  console.log(`Cache       : ${cacheFactory._getProviderInfo()}`);
  console.log(`Queue       : ${queueFactory._getProviderInfo()}`);
  console.log(`Mongo       : connected`);
  console.log(`ECC         : ${eccStatus}`);
  console.log(`Redis       : ${cacheFactory._getProviderInfo() === 'redis' ? 'enabled' : 'disabled'}`);
  console.log('====================================\n');

  // File storage check (R2 only): logs whether uploads will work.
  require('./utils/objectStorage').checkBucket();

  // Handle port already in use
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`❌ Port ${PORT} is already in use!`);
      console.error(`   Kill the old process or change PORT in .env.development`);
      process.exit(1);
    } else {
      console.error('Server error:', err.message);
      process.exit(1);
    }
  });
};

startServer();
