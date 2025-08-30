const logger = require('../utils/logger');

/**
 * Mock Deployment Service for Testing
 * This simulates deployments without requiring SSH access
 */
class MockDeploymentService {
  constructor() {
    this.deployments = new Map();
    this.isTestMode = process.env.NODE_ENV === 'development';
  }

  async executeSSHCommand(command, timeout = 30000) {
    if (!this.isTestMode) {
      throw new Error('Mock service can only be used in development mode');
    }
    
    logger.info(`[MOCK] Would execute SSH command: ${command}`);
    
    // Simulate command execution with fake responses
    const mockResponses = {
      'pm2 jlist': JSON.stringify([]),
      'netstat -tuln': 'tcp 0 0 0.0.0.0:3001 LISTEN',
      'nginx -t': 'nginx: configuration file test is successful',
      'systemctl reload nginx': '',
      'git clone': '',
      'npm ci': '',
      'npm run build': '',
      'mkdir -p': '',
      'chown': '',
      'chmod': ''
    };

    for (const [cmd, response] of Object.entries(mockResponses)) {
      if (command.includes(cmd)) {
        return { stdout: response, stderr: '', code: 0 };
      }
    }

    return { stdout: 'mock command executed', stderr: '', code: 0 };
  }

  async cloneRepository(repoUrl, domain, branch = 'main') {
    logger.info(`[MOCK] Cloning ${repoUrl} for ${domain} (branch: ${branch})`);
    
    return {
      success: true,
      domain,
      deployPath: `/var/www/${domain}`,
      message: 'Repository cloned successfully (mocked)'
    };
  }

  async deployNextJS(domain, repoUrl, branch = 'main') {
    logger.info(`[MOCK] Deploying Next.js app for ${domain}`);
    
    this.deployments.set(domain, {
      framework: 'nextjs',
      status: 'online',
      port: 3001,
      startTime: new Date(),
      repoUrl,
      branch
    });

    return {
      success: true,
      domain,
      framework: 'nextjs',
      port: 3001,
      deployPath: `/var/www/${domain}`,
      message: 'Next.js app deployed successfully (mocked)'
    };
  }

  async deployReact(domain, repoUrl, branch = 'main') {
    logger.info(`[MOCK] Deploying React app for ${domain}`);
    
    this.deployments.set(domain, {
      framework: 'react',
      status: 'online',
      startTime: new Date(),
      repoUrl,
      branch
    });

    return {
      success: true,
      domain,
      framework: 'react',
      deployPath: `/var/www/${domain}`,
      message: 'React app deployed successfully (mocked)'
    };
  }

  async deployPHP(domain, repoUrl, branch = 'main') {
    logger.info(`[MOCK] Deploying PHP app for ${domain}`);
    
    this.deployments.set(domain, {
      framework: 'php',
      status: 'online',
      startTime: new Date(),
      repoUrl,
      branch
    });

    return {
      success: true,
      domain,
      framework: 'php',
      deployPath: `/var/www/${domain}`,
      message: 'PHP app deployed successfully (mocked)'
    };
  }

  async deployStatic(domain, repoUrl, branch = 'main') {
    logger.info(`[MOCK] Deploying static site for ${domain}`);
    
    this.deployments.set(domain, {
      framework: 'static',
      status: 'online',
      startTime: new Date(),
      repoUrl,
      branch
    });

    return {
      success: true,
      domain,
      framework: 'static',
      deployPath: `/var/www/${domain}`,
      message: 'Static site deployed successfully (mocked)'
    };
  }

  async getAvailablePort() {
    return 3000 + Math.floor(Math.random() * 1000);
  }

  async getDeploymentStatus(domain) {
    const deployment = this.deployments.get(domain);
    
    if (!deployment) {
      return {
        domain,
        status: 'not_running',
        message: 'Application not found'
      };
    }

    const uptime = Date.now() - deployment.startTime.getTime();
    
    return {
      domain,
      status: deployment.status,
      framework: deployment.framework,
      port: deployment.port,
      uptime: uptime,
      restarts: 0,
      memory: Math.floor(Math.random() * 200) + 50, // Mock memory usage
      cpu: Math.floor(Math.random() * 20) + 5, // Mock CPU usage
      message: 'Mock deployment status'
    };
  }

  async restartDeployment(domain) {
    const deployment = this.deployments.get(domain);
    
    if (!deployment) {
      throw new Error(`Deployment ${domain} not found`);
    }

    logger.info(`[MOCK] Restarting ${domain}`);
    deployment.startTime = new Date();
    
    return {
      success: true,
      domain,
      message: 'Deployment restarted successfully (mocked)'
    };
  }

  async removeDeployment(domain) {
    logger.info(`[MOCK] Removing deployment for ${domain}`);
    
    this.deployments.delete(domain);
    
    return {
      success: true,
      domain,
      message: 'Deployment removed successfully (mocked)'
    };
  }

  async stopPM2Process(domain) {
    const deployment = this.deployments.get(domain);
    
    if (deployment) {
      deployment.status = 'stopped';
    }

    return {
      success: true,
      domain,
      message: 'PM2 process stopped successfully (mocked)'
    };
  }

  async startPM2Process(domain) {
    const deployment = this.deployments.get(domain);
    
    if (deployment) {
      deployment.status = 'online';
    }

    return {
      success: true,
      domain,
      message: 'PM2 process started successfully (mocked)'
    };
  }

  // Get all mock deployments
  getAllDeployments() {
    return Array.from(this.deployments.entries()).map(([domain, deployment]) => ({
      domain,
      ...deployment
    }));
  }
}

module.exports = MockDeploymentService;