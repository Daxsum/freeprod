#!/bin/bash

# Mini PaaS VPS Setup Script
# This script prepares a Ubuntu/Debian VPS for hosting applications

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Logging function
log() {
    echo -e "${GREEN}[$(date +'%Y-%m-%d %H:%M:%S')] $1${NC}"
}

warn() {
    echo -e "${YELLOW}[$(date +'%Y-%m-%d %H:%M:%S')] WARNING: $1${NC}"
}

error() {
    echo -e "${RED}[$(date +'%Y-%m-%d %H:%M:%S')] ERROR: $1${NC}"
    exit 1
}

# Check if running as root
if [[ $EUID -ne 0 ]]; then
   error "This script must be run as root (use sudo)"
fi

log "Starting Mini PaaS VPS setup..."

# Update system packages
log "Updating system packages..."
apt-get update -y
apt-get upgrade -y

# Install essential packages
log "Installing essential packages..."
apt-get install -y \
    curl \
    wget \
    git \
    unzip \
    software-properties-common \
    apt-transport-https \
    ca-certificates \
    gnupg \
    lsb-release \
    build-essential \
    ufw \
    fail2ban \
    htop \
    jq

# Install Node.js (Latest LTS)
log "Installing Node.js..."
curl -fsSL https://deb.nodesource.com/setup_lts.x | bash -
apt-get install -y nodejs

# Verify Node.js installation
NODE_VERSION=$(node --version)
NPM_VERSION=$(npm --version)
log "Node.js version: $NODE_VERSION"
log "npm version: $NPM_VERSION"

# Install PM2 globally
log "Installing PM2..."
npm install -g pm2
pm2 startup systemd -u www-data --hp /var/www

# Install Nginx
log "Installing Nginx..."
apt-get install -y nginx

# Configure Nginx
log "Configuring Nginx..."
# Remove default site
rm -f /etc/nginx/sites-enabled/default

