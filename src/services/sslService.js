const { Client } = require('ssh2');
const logger = require('../utils/logger');

class SSLService {
  constructor() {
    this.vpsHost = process.env.VPS_HOST;
    this.vpsUser = process.env.VPS_USER;
    this.sshKeyPath = process.env.VPS_SSH_KEY_PATH;
    this.letsEncryptEmail = process.env.LETSENCRYPT_EMAIL;
  }

  async executeSSHCommand(command, timeout = 30000) {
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
              reject(new Error(`Command failed with code ${code}: ${errorOutput}`));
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

  async installCertbot() {
    try {
      logger.info('Installing Certbot...');
      
      const commands = [
        'apt-get update',
        'apt-get install -y snapd',
        'snap install core; snap refresh core',
        'snap install --classic certbot',
        'ln -sf /snap/bin/certbot /usr/bin/certbot'
      ];

      for (const command of commands) {
        await this.executeSSHCommand(command, 60000);
        logger.info(`Executed: ${command}`);
      }

      logger.info('Certbot installation completed');
      return { success: true, message: 'Certbot installed successfully' };
    } catch (error) {
      logger.error('Certbot installation failed:', error);
      throw new Error(`Failed to install Certbot: ${error.message}`);
    }
  }

  async generateSSLCertificate(domain, webroot = '/var/www/html') {
    try {
      logger.info(`Generating SSL certificate for ${domain}`);

      if (!this.letsEncryptEmail) {
        throw new Error('LETSENCRYPT_EMAIL environment variable is required');
      }

      const command = `certbot certonly --webroot -w ${webroot} -d ${domain} -d www.${domain} --email ${this.letsEncryptEmail} --agree-tos --non-interactive`;
      
      const result = await this.executeSSHCommand(command, 120000);
      
      logger.info(`SSL certificate generated for ${domain}`);
      return {
        success: true,
        domain,
        certificatePath: `/etc/letsencrypt/live/${domain}/fullchain.pem`,
        privateKeyPath: `/etc/letsencrypt/live/${domain}/privkey.pem`,
        message: 'SSL certificate generated successfully'
      };
    } catch (error) {
      logger.error(`SSL certificate generation failed for ${domain}:`, error);
      throw new Error(`Failed to generate SSL certificate: ${error.message}`);
    }
  }

  async renewCertificate(domain) {
    try {
      logger.info(`Renewing SSL certificate for ${domain}`);
      
      const command = `certbot renew --cert-name ${domain}`;
      await this.executeSSHCommand(command, 60000);
      
      logger.info(`SSL certificate renewed for ${domain}`);
      return {
        success: true,
        domain,
        message: 'SSL certificate renewed successfully'
      };
    } catch (error) {
      logger.error(`SSL certificate renewal failed for ${domain}:`, error);
      throw new Error(`Failed to renew SSL certificate: ${error.message}`);
    }
  }

  async setupAutoRenewal() {
    try {
      logger.info('Setting up SSL certificate auto-renewal');
      
      const cronJob = '0 12 * * * /usr/bin/certbot renew --quiet';
      const command = `(crontab -l 2>/dev/null; echo "${cronJob}") | crontab -`;
      
      await this.executeSSHCommand(command);
      
      logger.info('SSL certificate auto-renewal configured');
      return {
        success: true,
        message: 'Auto-renewal configured successfully'
      };
    } catch (error) {
      logger.error('Auto-renewal setup failed:', error);
      throw new Error(`Failed to setup auto-renewal: ${error.message}`);
    }
  }

  async checkCertificateStatus(domain) {
    try {
      const command = `certbot certificates -d ${domain}`;
      const result = await this.executeSSHCommand(command);
      
      return {
        success: true,
        domain,
        status: result.stdout,
        message: 'Certificate status retrieved successfully'
      };
    } catch (error) {
      logger.error(`Failed to check certificate status for ${domain}:`, error);
      throw new Error(`Failed to check certificate status: ${error.message}`);
    }
  }

  async revokeCertificate(domain) {
    try {
      logger.info(`Revoking SSL certificate for ${domain}`);
      
      const command = `certbot revoke --cert-path /etc/letsencrypt/live/${domain}/cert.pem`;
      await this.executeSSHCommand(command);
      
      logger.info(`SSL certificate revoked for ${domain}`);
      return {
        success: true,
        domain,
        message: 'SSL certificate revoked successfully'
      };
    } catch (error) {
      logger.error(`SSL certificate revocation failed for ${domain}:`, error);
      throw new Error(`Failed to revoke SSL certificate: ${error.message}`);
    }
  }
}

module.exports = SSLService;