const express = require('express');
const Joi = require('joi');
const DomainService = require('../services/domainService');
const logger = require('../utils/logger');

const router = express.Router();
const domainService = new DomainService();

const domainSchema = Joi.object({
  domain: Joi.string().domain().required()
});

const registrationSchema = Joi.object({
  domain: Joi.string().domain().required(),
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
  }).required()
});

const dnsSchema = Joi.object({
  domain: Joi.string().domain().required(),
  vpsIP: Joi.string().ip().required(),
  subdomain: Joi.string().optional().default('@')
});

router.post('/check', async (req, res) => {
  try {
    const { error, value } = domainSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const result = await domainService.checkAvailability(value.domain);
    res.json(result);
  } catch (error) {
    logger.error('Domain check error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/register', async (req, res) => {
  try {
    const { error, value } = registrationSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const result = await domainService.registerDomain(value.domain, value.registrant);
    res.json(result);
  } catch (error) {
    logger.error('Domain registration error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/dns/setup', async (req, res) => {
  try {
    const { error, value } = dnsSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const result = await domainService.addARecord(value.domain, value.vpsIP, value.subdomain);
    res.json(result);
  } catch (error) {
    logger.error('DNS setup error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/:domain/info', async (req, res) => {
  try {
    const { error, value } = domainSchema.validate({ domain: req.params.domain });
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const result = await domainService.getDomainInfo(value.domain);
    res.json(result);
  } catch (error) {
    logger.error('Domain info error:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;