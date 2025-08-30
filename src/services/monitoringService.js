const cron = require('node-cron');
const DeploymentService = require('./deploymentService');
const logger = require('../utils/logger');

class MonitoringService {
  constructor() {
    this.deploymentService = new DeploymentService();
    this.healthCheckInterval = '*/5 * * * *'; // Every 5 minutes
    this.isInitialized = false;
  }

  async initialize() {
    if (this.isInitialized) {
      logger.warn('Monitoring service already initialized');
      return;
    }

    this.startHealthChecks();
    this.startLogCleanup();
    this.isInitialized = true;
    
    logger.info('Monitoring service initialized');
  }

  startHealthChecks() {
    cron.schedule(this.healthCheckInterval, async () => {
      try {
        await this.performHealthCheck();
      } catch (error) {
        logger.error('Health check failed:', error);
      }
    });

    logger.info('Health check monitoring started');
  }

  async performHealthCheck() {
    try {
      const result = await this.deploymentService.executeSSHCommand('pm2 jlist');
      const processes = JSON.parse(result.stdout || '[]');

      for (const proc of processes) {
        const domain = proc.name;
        const status = proc.pm2_env.status;

        if (status === 'errored' || status === 'stopped') {
          logger.warn(`Application ${domain} is ${status}. Attempting restart...`);
          
          try {
            await this.deploymentService.restartDeployment(domain);
            logger.info(`Successfully restarted ${domain}`);
          } catch (restartError) {
            logger.error(`Failed to restart ${domain}:`, restartError);
          }
        }

        // Check memory usage
        const memoryMB = proc.monit.memory / 1024 / 1024;
        if (memoryMB > 1000) { // 1GB threshold
          logger.warn(`High memory usage for ${domain}: ${memoryMB.toFixed(2)}MB`);
        }

        // Check restart count
        if (proc.pm2_env.restart_time > 10) {
          logger.warn(`High restart count for ${domain}: ${proc.pm2_env.restart_time} restarts`);
        }
      }

      logger.debug(`Health check completed for ${processes.length} applications`);
    } catch (error) {
      logger.error('Health check error:', error);
      throw error;
    }
  }

  startLogCleanup() {
    // Clean logs daily at 2 AM
    cron.schedule('0 2 * * *', async () => {
      try {
        await this.cleanupLogs();
      } catch (error) {
        logger.error('Log cleanup failed:', error);
      }
    });

    logger.info('Log cleanup monitoring started');
  }

  async cleanupLogs() {
    try {
      const commands = [
        // Keep logs from last 7 days only
        'find /var/log/pm2 -name "*.log" -mtime +7 -delete',
        'find /var/log/nginx -name "*.log" -mtime +7 -delete',
        // Rotate PM2 logs
        'pm2 flush'
      ];

      for (const command of commands) {
        await this.deploymentService.executeSSHCommand(command);
        logger.info(`Log cleanup executed: ${command}`);
      }

      logger.info('Log cleanup completed successfully');
    } catch (error) {
      logger.error('Log cleanup failed:', error);
      throw error;
    }
  }

  async getSystemMetrics() {
    try {
      const commands = {
        uptime: 'uptime',
        memory: 'free -m',
        disk: 'df -h /',
        load: 'cat /proc/loadavg',
        processes: 'pm2 jlist'
      };

      const metrics = {};

      for (const [key, command] of Object.entries(commands)) {
        try {
          const result = await this.deploymentService.executeSSHCommand(command);
          metrics[key] = result.stdout.trim();
        } catch (error) {
          logger.warn(`Failed to get ${key} metric:`, error.message);
          metrics[key] = 'unavailable';
        }
      }

      // Parse memory info
      if (metrics.memory !== 'unavailable') {
        const memLines = metrics.memory.split('\\n');
        const memInfo = memLines[1].match(/\\d+/g);
        if (memInfo) {
          metrics.memoryParsed = {
            total: parseInt(memInfo[0]),
            used: parseInt(memInfo[1]),
            free: parseInt(memInfo[2]),
            usage: Math.round((parseInt(memInfo[1]) / parseInt(memInfo[0])) * 100)
          };
        }
      }

      // Parse disk info
      if (metrics.disk !== 'unavailable') {
        const diskLines = metrics.disk.split('\\n');
        const diskInfo = diskLines[1].split(/\\s+/);
        if (diskInfo.length >= 5) {
          metrics.diskParsed = {
            filesystem: diskInfo[0],
            size: diskInfo[1],
            used: diskInfo[2],
            available: diskInfo[3],
            usage: diskInfo[4]
          };
        }
      }

      // Parse processes
      if (metrics.processes !== 'unavailable') {
        try {
          const processes = JSON.parse(metrics.processes);
          metrics.processesParsed = {
            total: processes.length,
            online: processes.filter(p => p.pm2_env.status === 'online').length,
            stopped: processes.filter(p => p.pm2_env.status === 'stopped').length,
            errored: processes.filter(p => p.pm2_env.status === 'errored').length
          };
        } catch (parseError) {
          logger.warn('Failed to parse processes metric:', parseError.message);
        }
      }

      return metrics;
    } catch (error) {
      logger.error('Failed to get system metrics:', error);
      throw error;
    }
  }

  async checkSSLCertificates() {
    try {
      // Check for certificates expiring in the next 30 days
      const command = 'find /etc/letsencrypt/live -name "cert.pem" -exec openssl x509 -checkend 2592000 -noout -in {} \\; -exec echo {} \\;';
      
      const result = await this.deploymentService.executeSSHCommand(command);
      const output = result.stdout.trim();
      
      if (output.includes('Certificate will expire')) {
        logger.warn('SSL certificates expiring soon:', output);
        return {
          status: 'warning',
          message: 'Some SSL certificates are expiring within 30 days',
          details: output
        };
      }

      return {
        status: 'ok',
        message: 'All SSL certificates are valid'
      };
    } catch (error) {
      logger.error('SSL certificate check failed:', error);
      return {
        status: 'error',
        message: 'Failed to check SSL certificates',
        error: error.message
      };
    }
  }

  stop() {
    if (!this.isInitialized) {
      return;
    }

    // Stop all cron jobs
    cron.getTasks().forEach(task => task.stop());
    this.isInitialized = false;
    
    logger.info('Monitoring service stopped');
  }
}

module.exports = MonitoringService;