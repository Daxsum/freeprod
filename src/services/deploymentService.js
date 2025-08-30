const { Client } = require('ssh2');
const logger = require('../utils/logger');

class DeploymentService {
  constructor() {
    this.vpsHost = process.env.VPS_HOST;
    this.vpsUser = process.env.VPS_USER;
    this.sshKeyPath = process.env.VPS_SSH_KEY_PATH;
    this.webRootPath = '/var/www';
  }

  async executeSSHCommand(command, timeout = 300000) {
    return new Promise((resolve, reject) => {
      const conn = new Client();
      let output = '';
      let errorOutput = '';

      const timer = setTimeout(() => {
        conn.end();
        reject(new Error(`Command timeout after ${timeout}ms`));
      }, timeout);

      conn.on('ready', () => {
        conn.exec(command, (err, stream) => {
          if (err) {
            clearTimeout(timer);
            conn.end();
            return reject(err);
          }

          stream.on('close', (code, signal) => {
            clearTimeout(timer);
            conn.end();
            if (code === 0) {
              resolve({ stdout: output, stderr: errorOutput, code });
            } else {
              reject(new Error(`Command failed with code ${code}: ${errorOutput || output}`));
            }
          }).on('data', (data) => {
            output += data.toString();
          }).stderr.on('data', (data) => {
            errorOutput += data.toString();
          });
        });
      }).on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });

      const connectConfig = {
        host: this.vpsHost,
        username: this.vpsUser,
        privateKey: require('fs').readFileSync(this.sshKeyPath)
      };

      conn.connect(connectConfig);
    });
  }

  async cloneRepository(repoUrl, domain, branch = 'main') {
    try {
      logger.info(`Cloning repository ${repoUrl} for ${domain}`);
      
      const deployPath = `${this.webRootPath}/${domain}`;
      const commands = [
        `rm -rf ${deployPath}`,
        `mkdir -p ${deployPath}`,
        `git clone --depth 1 --branch ${branch} ${repoUrl} ${deployPath}`,
        `chown -R www-data:www-data ${deployPath}`
      ];

      for (const command of commands) {
        await this.executeSSHCommand(command, 120000);
        logger.info(`Executed: ${command}`);
      }

      return {
        success: true,
        domain,
        deployPath,
        message: 'Repository cloned successfully'
      };
    } catch (error) {
      logger.error(`Failed to clone repository for ${domain}:`, error);
      throw new Error(`Failed to clone repository: ${error.message}`);
    }
  }

  async deployNextJS(domain, repoUrl, branch = 'main') {
    try {
      logger.info(`Deploying Next.js app for ${domain}`);
      
      await this.cloneRepository(repoUrl, domain, branch);
      
      const deployPath = `${this.webRootPath}/${domain}`;
      const port = await this.getAvailablePort();
      
      const commands = [
        `cd ${deployPath} && npm ci --production=false`,
        `cd ${deployPath} && npm run build`,
        `cd ${deployPath} && npm prune --production`
      ];

      for (const command of commands) {
        await this.executeSSHCommand(command, 600000);
        logger.info(`Executed: ${command}`);
      }

      const pm2Config = this.generatePM2Config(domain, deployPath, port, 'nextjs');
      await this.createPM2Config(domain, pm2Config);
      await this.startPM2Process(domain);

      return {
        success: true,
        domain,
        framework: 'nextjs',
        port,
        deployPath,
        message: 'Next.js app deployed successfully'
      };
    } catch (error) {
      logger.error(`Next.js deployment failed for ${domain}:`, error);
      throw new Error(`Next.js deployment failed: ${error.message}`);
    }
  }

  async deployReact(domain, repoUrl, branch = 'main') {
    try {
      logger.info(`Deploying React app for ${domain}`);
      
      await this.cloneRepository(repoUrl, domain, branch);
      
      const deployPath = `${this.webRootPath}/${domain}`;
      const buildPath = `${deployPath}/build`;
      
      const commands = [
        `cd ${deployPath} && npm ci`,
        `cd ${deployPath} && npm run build`,
        `rm -rf ${deployPath}/node_modules`,
        `mv ${buildPath}/* ${deployPath}/`,
        `rm -rf ${buildPath}`,
        `chown -R www-data:www-data ${deployPath}`
      ];

      for (const command of commands) {
        await this.executeSSHCommand(command, 600000);
        logger.info(`Executed: ${command}`);
      }

      return {
        success: true,
        domain,
        framework: 'react',
        deployPath,
        message: 'React app deployed successfully'
      };
    } catch (error) {
      logger.error(`React deployment failed for ${domain}:`, error);
      throw new Error(`React deployment failed: ${error.message}`);
    }
  }

  async deployPHP(domain, repoUrl, branch = 'main') {
    try {
      logger.info(`Deploying PHP app for ${domain}`);
      
      await this.cloneRepository(repoUrl, domain, branch);
      
      const deployPath = `${this.webRootPath}/${domain}`;
      
      const commands = [
        `cd ${deployPath} && [ -f composer.json ] && composer install --no-dev --optimize-autoloader || echo "No composer.json found"`,
        `find ${deployPath} -type f -name "*.php" -exec chmod 644 {} \\;`,
        `find ${deployPath} -type d -exec chmod 755 {} \\;`,
        `chown -R www-data:www-data ${deployPath}`,
        `systemctl restart php8.1-fpm`
      ];

      for (const command of commands) {
        await this.executeSSHCommand(command, 300000);
        logger.info(`Executed: ${command}`);
      }

      return {
        success: true,
        domain,
        framework: 'php',
        deployPath,
        message: 'PHP app deployed successfully'
      };
    } catch (error) {
      logger.error(`PHP deployment failed for ${domain}:`, error);
      throw new Error(`PHP deployment failed: ${error.message}`);
    }
  }

  async deployStatic(domain, repoUrl, branch = 'main') {
    try {
      logger.info(`Deploying static site for ${domain}`);
      
      await this.cloneRepository(repoUrl, domain, branch);
      
      const deployPath = `${this.webRootPath}/${domain}`;
      
      const commands = [
        `find ${deployPath} -type f -exec chmod 644 {} \\;`,
        `find ${deployPath} -type d -exec chmod 755 {} \\;`,
        `chown -R www-data:www-data ${deployPath}`
      ];

      for (const command of commands) {
        await this.executeSSHCommand(command);
        logger.info(`Executed: ${command}`);
      }

      return {
        success: true,
        domain,
        framework: 'static',
        deployPath,
        message: 'Static site deployed successfully'
      };
    } catch (error) {
      logger.error(`Static deployment failed for ${domain}:`, error);
      throw new Error(`Static deployment failed: ${error.message}`);
    }
  }

  async getAvailablePort() {
    try {
      const result = await this.executeSSHCommand('netstat -tuln | grep LISTEN | awk \'{print $4}\' | sed \'s/.*://\' | sort -n');
      const usedPorts = result.stdout.split('\\n').map(p => parseInt(p)).filter(p => !isNaN(p));
      
      for (let port = 3000; port <= 3999; port++) {
        if (!usedPorts.includes(port)) {
          return port;
        }
      }
      
      throw new Error('No available ports found in range 3000-3999');
    } catch (error) {
      logger.error('Failed to get available port:', error);
      return 3000 + Math.floor(Math.random() * 1000);
    }
  }

  generatePM2Config(domain, deployPath, port, framework) {
    const config = {
      apps: [{
        name: domain,
        cwd: deployPath,
        script: framework === 'nextjs' ? 'npm' : 'node',
        args: framework === 'nextjs' ? 'start' : 'server.js',
        instances: 1,
        autorestart: true,
        watch: false,
        max_memory_restart: '1G',
        env: {
          NODE_ENV: 'production',
          PORT: port
        },
        error_file: `/var/log/pm2/${domain}-error.log`,
        out_file: `/var/log/pm2/${domain}-out.log`,
        log_file: `/var/log/pm2/${domain}-combined.log`,
        time: true
      }]
    };

    return JSON.stringify(config, null, 2);
  }

  async createPM2Config(domain, config) {
    try {
      const configPath = `/etc/pm2/${domain}.config.js`;
      
      const commands = [
        'mkdir -p /etc/pm2',
        'mkdir -p /var/log/pm2',
        `cat > ${configPath} << 'EOF'
module.exports = ${config};
EOF`
      ];

      for (const command of commands) {
        await this.executeSSHCommand(command);
      }

      return {
        success: true,
        configPath,
        message: 'PM2 configuration created'
      };
    } catch (error) {
      logger.error(`Failed to create PM2 config for ${domain}:`, error);
      throw error;
    }
  }

  async startPM2Process(domain) {
    try {
      const configPath = `/etc/pm2/${domain}.config.js`;
      
      const commands = [
        `pm2 delete ${domain} || true`,
        `pm2 start ${configPath}`,
        'pm2 save',
        'pm2 startup systemd -u www-data --hp /var/www'
      ];

      for (const command of commands) {
        await this.executeSSHCommand(command);
        logger.info(`Executed: ${command}`);
      }

      return {
        success: true,
        domain,
        message: 'PM2 process started successfully'
      };
    } catch (error) {
      logger.error(`Failed to start PM2 process for ${domain}:`, error);
      throw new Error(`Failed to start PM2 process: ${error.message}`);
    }
  }

  async stopPM2Process(domain) {
    try {
      const commands = [
        `pm2 stop ${domain}`,
        `pm2 delete ${domain}`,
        'pm2 save'
      ];

      for (const command of commands) {
        await this.executeSSHCommand(command);
      }

      return {
        success: true,
        domain,
        message: 'PM2 process stopped successfully'
      };
    } catch (error) {
      logger.error(`Failed to stop PM2 process for ${domain}:`, error);
      throw new Error(`Failed to stop PM2 process: ${error.message}`);
    }
  }

  async getDeploymentStatus(domain) {
    try {
      const result = await this.executeSSHCommand(`pm2 jlist | jq '.[] | select(.name=="${domain}")'`);
      
      if (!result.stdout.trim()) {
        return {
          domain,
          status: 'not_running',
          message: 'Application not found'
        };
      }

      const processInfo = JSON.parse(result.stdout);
      
      return {
        domain,
        status: processInfo.pm2_env.status,
        pid: processInfo.pid,
        uptime: processInfo.pm2_env.pm_uptime,
        restarts: processInfo.pm2_env.restart_time,
        memory: processInfo.monit.memory,
        cpu: processInfo.monit.cpu
      };
    } catch (error) {
      logger.error(`Failed to get deployment status for ${domain}:`, error);
      return {
        domain,
        status: 'unknown',
        error: error.message
      };
    }
  }

  async restartDeployment(domain) {
    try {
      await this.executeSSHCommand(`pm2 restart ${domain}`);
      
      return {
        success: true,
        domain,
        message: 'Deployment restarted successfully'
      };
    } catch (error) {
      logger.error(`Failed to restart deployment for ${domain}:`, error);
      throw new Error(`Failed to restart deployment: ${error.message}`);
    }
  }

  async removeDeployment(domain) {
    try {
      logger.info(`Removing deployment for ${domain}`);
      
      const commands = [
        `pm2 stop ${domain} || true`,
        `pm2 delete ${domain} || true`,
        'pm2 save',
        `rm -rf ${this.webRootPath}/${domain}`,
        `rm -f /etc/pm2/${domain}.config.js`
      ];

      for (const command of commands) {
        await this.executeSSHCommand(command);
      }

      return {
        success: true,
        domain,
        message: 'Deployment removed successfully'
      };
    } catch (error) {
      logger.error(`Failed to remove deployment for ${domain}:`, error);
      throw new Error(`Failed to remove deployment: ${error.message}`);
    }
  }
}

module.exports = DeploymentService;