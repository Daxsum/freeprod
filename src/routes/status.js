const express = require('express');
const Joi = require('joi');
const DeploymentService = require('../services/deploymentService');
const logger = require('../utils/logger');

const router = express.Router();
const deploymentService = new DeploymentService();

const domainSchema = Joi.object({
  domain: Joi.string().domain().required()
});

router.get('/:domain', async (req, res) => {
  try {
    const { error, value } = domainSchema.validate({ domain: req.params.domain });
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const status = await deploymentService.getDeploymentStatus(value.domain);
    res.json(status);
  } catch (error) {
    logger.error('Status check error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/:domain/restart', async (req, res) => {
  try {
    const { error, value } = domainSchema.validate({ domain: req.params.domain });
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const result = await deploymentService.restartDeployment(value.domain);
    res.json(result);
  } catch (error) {
    logger.error('Restart error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/:domain/stop', async (req, res) => {
  try {
    const { error, value } = domainSchema.validate({ domain: req.params.domain });
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const result = await deploymentService.stopPM2Process(value.domain);
    res.json(result);
  } catch (error) {
    logger.error('Stop error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:domain', async (req, res) => {
  try {
    const { error, value } = domainSchema.validate({ domain: req.params.domain });
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const result = await deploymentService.removeDeployment(value.domain);
    res.json(result);
  } catch (error) {
    logger.error('Remove deployment error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/health/all', async (req, res) => {
  try {
    const result = await deploymentService.executeSSHCommand('pm2 jlist');
    const processes = JSON.parse(result.stdout || '[]');
    
    const healthStatus = processes.map(proc => ({
      domain: proc.name,
      status: proc.pm2_env.status,
      uptime: proc.pm2_env.pm_uptime,
      restarts: proc.pm2_env.restart_time,
      memory: proc.monit.memory,
      cpu: proc.monit.cpu
    }));

    res.json({ 
      totalApps: processes.length,
      runningApps: processes.filter(p => p.pm2_env.status === 'online').length,
      apps: healthStatus 
    });
  } catch (error) {
    logger.error('Health check error:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;