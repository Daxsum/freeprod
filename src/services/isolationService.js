const { Client } = require('ssh2');
const logger = require('../utils/logger');

class IsolationService {
  constructor() {
    this.vpsHost = process.env.VPS_HOST;
    this.vpsUser = process.env.VPS_USER;
    this.sshKeyPath = process.env.VPS_SSH_KEY_PATH;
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

  async createIsolatedUser(domain) {
    try {
      logger.info(`Creating isolated user for ${domain}`);
      
      const username = `app_${domain.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}`;
      const homeDir = `/home/${username}`;
      
      const commands = [
        // Create user with no login shell and home directory
        `useradd -r -s /bin/false -d ${homeDir} -m ${username}`,
        // Set up proper permissions
        `chmod 755 ${homeDir}`,
        // Create app directory
        `mkdir -p ${homeDir}/app`,
        `chown ${username}:${username} ${homeDir}/app`,
        // Add to www-data group for web server access
        `usermod -a -G www-data ${username}`
      ];

      for (const command of commands) {
        try {
          await this.executeSSHCommand(command);
          logger.info(`Executed: ${command}`);
        } catch (error) {
          if (!error.message.includes('already exists')) {
            throw error;
          }
          logger.info(`User ${username} already exists`);
        }
      }

      return {
        success: true,
        domain,
        username,
        homeDir,
        message: 'Isolated user created successfully'
      };
    } catch (error) {
      logger.error(`Failed to create isolated user for ${domain}:`, error);
      throw new Error(`Failed to create isolated user: ${error.message}`);
    }
  }

  async setupResourceLimits(domain, limits = {}) {
    try {
      logger.info(`Setting up resource limits for ${domain}`);
      
      const username = `app_${domain.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}`;
      const defaultLimits = {
        maxMemory: '512M',
        maxCPU: '50',  // 50% of one core
        maxProcesses: '50',
        maxOpenFiles: '1024',
        ...limits
      };

      // Create systemd service limits
      const serviceFile = `/etc/systemd/system/${username}.slice`;
      const serviceConfig = `[Unit]
Description=Slice for ${domain} application
DefaultDependencies=false
Before=slices.target

[Slice]
MemoryAccounting=true
MemoryMax=${defaultLimits.maxMemory}
CPUAccounting=true
CPUQuota=${defaultLimits.maxCPU}%
TasksAccounting=true
TasksMax=${defaultLimits.maxProcesses}
`;

      const commands = [
        `cat > ${serviceFile} << 'EOF'
${serviceConfig}
EOF`,
        'systemctl daemon-reload',
        `systemctl start ${username}.slice`
      ];

      for (const command of commands) {
        await this.executeSSHCommand(command);
        logger.info(`Executed: ${command}`);
      }

      // Set ulimits for the user
      const limitsFile = '/etc/security/limits.conf';
      const limitsConfig = `
# Limits for ${username}
${username} soft nproc ${defaultLimits.maxProcesses}
${username} hard nproc ${defaultLimits.maxProcesses}
${username} soft nofile ${defaultLimits.maxOpenFiles}
${username} hard nofile ${defaultLimits.maxOpenFiles}
`;

      await this.executeSSHCommand(`echo '${limitsConfig}' >> ${limitsFile}`);

      return {
        success: true,
        domain,
        username,
        limits: defaultLimits,
        message: 'Resource limits configured successfully'
      };
    } catch (error) {
      logger.error(`Failed to setup resource limits for ${domain}:`, error);
      throw new Error(`Failed to setup resource limits: ${error.message}`);
    }
  }

  async setupFirewallRules(domain, ports = []) {
    try {
      logger.info(`Setting up firewall rules for ${domain}`);
      
      const defaultPorts = [22, 80, 443]; // SSH, HTTP, HTTPS
      const allowedPorts = [...defaultPorts, ...ports];

      const commands = [
        // Ensure UFW is installed and enabled
        'ufw --force reset',
        'ufw default deny incoming',
        'ufw default allow outgoing',
        ...allowedPorts.map(port => `ufw allow ${port}`),
        'ufw --force enable'
      ];

      for (const command of commands) {
        await this.executeSSHCommand(command);
        logger.info(`Executed: ${command}`);
      }

      return {
        success: true,
        domain,
        allowedPorts,
        message: 'Firewall rules configured successfully'
      };
    } catch (error) {
      logger.error(`Failed to setup firewall rules for ${domain}:`, error);
      throw new Error(`Failed to setup firewall rules: ${error.message}`);
    }
  }

  async setupDirectoryPermissions(domain, webRoot) {
    try {
      logger.info(`Setting up directory permissions for ${domain}`);
      
      const username = `app_${domain.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}`;
      
      const commands = [
        // Set ownership and permissions for web root
        `chown -R ${username}:www-data ${webRoot}`,
        `find ${webRoot} -type d -exec chmod 755 {} \\;`,
        `find ${webRoot} -type f -exec chmod 644 {} \\;`,
        // Create logs directory
        `mkdir -p /var/log/${username}`,
        `chown ${username}:${username} /var/log/${username}`,
        `chmod 755 /var/log/${username}`,
        // Set up temporary directory
        `mkdir -p /tmp/${username}`,
        `chown ${username}:${username} /tmp/${username}`,
        `chmod 755 /tmp/${username}`
      ];

      for (const command of commands) {
        await this.executeSSHCommand(command);
        logger.info(`Executed: ${command}`);
      }

      return {
        success: true,
        domain,
        username,
        message: 'Directory permissions configured successfully'
      };
    } catch (error) {
      logger.error(`Failed to setup directory permissions for ${domain}:`, error);
      throw new Error(`Failed to setup directory permissions: ${error.message}`);
    }
  }

  async setupAppArmor(domain) {
    try {
      logger.info(`Setting up AppArmor profile for ${domain}`);
      
      const username = `app_${domain.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}`;
      const profilePath = `/etc/apparmor.d/${username}`;
      
      const profile = `#include <tunables/global>

profile ${username} flags=(attach_disconnected,mediate_deleted) {
  #include <abstractions/base>
  #include <abstractions/nameservice>
  #include <abstractions/openssl>

  capability setuid,
  capability setgid,

  # Network access
  network inet tcp,
  network inet udp,

  # File system access (restricted to app directory)
  /home/${username}/** rw,
  /var/www/${domain}/** rw,
  /tmp/${username}/** rw,
  /var/log/${username}/** rw,

  # System libraries
  /lib/** r,
  /usr/lib/** r,
  /lib64/** r,
  /usr/lib64/** r,

  # Node.js and npm specific paths
  /usr/bin/node ix,
  /usr/bin/npm ix,
  /usr/local/bin/node ix,
  /usr/local/bin/npm ix,

  # Deny dangerous system access
  deny /etc/shadow r,
  deny /etc/passwd w,
  deny /etc/sudoers r,
  deny /root/** rw,
  deny /home/*/** r,
  deny owner /home/${username}/.ssh/** rw,

  # Temporary files
  owner /tmp/${username}/** rw,
  /tmp/ r,
  
  # Process execution
  /bin/bash ix,
  /bin/sh ix,
}`;

      const commands = [
        // Install AppArmor if not present
        'apt-get update && apt-get install -y apparmor-utils',
        // Create profile
        `cat > ${profilePath} << 'EOF'
${profile}
EOF`,
        // Load and enforce profile
        `apparmor_parser -r ${profilePath}`,
        `aa-enforce ${username}`
      ];

      for (const command of commands) {
        await this.executeSSHCommand(command);
        logger.info(`Executed: ${command}`);
      }

      return {
        success: true,
        domain,
        username,
        profilePath,
        message: 'AppArmor profile configured successfully'
      };
    } catch (error) {
      logger.error(`Failed to setup AppArmor for ${domain}:`, error);
      // Don't fail the deployment if AppArmor setup fails
      logger.warn(`AppArmor setup failed for ${domain}, continuing without it`);
      return {
        success: false,
        domain,
        message: 'AppArmor setup failed, but deployment can continue',
        error: error.message
      };
    }
  }

  async removeIsolation(domain) {
    try {
      logger.info(`Removing isolation for ${domain}`);
      
      const username = `app_${domain.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}`;
      
      const commands = [
        // Stop and remove systemd slice
        `systemctl stop ${username}.slice || true`,
        `rm -f /etc/systemd/system/${username}.slice`,
        'systemctl daemon-reload',
        // Remove AppArmor profile
        `aa-disable ${username} || true`,
        `rm -f /etc/apparmor.d/${username}`,
        // Remove user limits
        `sed -i '/${username}/d' /etc/security/limits.conf`,
        // Remove user and home directory
        `userdel -r ${username} || true`,
        // Clean up temporary and log directories
        `rm -rf /tmp/${username}`,
        `rm -rf /var/log/${username}`
      ];

      for (const command of commands) {
        try {
          await this.executeSSHCommand(command);
          logger.info(`Executed: ${command}`);
        } catch (error) {
          logger.warn(`Command failed but continuing: ${command} - ${error.message}`);
        }
      }

      return {
        success: true,
        domain,
        username,
        message: 'Isolation removed successfully'
      };
    } catch (error) {
      logger.error(`Failed to remove isolation for ${domain}:`, error);
      throw new Error(`Failed to remove isolation: ${error.message}`);
    }
  }

  async getIsolationStatus(domain) {
    try {
      const username = `app_${domain.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}`;
      
      const checks = {
        userExists: `id ${username}`,
        sliceActive: `systemctl is-active ${username}.slice`,
        apparmorStatus: `aa-status | grep ${username} || echo "not found"`,
        resourceUsage: `systemctl show ${username}.slice | grep -E "(MemoryHigh|CPUQuota|TasksMax)"`
      };

      const status = {};

      for (const [key, command] of Object.entries(checks)) {
        try {
          const result = await this.executeSSHCommand(command);
          status[key] = {
            success: true,
            output: result.stdout.trim()
          };
        } catch (error) {
          status[key] = {
            success: false,
            error: error.message
          };
        }
      }

      return {
        success: true,
        domain,
        username,
        status,
        message: 'Isolation status retrieved successfully'
      };
    } catch (error) {
      logger.error(`Failed to get isolation status for ${domain}:`, error);
      throw new Error(`Failed to get isolation status: ${error.message}`);
    }
  }
}

module.exports = IsolationService;