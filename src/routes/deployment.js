const express = require('express');
const Joi = require('joi');
const DomainService = require('../services/domainService');
const SSLService = require('../services/sslService');
const NginxService = require('../services/nginxService');
const DeploymentService = require('../services/deploymentService');
const IsolationService = require('../services/isolationService');
const logger = require('../utils/logger');
const { 
  createRateLimit, 
  apiKeyAuth, 
  sanitizeInput, 
  validateDomain, 
  validateRepoUrl, 
  auditLog 
} = require('../middleware/security');

const router = express.Router();

// Initialize services
const domainService = new DomainService();
const sslService = new SSLService();
const nginxService = new NginxService();
const deploymentService = new DeploymentService();
const isolationService = new IsolationService();

// Apply middleware
router.use(createRateLimit(15 * 60 * 1000, 50)); // 50 requests per 15 minutes
router.use(apiKeyAuth);
router.use(sanitizeInput);
router.use(auditLog);

// Validation schemas
const deploymentSchema = Joi.object({
  framework: Joi.string().valid('nextjs', 'react', 'php', 'html', 'static').required(),
  repoUrl: Joi.string().uri().required(),
  domain: Joi.string().domain().required(),
  branch: Joi.string().default('main'),
  registerDomain: Joi.boolean().default(false),
  enableSSL: Joi.boolean().default(true),
  enableIsolation: Joi.boolean().default(true),
  resourceLimits: Joi.object({
    maxMemory: Joi.string().default('512M'),
    maxCPU: Joi.string().default('50'),
    maxProcesses: Joi.number().default(50),
    maxOpenFiles: Joi.number().default(1024)
  }).optional(),
  registrant: Joi.object({
    nameFirst: Joi.string().required(),
    nameLast: Joi.string().required(),
    email: Joi.string().email().required(),
    phone: Joi.string().required(),
    organization: Joi.string().optional(),
    addressMailing: Joi.object({
      address1: Joi.string().required(),
      city: Joi.string().required(),
      state: Joi.string().required(),
      postalCode: Joi.string().required(),
      country: Joi.string().required()
    }).required()
  }).optional()
});

// Main deployment endpoint
router.post('/', validateDomain, validateRepoUrl, async (req, res) => {
  const deploymentId = `deploy_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  let rollbackSteps = [];

  try {
    const { error, value } = deploymentSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const {
      framework,
      repoUrl,
      domain,
      branch,
      registerDomain,
      enableSSL,
      enableIsolation,
      resourceLimits,
      registrant
    } = value;

    logger.info(`Starting deployment ${deploymentId} for ${domain}`, {
      framework,
      repoUrl,
      branch,
      registerDomain,
      enableSSL,
      enableIsolation
    });

    const deploymentResult = {
      deploymentId,
      domain,
      framework,
      steps: [],
      status: 'in_progress',
      startTime: new Date().toISOString()
    };

    // Step 1: Handle domain registration/DNS
    try {
      if (registerDomain) {
        if (!registrant) {
          throw new Error('Registrant information required for domain registration');
        }

        logger.info(`Checking domain availability for ${domain}`);
        const availability = await domainService.checkAvailability(domain);
        
        if (!availability.available) {
          throw new Error(`Domain ${domain} is not available for registration`);
        }

        logger.info(`Registering domain ${domain}`);
        const registration = await domainService.registerDomain(domain, registrant);
        deploymentResult.steps.push({
          step: 'domain_registration',
          status: 'completed',
          result: registration
        });
        rollbackSteps.push(() => domainService.revokeDomain?.(domain));

        // Wait for domain propagation
        await new Promise(resolve => setTimeout(resolve, 30000));
      }

      // Configure DNS A record
      logger.info(`Configuring DNS for ${domain}`);
      const dnsResult = await domainService.addARecord(domain, process.env.VPS_HOST);
      deploymentResult.steps.push({
        step: 'dns_configuration',
        status: 'completed',
        result: dnsResult
      });

    } catch (error) {
      deploymentResult.steps.push({
        step: 'domain_setup',
        status: 'failed',
        error: error.message
      });
      logger.error(`Domain setup failed for ${domain}:`, error);
      
      if (!registerDomain) {
        logger.info('Continuing with deployment assuming domain is properly configured');
      } else {
        throw error;
      }
    }

    // Step 2: Set up isolation (if enabled)
    if (enableIsolation) {
      try {
        logger.info(`Setting up isolation for ${domain}`);
        
        const userResult = await isolationService.createIsolatedUser(domain);
        rollbackSteps.push(() => isolationService.removeIsolation(domain));
        
        const limitsResult = await isolationService.setupResourceLimits(domain, resourceLimits);
        const permissionsResult = await isolationService.setupDirectoryPermissions(domain, `/var/www/${domain}`);
        
        deploymentResult.steps.push({
          step: 'isolation_setup',
          status: 'completed',
          result: { userResult, limitsResult, permissionsResult }
        });
      } catch (error) {
        deploymentResult.steps.push({
          step: 'isolation_setup',
          status: 'failed',
          error: error.message
        });
        logger.warn(`Isolation setup failed for ${domain}, continuing without isolation:`, error);
      }
    }

    // Step 3: Create web root and Nginx configuration
    logger.info(`Creating web root for ${domain}`);
    const webRootResult = await nginxService.createWebRoot(domain);
    rollbackSteps.push(() => nginxService.removeSite(domain));

    const nginxResult = await nginxService.createSiteConfig(domain, framework, null, false);
    await nginxService.enableSite(domain);

    deploymentResult.steps.push({
      step: 'nginx_setup',
      status: 'completed',
      result: { webRootResult, nginxResult }
    });

    // Step 4: Deploy application
    logger.info(`Deploying ${framework} application for ${domain}`);
    let appDeployResult;

    switch (framework) {
      case 'nextjs':
        appDeployResult = await deploymentService.deployNextJS(domain, repoUrl, branch);
        rollbackSteps.push(() => deploymentService.stopPM2Process(domain));
        break;
      case 'react':
        appDeployResult = await deploymentService.deployReact(domain, repoUrl, branch);
        break;
      case 'php':
        appDeployResult = await deploymentService.deployPHP(domain, repoUrl, branch);
        break;
      case 'html':
      case 'static':
        appDeployResult = await deploymentService.deployStatic(domain, repoUrl, branch);
        break;
      default:
        throw new Error(`Unsupported framework: ${framework}`);
    }

    deploymentResult.steps.push({
      step: 'application_deployment',
      status: 'completed',
      result: appDeployResult
    });

    // Step 5: Update Nginx configuration with correct port (if needed)
    if (appDeployResult.port) {
      logger.info(`Updating Nginx configuration with port ${appDeployResult.port}`);
      await nginxService.createSiteConfig(domain, framework, appDeployResult.port, false);
      await nginxService.reloadNginx();
      
      deploymentResult.steps.push({
        step: 'nginx_port_update',
        status: 'completed',
        result: { port: appDeployResult.port }
      });
    }

    // Step 6: SSL Certificate (if enabled)
    if (enableSSL) {
      try {
        logger.info(`Generating SSL certificate for ${domain}`);
        
        // First ensure certbot is installed
        await sslService.installCertbot();
        
        // Generate certificate
        const sslResult = await sslService.generateSSLCertificate(domain, `/var/www/${domain}`);
        
        // Update Nginx with SSL configuration
        await nginxService.createSiteConfig(domain, framework, appDeployResult.port, true);
        await nginxService.reloadNginx();
        
        deploymentResult.steps.push({
          step: 'ssl_setup',
          status: 'completed',
          result: sslResult
        });
      } catch (error) {
        deploymentResult.steps.push({
          step: 'ssl_setup',
          status: 'failed',
          error: error.message
        });
        logger.warn(`SSL setup failed for ${domain}:`, error);
      }
    }

    // Final status
    deploymentResult.status = 'completed';
    deploymentResult.endTime = new Date().toISOString();
    deploymentResult.url = enableSSL ? `https://${domain}` : `http://${domain}`;

    logger.info(`Deployment ${deploymentId} completed successfully for ${domain}`);
    
    res.json({
      success: true,
      deployment: deploymentResult,
      message: 'Application deployed successfully'
    });

  } catch (error) {
    logger.error(`Deployment ${deploymentId} failed:`, error);

    // Rollback on failure
    logger.info(`Rolling back deployment ${deploymentId}`);
    for (const rollbackStep of rollbackSteps.reverse()) {
      try {
        await rollbackStep();
      } catch (rollbackError) {
        logger.error('Rollback step failed:', rollbackError);
      }
    }

    const deploymentResult = {
      deploymentId,
      domain: req.body.domain,
      framework: req.body.framework,
      status: 'failed',
      error: error.message,
      endTime: new Date().toISOString()
    };

    res.status(500).json({
      success: false,
      deployment: deploymentResult,
      error: error.message
    });
  }
});

