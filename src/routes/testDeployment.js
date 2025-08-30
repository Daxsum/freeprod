const express = require('express');
const Joi = require('joi');
const MockDeploymentService = require('../services/mockDeploymentService');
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
const mockDeploymentService = new MockDeploymentService();

// Only available in development mode
if (process.env.NODE_ENV !== 'development') {
  router.use((req, res) => {
    res.status(404).json({ error: 'Test endpoints only available in development mode' });
  });
} else {
  // Development mode - set up all the routes

// Apply middleware
router.use(createRateLimit(15 * 60 * 1000, 100)); // More lenient for testing
router.use(apiKeyAuth);
router.use(sanitizeInput);
router.use(auditLog);

// Validation schemas
const deploymentSchema = Joi.object({
  framework: Joi.string().valid('nextjs', 'react', 'php', 'html', 'static').required(),
  repoUrl: Joi.string().uri().required(),
  domain: Joi.string().domain().required(),
  branch: Joi.string().default('main')
});

// Mock deployment endpoint
router.post('/', validateDomain, validateRepoUrl, async (req, res) => {
  const deploymentId = `test_deploy_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

  try {
    const { error, value } = deploymentSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const { framework, repoUrl, domain, branch } = value;

    logger.info(`Starting TEST deployment ${deploymentId} for ${domain}`, {
      framework, repoUrl, branch
    });

    const deploymentResult = {
      deploymentId,
      domain,
      framework,
      steps: [],
      status: 'in_progress',
      startTime: new Date().toISOString(),
      testMode: true
    };

    // Mock deployment steps
    let appDeployResult;

    switch (framework) {
      case 'nextjs':
        appDeployResult = await mockDeploymentService.deployNextJS(domain, repoUrl, branch);
        break;
      case 'react':
        appDeployResult = await mockDeploymentService.deployReact(domain, repoUrl, branch);
        break;
      case 'php':
        appDeployResult = await mockDeploymentService.deployPHP(domain, repoUrl, branch);
        break;
      case 'html':
      case 'static':
        appDeployResult = await mockDeploymentService.deployStatic(domain, repoUrl, branch);
        break;
      default:
        throw new Error(`Unsupported framework: ${framework}`);
    }

    deploymentResult.steps = [
      {
        step: 'mock_web_root_creation',
        status: 'completed',
        result: { message: 'Mock web root created' }
      },
      {
        step: 'mock_application_deployment',
        status: 'completed',
        result: appDeployResult
      },
      {
        step: 'mock_nginx_configuration',
        status: 'completed',
        result: { message: 'Mock Nginx config created' }
      }
    ];

    deploymentResult.status = 'completed';
    deploymentResult.endTime = new Date().toISOString();
    deploymentResult.url = `http://${domain}`;

    logger.info(`TEST deployment ${deploymentId} completed successfully for ${domain}`);
    
    res.json({
      success: true,
      deployment: deploymentResult,
      message: 'Test deployment completed successfully (no actual deployment occurred)',
      note: 'This is a mock deployment for testing the API. No real infrastructure was created.'
    });

  } catch (error) {
    logger.error(`TEST deployment ${deploymentId} failed:`, error);

    res.status(500).json({
      success: false,
      deploymentId,
      domain: req.body.domain,
      framework: req.body.framework,
      status: 'failed',
      error: error.message,
      endTime: new Date().toISOString(),
      testMode: true
    });
  }
});

// Get mock deployment status
router.get('/:domain/status', validateDomain, async (req, res) => {
  try {
    const domain = req.params.domain;
    const status = await mockDeploymentService.getDeploymentStatus(domain);
    
    res.json({
      ...status,
      testMode: true,
      note: 'This is mock data for testing'
    });
  } catch (error) {
    logger.error('Mock status check error:', error);
    res.status(500).json({ error: error.message, testMode: true });
  }
});

// List all mock deployments
router.get('/list', async (req, res) => {
  try {
    const deployments = mockDeploymentService.getAllDeployments();
    
    res.json({
      deployments,
      count: deployments.length,
      testMode: true,
      message: 'Mock deployment list'
    });
  } catch (error) {
    logger.error('Mock deployment list error:', error);
    res.status(500).json({ error: error.message, testMode: true });
  }
});

// Mock restart
router.post('/:domain/restart', validateDomain, async (req, res) => {
  try {
    const domain = req.params.domain;
    const result = await mockDeploymentService.restartDeployment(domain);
    
    res.json({
      ...result,
      testMode: true
    });
  } catch (error) {
    logger.error('Mock restart error:', error);
    res.status(500).json({ error: error.message, testMode: true });
  }
});

// Mock removal
router.delete('/:domain', validateDomain, async (req, res) => {
  try {
    const domain = req.params.domain;
    const result = await mockDeploymentService.removeDeployment(domain);
    
    res.json({
      ...result,
      testMode: true
    });
  } catch (error) {
    logger.error('Mock removal error:', error);
    res.status(500).json({ error: error.message, testMode: true });
  }
});

} // End of development mode else block

module.exports = router;