# Create optimized nginx.conf
cat > /etc/nginx/nginx.conf << 'EOF'
user www-data;
worker_processes auto;
pid /run/nginx.pid;
include /etc/nginx/modules-enabled/*.conf;

events {
    worker_connections 1024;
    use epoll;
    multi_accept on;
}

http {
    # Basic Settings
    sendfile on;
    tcp_nopush on;
    tcp_nodelay on;
    keepalive_timeout 65;
    types_hash_max_size 2048;
    server_tokens off;

    # MIME Types
    include /etc/nginx/mime.types;
    default_type application/octet-stream;

    # Logging Settings
    access_log /var/log/nginx/access.log;
    error_log /var/log/nginx/error.log;

    # Gzip Settings
    gzip on;
    gzip_vary on;
    gzip_proxied any;
    gzip_comp_level 6;
    gzip_types
        text/plain
        text/css
        text/xml
        text/javascript
        application/javascript
        application/json
        application/xml+rss
        application/atom+xml
        image/svg+xml;

    # Rate Limiting
    limit_req_zone $binary_remote_addr zone=general:10m rate=10r/s;
    limit_req_zone $binary_remote_addr zone=api:10m rate=30r/m;

    # Include site configurations
    include /etc/nginx/sites-enabled/*;
}
EOF

# Install PHP and PHP-FPM
log "Installing PHP and PHP-FPM..."
apt-get install -y \
    php8.1 \
    php8.1-fpm \
    php8.1-mysql \
    php8.1-pgsql \
    php8.1-sqlite3 \
    php8.1-redis \
    php8.1-xml \
    php8.1-curl \
    php8.1-gd \
    php8.1-zip \
    php8.1-mbstring \
    php8.1-intl \
    php8.1-bcmath \
    php8.1-opcache

# Install Composer
log "Installing Composer..."
curl -sS https://getcomposer.org/installer | php
mv composer.phar /usr/local/bin/composer
chmod +x /usr/local/bin/composer

# Install Certbot (Let's Encrypt)
log "Installing Certbot..."
apt-get install -y snapd
snap install core
snap refresh core
snap install --classic certbot
ln -sf /snap/bin/certbot /usr/bin/certbot

# Install UFW and configure firewall
log "Configuring firewall..."
ufw --force reset
ufw default deny incoming
ufw default allow outgoing
ufw allow ssh
ufw allow http
ufw allow https
ufw --force enable

# Configure fail2ban
log "Configuring fail2ban..."
systemctl enable fail2ban
systemctl start fail2ban

# Create web directories
log "Creating web directories..."
mkdir -p /var/www
chown -R www-data:www-data /var/www
chmod -R 755 /var/www

# Create PM2 and log directories
log "Creating PM2 directories..."
mkdir -p /etc/pm2
mkdir -p /var/log/pm2
chown -R www-data:www-data /var/log/pm2

# Install AppArmor (if not already installed)
log "Installing AppArmor..."
apt-get install -y apparmor-utils

# Create systemd service for mini-paas (optional)
log "Creating systemd service template..."
cat > /etc/systemd/system/mini-paas.service << 'EOF'
[Unit]
Description=Mini PaaS Service
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/var/www/mini-paas
Environment=NODE_ENV=production
ExecStart=/usr/bin/node src/server.js
Restart=on-failure
RestartSec=10
KillMode=process

[Install]
WantedBy=multi-user.target
EOF

# Set up log rotation
log "Setting up log rotation..."
cat > /etc/logrotate.d/mini-paas << 'EOF'
/var/log/pm2/*.log {
    daily
    rotate 7
    compress
    delaycompress
    missingok
    notifempty
    sharedscripts
    postrotate
        /usr/bin/pm2 reloadLogs
    endscript
}

/var/log/nginx/*.log {
    daily
    rotate 14
    compress
    delaycompress
    missingok
    notifempty
    sharedscripts
    postrotate
        systemctl reload nginx
    endscript
}
EOF

# Optimize system settings
log "Optimizing system settings..."

# Increase file limits
cat >> /etc/security/limits.conf << 'EOF'
# Mini PaaS optimizations
* soft nofile 65536
* hard nofile 65536
* soft nproc 65536
* hard nproc 65536
www-data soft nofile 65536
www-data hard nofile 65536
EOF

# Optimize kernel parameters
cat > /etc/sysctl.d/99-mini-paas.conf << 'EOF'
# Network optimizations
net.core.somaxconn = 65535
net.core.netdev_max_backlog = 5000
net.ipv4.tcp_max_syn_backlog = 65535
net.ipv4.tcp_keepalive_time = 600
net.ipv4.tcp_keepalive_intvl = 60
net.ipv4.tcp_keepalive_probes = 10

# File system optimizations
fs.file-max = 2097152
fs.inotify.max_user_watches = 524288

# Memory optimizations
vm.swappiness = 10
vm.overcommit_memory = 1
EOF

# Apply sysctl changes
sysctl -p /etc/sysctl.d/99-mini-paas.conf

# Start and enable services
log "Starting and enabling services..."
systemctl enable nginx
systemctl start nginx
systemctl enable php8.1-fpm
systemctl start php8.1-fpm

# Create health check script
log "Creating health check script..."
cat > /usr/local/bin/mini-paas-health << 'EOF'
#!/bin/bash
# Mini PaaS Health Check Script

echo "=== Mini PaaS Health Check ==="
echo "Timestamp: $(date)"
echo

# Check system resources
echo "=== System Resources ==="
echo "Load Average: $(uptime | awk -F'load average:' '{print $2}')"
echo "Memory Usage:"
free -h
echo "Disk Usage:"
df -h /
echo

# Check services
echo "=== Service Status ==="
for service in nginx php8.1-fpm; do
    if systemctl is-active --quiet $service; then
        echo "✓ $service is running"
    else
        echo "✗ $service is not running"
    fi
done

# Check PM2 processes
echo
echo "=== PM2 Processes ==="
if command -v pm2 >/dev/null 2>&1; then
    sudo -u www-data pm2 jlist | jq -r '.[] | "\(.name): \(.pm2_env.status)"' 2>/dev/null || echo "No PM2 processes found"
else
    echo "PM2 not installed"
fi

# Check ports
echo
echo "=== Port Status ==="
for port in 80 443; do
    if netstat -tln | grep -q ":$port "; then
        echo "✓ Port $port is listening"
    else
        echo "✗ Port $port is not listening"
    fi
done

echo
echo "=== Health Check Complete ==="
EOF

chmod +x /usr/local/bin/mini-paas-health

# Create backup script
log "Creating backup script..."
cat > /usr/local/bin/mini-paas-backup << 'EOF'
#!/bin/bash
# Mini PaaS Backup Script

BACKUP_DIR="/var/backups/mini-paas"
DATE=$(date +%Y%m%d_%H%M%S)

mkdir -p $BACKUP_DIR

echo "Creating backup: $DATE"

# Backup web files
tar -czf "$BACKUP_DIR/www_$DATE.tar.gz" -C /var/www . 2>/dev/null || echo "No web files to backup"

# Backup nginx configs
tar -czf "$BACKUP_DIR/nginx_$DATE.tar.gz" -C /etc/nginx . 2>/dev/null

# Backup PM2 configs
tar -czf "$BACKUP_DIR/pm2_$DATE.tar.gz" -C /etc/pm2 . 2>/dev/null || echo "No PM2 configs to backup"

# Backup SSL certificates
tar -czf "$BACKUP_DIR/ssl_$DATE.tar.gz" -C /etc/letsencrypt . 2>/dev/null || echo "No SSL certificates to backup"

# Clean old backups (keep last 7 days)
find $BACKUP_DIR -name "*.tar.gz" -mtime +7 -delete

echo "Backup complete: $DATE"
EOF

chmod +x /usr/local/bin/mini-paas-backup

# Setup cron jobs
log "Setting up cron jobs..."
cat > /etc/cron.d/mini-paas << 'EOF'
# Mini PaaS maintenance tasks

# Health check every 5 minutes
*/5 * * * * root /usr/local/bin/mini-paas-health > /var/log/mini-paas-health.log 2>&1

