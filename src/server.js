require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const fs = require('fs');
const path = require('path');
const logger = require('./utils/logger');
const deploymentRoutes = require('./routes/deployment');
const testDeploymentRoutes = require('./routes/testDeployment');
const domainRoutes = require('./routes/domain');
const statusRoutes = require('./routes/status');
const MonitoringService = require('./services/monitoringService');

const app = express();
const PORT = process.env.PORT || 3000;

// Ensure logs directory exists
const logsDir = path.join(__dirname, '../logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

// Initialize monitoring service
const monitoringService = new MonitoringService();

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

app.use('/api/deploy', deploymentRoutes);
app.use('/api/test-deploy', testDeploymentRoutes);
app.use('/api/domain', domainRoutes);
app.use('/api/status', statusRoutes);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use((err, req, res, next) => {
  logger.error('Unhandled error:', err);
  res.status(500).json({ 
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong'
  });
});

app.listen(PORT, async () => {
  logger.info(`Mini PaaS server running on port ${PORT}`);
  
  try {
    await monitoringService.initialize();
    logger.info('Monitoring service initialized');
  } catch (error) {
    logger.error('Failed to initialize monitoring service:', error);
  }
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  monitoringService.stop();
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('SIGINT received, shutting down gracefully');
  monitoringService.stop();
  process.exit(0);
});

module.exports = app;