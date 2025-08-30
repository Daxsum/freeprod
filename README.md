# Mini PaaS - Automated Deployment Service

A lightweight Platform-as-a-Service (PaaS) solution that automates domain registration, SSL certificate generation, and application deployment with support for multiple frameworks.

## Features

- **🌐 Domain Management**: Automated domain registration and DNS configuration via GoDaddy API
- **🔒 SSL Certificates**: Automatic SSL certificate generation using Let's Encrypt
- **⚙️ Framework Support**: Deploy Next.js, React, PHP, and static HTML applications
- **🔧 Nginx Configuration**: Automated reverse proxy and web server setup
- **📊 Process Management**: PM2-based process monitoring and management
- **🛡️ Security & Isolation**: User isolation, resource limits, and AppArmor profiles
- **📈 Monitoring**: Health checks, resource monitoring, and automated recovery
- **🚀 API-First**: RESTful API for all operations

## Supported Frameworks

| Framework | Description | Build Process | Server |
|-----------|-------------|---------------|--------|
| **Next.js** | React full-stack framework | `npm ci && npm run build` | PM2 + Node.js |
| **React** | Static SPA build | `npm ci && npm run build` | Nginx static |
| **PHP** | PHP applications | `composer install` | PHP-FPM + Nginx |
| **HTML/Static** | Static websites | Direct deployment | Nginx static |

## Quick Start

### 1. Prerequisites

- Ubuntu/Debian VPS with root access
- Node.js 18+ installed
- Domain registrar API access (GoDaddy)

### 2. Installation

```bash
git clone <repository>
cd mini-paas
npm install
```

### 3. Configuration

Copy and configure environment variables:

```bash
cp .env.example .env
```

Edit `.env` with your configuration:

```env
PORT=3000
NODE_ENV=production

# GoDaddy API Configuration
GODADDY_API_KEY=your_godaddy_api_key
GODADDY_API_SECRET=your_godaddy_api_secret

# VPS Configuration
VPS_HOST=your_vps_ip
VPS_USER=root
VPS_SSH_KEY_PATH=/path/to/your/ssh/key

# SSL Configuration
LETSENCRYPT_EMAIL=your_email@example.com

# Security
VALID_API_KEYS=your_api_key_1,your_api_key_2
JWT_SECRET=your_jwt_secret
```

### 4. VPS Setup

Run the automated setup script on your VPS:

```bash
npm run setup-vps
```

This will install and configure:
- Nginx
- PHP-FPM
- PM2
- Node.js
- Certbot
- UFW Firewall
- Required system packages

### 5. Start the Service

```bash
npm start
# or for development
npm run dev
```

## API Usage

### Deploy an Application

```bash
curl -X POST http://localhost:3000/api/deploy \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your_api_key" \
  -d '{
    "framework": "nextjs",
    "repoUrl": "https://github.com/user/nextjs-app.git",
    "domain": "myapp.com",
    "branch": "main",
    "registerDomain": false,
    "enableSSL": true,
    "enableIsolation": true,
    "resourceLimits": {
      "maxMemory": "512M",
      "maxCPU": "50",
      "maxProcesses": 50
    }
  }'
```

### Check Application Status

```bash
curl -X GET http://localhost:3000/api/status/myapp.com \
  -H "X-API-Key: your_api_key"
```

### Domain Operations

```bash
# Check domain availability
curl -X POST http://localhost:3000/api/domain/check \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your_api_key" \
  -d '{"domain": "example.com"}'

# Configure DNS
curl -X POST http://localhost:3000/api/domain/dns/setup \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your_api_key" \
  -d '{
    "domain": "example.com",
    "vpsIP": "1.2.3.4"
  }'
```

## Deployment Flow

1. **Domain Setup**: Check availability, register (if requested), configure DNS
2. **Security Setup**: Create isolated user, set resource limits, configure AppArmor
3. **Web Server**: Create Nginx configuration and web root directory
4. **Application**: Clone repository, install dependencies, build application
5. **Process Management**: Start application with PM2 (for Node.js apps)
6. **SSL Certificate**: Generate Let's Encrypt certificate and update Nginx
7. **Monitoring**: Start health checks and automated recovery