# Daily backup at 2 AM
0 2 * * * root /usr/local/bin/mini-paas-backup >> /var/log/mini-paas-backup.log 2>&1

# SSL certificate renewal check (Let's Encrypt handles this but we add redundancy)
0 12 * * * root /usr/bin/certbot renew --quiet >> /var/log/letsencrypt/renew.log 2>&1
EOF

# Final cleanup
log "Performing final cleanup..."
apt-get autoremove -y
apt-get autoclean

# Display summary
log "=== Setup Complete ==="
echo -e "${BLUE}"
echo "Mini PaaS VPS setup completed successfully!"
echo
echo "Installed components:"
echo "- Node.js $(node --version)"
echo "- npm $(npm --version)"
echo "- PM2"
echo "- Nginx"
echo "- PHP 8.1 + PHP-FPM"
echo "- Composer"
echo "- Certbot (Let's Encrypt)"
echo "- UFW Firewall"
echo "- Fail2ban"
echo "- AppArmor"
echo
echo "Useful commands:"
echo "- Health check: mini-paas-health"
echo "- Create backup: mini-paas-backup"
echo "- Check PM2 processes: sudo -u www-data pm2 list"
echo "- Check nginx status: systemctl status nginx"
echo "- View logs: tail -f /var/log/nginx/error.log"
echo
echo "Next steps:"
echo "1. Deploy your Mini PaaS application to this server"
echo "2. Configure your environment variables"
echo "3. Start deploying applications!"
echo -e "${NC}"

log "Setup script completed successfully!"