// Get deployment status
router.get('/:domain/status', validateDomain, async (req, res) => {
  try {
    const domain = req.params.domain;
    
    const [deploymentStatus, isolationStatus] = await Promise.all([
      deploymentService.getDeploymentStatus(domain),
      isolationService.getIsolationStatus(domain).catch(() => ({ success: false, message: 'Isolation not enabled' }))
    ]);

    res.json({
      domain,
      deployment: deploymentStatus,
      isolation: isolationStatus
    });
  } catch (error) {
    logger.error('Status check error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Update deployment
router.put('/:domain', validateDomain, validateRepoUrl, async (req, res) => {
  try {
    const domain = req.params.domain;
    const { repoUrl, branch = 'main' } = req.body;

    logger.info(`Updating deployment for ${domain}`);

    // Get current deployment info to determine framework
    const currentStatus = await deploymentService.getDeploymentStatus(domain);
    if (currentStatus.status === 'not_running') {
      return res.status(404).json({ error: 'Deployment not found' });
    }

    // Redeploy with new code
    // This is a simplified update - in production you might want more sophisticated strategies
    const deployResult = await deploymentService.cloneRepository(repoUrl, domain, branch);
    await deploymentService.restartDeployment(domain);

    res.json({
      success: true,
      domain,
      message: 'Deployment updated successfully',
      result: deployResult
    });
  } catch (error) {
    logger.error('Update deployment error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Delete deployment
router.delete('/:domain', validateDomain, async (req, res) => {
  try {
    const domain = req.params.domain;

    logger.info(`Deleting deployment for ${domain}`);

    const results = await Promise.allSettled([
      deploymentService.removeDeployment(domain),
      nginxService.removeSite(domain),
      isolationService.removeIsolation(domain),
      sslService.revokeCertificate?.(domain)
    ]);

    const errors = results
      .filter(result => result.status === 'rejected')
      .map(result => result.reason.message);

    if (errors.length > 0) {
      logger.warn(`Some cleanup steps failed for ${domain}:`, errors);
    }

    res.json({
      success: true,
      domain,
      message: 'Deployment removed successfully',
      warnings: errors.length > 0 ? errors : undefined
    });
  } catch (error) {
    logger.error('Delete deployment error:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;