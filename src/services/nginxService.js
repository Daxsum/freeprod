const { Client } = require('ssh2');
const logger = require('../utils/logger');

class NginxService {
  constructor() {
    this.vpsHost = process.env.VPS_HOST;
    this.vpsUser = process.env.VPS_USER;
    this.sshKeyPath = process.env.VPS_SSH_KEY_PATH;
    this.nginxSitesPath = '/etc/nginx/sites-available';
    this.nginxEnabledPath = '/etc/nginx/sites-enabled';
    this.webRootPath = '/var/www';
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

  generateNginxConfig(domain, framework, port = null) {
    const isStatic = framework === 'html' || framework === 'static';
    const rootPath = `${this.webRootPath}/${domain}`;
    
    let config = `server {
    listen 80;
    server_name ${domain} www.${domain};
    
    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "no-referrer-when-downgrade" always;
    add_header Content-Security-Policy "default-src 'self' http: https: data: blob: 'unsafe-inline'" always;

    # Gzip compression
    gzip on;
    gzip_vary on;
    gzip_proxied any;
    gzip_comp_level 6;
    gzip_types text/plain text/css text/xml text/javascript application/javascript application/json application/xml+rss;

    root ${rootPath};
    index index.html index.htm${framework === 'php' ? ' index.php' : ''};

`;

    if (isStatic) {
      config += `    location / {
        try_files $uri $uri/ =404;
    }

    # Cache static assets
    location ~* \\.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
`;
    } else if (framework === 'php') {
      config += `    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }

    location ~ \\.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/var/run/php/php8.1-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
        include fastcgi_params;
    }

    location ~ /\\.ht {
        deny all;
    }
`;
    } else if (port) {
      config += `    location / {
        proxy_pass http://localhost:${port};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 300s;
        proxy_connect_timeout 75s;
    }
`;
    }

    config += `}

# HTTPS redirect will be added after SSL certificate is generated
`;

    return config;
  }

  generateSSLConfig(domain, framework, port = null) {
    const baseConfig = this.generateNginxConfig(domain, framework, port);
    const certPath = `/etc/letsencrypt/live/${domain}`;
    
    return `# HTTP redirect to HTTPS
server {
    listen 80;
    server_name ${domain} www.${domain};
    return 301 https://$server_name$request_uri;
}

# HTTPS server
server {
    listen 443 ssl http2;
    server_name ${domain} www.${domain};
    
    ssl_certificate ${certPath}/fullchain.pem;
    ssl_certificate_key ${certPath}/privkey.pem;
    
    # SSL configuration
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-RSA-AES256-GCM-SHA512:DHE-RSA-AES256-GCM-SHA512:ECDHE-RSA-AES256-GCM-SHA384:DHE-RSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-SHA384;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 10m;
    
    # HSTS
    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
    
    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "no-referrer-when-downgrade" always;
    add_header Content-Security-Policy "default-src 'self' http: https: data: blob: 'unsafe-inline'" always;

    # Gzip compression
    gzip on;
    gzip_vary on;
    gzip_proxied any;
    gzip_comp_level 6;
    gzip_types text/plain text/css text/xml text/javascript application/javascript application/json application/xml+rss;

    root ${this.webRootPath}/${domain};
    index index.html index.htm${framework === 'php' ? ' index.php' : ''};

${this.getLocationConfig(framework, port)}
}`;
  }

  getLocationConfig(framework, port) {
    const isStatic = framework === 'html' || framework === 'static';
    
    if (isStatic) {
      return `    location / {
        try_files $uri $uri/ =404;
    }

    # Cache static assets
    location ~* \\.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }`;
    } else if (framework === 'php') {
      return `    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }

    location ~ \\.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/var/run/php/php8.1-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
        include fastcgi_params;
    }

    location ~ /\\.ht {
        deny all;
    }`;
    } else if (port) {
      return `    location / {
        proxy_pass http://localhost:${port};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 300s;
        proxy_connect_timeout 75s;
    }`;
    }
    
    return '';
  }

  async createSiteConfig(domain, framework, port = null, enableSSL = false) {
    try {
      logger.info(`Creating Nginx configuration for ${domain}`);
      
      const config = enableSSL 
        ? this.generateSSLConfig(domain, framework, port)
        : this.generateNginxConfig(domain, framework, port);
      
      const configPath = `${this.nginxSitesPath}/${domain}`;
      const createConfigCommand = `cat > ${configPath} << 'EOF'
${config}
EOF`;
      
      await this.executeSSHCommand(createConfigCommand);
      
      logger.info(`Nginx configuration created for ${domain}`);
      return {
        success: true,
        domain,
        configPath,
        message: 'Nginx configuration created successfully'
      };
    } catch (error) {
      logger.error(`Failed to create Nginx config for ${domain}:`, error);
      throw new Error(`Failed to create Nginx configuration: ${error.message}`);
    }
  }

  async enableSite(domain) {
    try {
      logger.info(`Enabling Nginx site for ${domain}`);
      
      const commands = [
        `ln -sf ${this.nginxSitesPath}/${domain} ${this.nginxEnabledPath}/${domain}`,
        'nginx -t',
        'systemctl reload nginx'
      ];
      
      for (const command of commands) {
        await this.executeSSHCommand(command);
      }
      
      logger.info(`Nginx site enabled for ${domain}`);
      return {
        success: true,
        domain,
        message: 'Site enabled successfully'
      };
    } catch (error) {
      logger.error(`Failed to enable site for ${domain}:`, error);
      throw new Error(`Failed to enable site: ${error.message}`);
    }
  }

  async disableSite(domain) {
    try {
      logger.info(`Disabling Nginx site for ${domain}`);
      
      const commands = [
        `rm -f ${this.nginxEnabledPath}/${domain}`,
        'nginx -t',
        'systemctl reload nginx'
      ];
      
      for (const command of commands) {
        await this.executeSSHCommand(command);
      }
      
      logger.info(`Nginx site disabled for ${domain}`);
      return {
        success: true,
        domain,
        message: 'Site disabled successfully'
      };
    } catch (error) {
      logger.error(`Failed to disable site for ${domain}:`, error);
      throw new Error(`Failed to disable site: ${error.message}`);
    }
  }

  async createWebRoot(domain) {
    try {
      logger.info(`Creating web root for ${domain}`);
      
      const webRoot = `${this.webRootPath}/${domain}`;
      const commands = [
        `mkdir -p ${webRoot}`,
        `chown -R www-data:www-data ${webRoot}`,
        `chmod -R 755 ${webRoot}`
      ];
      
      for (const command of commands) {
        await this.executeSSHCommand(command);
      }
      
      logger.info(`Web root created for ${domain}`);
      return {
        success: true,
        domain,
        webRoot,
        message: 'Web root created successfully'
      };
    } catch (error) {
      logger.error(`Failed to create web root for ${domain}:`, error);
      throw new Error(`Failed to create web root: ${error.message}`);
    }
  }

  async testConfiguration() {
    try {
      await this.executeSSHCommand('nginx -t');
      return {
        success: true,
        message: 'Nginx configuration test passed'
      };
    } catch (error) {
      logger.error('Nginx configuration test failed:', error);
      throw new Error(`Nginx configuration test failed: ${error.message}`);
    }
  }

  async reloadNginx() {
    try {
      await this.executeSSHCommand('systemctl reload nginx');
      return {
        success: true,
        message: 'Nginx reloaded successfully'
      };
    } catch (error) {
      logger.error('Nginx reload failed:', error);
      throw new Error(`Failed to reload Nginx: ${error.message}`);
    }
  }

  async removeSite(domain) {
    try {
      logger.info(`Removing Nginx site for ${domain}`);
      
      const commands = [
        `rm -f ${this.nginxEnabledPath}/${domain}`,
        `rm -f ${this.nginxSitesPath}/${domain}`,
        `rm -rf ${this.webRootPath}/${domain}`,
        'nginx -t',
        'systemctl reload nginx'
      ];
      
      for (const command of commands) {
        await this.executeSSHCommand(command);
      }
      
      logger.info(`Nginx site removed for ${domain}`);
      return {
        success: true,
        domain,
        message: 'Site removed successfully'
      };
    } catch (error) {
      logger.error(`Failed to remove site for ${domain}:`, error);
      throw new Error(`Failed to remove site: ${error.message}`);
    }
  }
}

module.exports = NginxService;