## Security Features

### User Isolation
- Dedicated system user per application
- Restricted file system access
- Process separation

### Resource Limits
- Memory limits (default: 512MB)
- CPU quotas (default: 50% of one core)
- Process limits (default: 50 processes)
- File handle limits

### Network Security
- UFW firewall configuration
- Only necessary ports exposed
- SSL/TLS encryption

### Application Security
- AppArmor profiles
- Input sanitization
- Rate limiting
- API key authentication

## Monitoring

The service includes built-in monitoring features:

- **Health Checks**: Automatic process recovery
- **Resource Monitoring**: Memory and CPU usage tracking
- **Log Management**: Automatic log rotation and cleanup
- **SSL Monitoring**: Certificate expiration warnings

### Monitoring Endpoints

```bash
# Get system metrics
curl -X GET http://localhost:3000/api/status/health/all \
  -H "X-API-Key: your_api_key"

# Get specific app status
curl -X GET http://localhost:3000/api/status/myapp.com \
  -H "X-API-Key: your_api_key"
```

## File Structure

```
mini-paas/
├── src/
│   ├── middleware/
│   │   └── security.js          # Security and validation middleware
│   ├── routes/
│   │   ├── deployment.js        # Main deployment orchestration
│   │   ├── domain.js            # Domain management API
│   │   └── status.js            # Status and monitoring API
│   ├── services/
│   │   ├── deploymentService.js # Application deployment logic
│   │   ├── domainService.js     # Domain registration and DNS
│   │   ├── isolationService.js  # Security and isolation
│   │   ├── monitoringService.js # Health checks and monitoring
│   │   ├── nginxService.js      # Web server configuration
│   │   └── sslService.js        # SSL certificate management
│   ├── utils/
│   │   └── logger.js            # Logging configuration
│   └── server.js                # Main application server
├── scripts/
│   └── setup-vps.sh             # VPS setup automation
├── examples/
│   └── api-examples.js          # API usage examples
└── package.json
```

## Configuration Options

### Framework-Specific Settings

**Next.js Applications:**
- Automatic `npm ci && npm run build`
- PM2 process management
- Environment variable support
- Port auto-detection

**React Applications:**
- Build to `build/` directory
- Static file serving via Nginx
- Optimized caching headers

**PHP Applications:**
- Composer dependency installation
- PHP-FPM integration
- Proper file permissions

**Static Sites:**
- Direct file deployment
- Optimized static asset serving
- Cache headers configuration

### Resource Limits

Configure per-application resource limits:

```json
{
  "resourceLimits": {
    "maxMemory": "1G",        // Maximum memory usage
    "maxCPU": "100",          // CPU percentage (100 = 1 full core)
    "maxProcesses": 100,      // Maximum number of processes
    "maxOpenFiles": 2048      // Maximum open file handles
  }
}
```

## Troubleshooting

### Common Issues

1. **SSH Connection Failed**
   - Verify VPS_HOST, VPS_USER, and SSH key path
   - Ensure SSH key has proper permissions (600)

2. **Domain Registration Failed**
   - Check GoDaddy API credentials
   - Verify domain availability
   - Ensure registrant information is complete

3. **SSL Certificate Failed**
   - Verify domain DNS points to VPS
   - Check Let's Encrypt rate limits
   - Ensure port 80 is accessible

4. **Application Won't Start**
   - Check application logs: `/var/log/pm2/`
   - Verify build process completed successfully
   - Check resource limits and available memory

### Logs

Application logs are stored in:
- Service logs: `logs/`
- PM2 application logs: `/var/log/pm2/`
- Nginx logs: `/var/log/nginx/`
- System logs: `/var/log/syslog`

### Health Checks

Monitor service health:

```bash
# Check all applications
curl -X GET http://localhost:3000/api/status/health/all

# Check specific application
curl -X GET http://localhost:3000/api/status/myapp.com
```

## Development

### Running Tests

```bash
npm test
```

### Development Mode

```bash
npm run dev
```

### Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

## License

MIT License - see LICENSE file for details

## Support

For issues and questions:
- Check the troubleshooting section
- Review logs for error details
- Open an issue on GitHub