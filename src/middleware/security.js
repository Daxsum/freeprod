const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const logger = require('../utils/logger');

// Rate limiting middleware
const createRateLimit = (windowMs = 15 * 60 * 1000, max = 100, message = 'Too many requests') => {
  return rateLimit({
    windowMs,
    max,
    message: { error: message },
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      logger.warn(`Rate limit exceeded for ${req.ip} on ${req.path}`);
      res.status(429).json({ error: message });
    }
  });
};

// API key authentication middleware
const apiKeyAuth = (req, res, next) => {
  const apiKey = req.headers['x-api-key'] || req.query.apiKey;
  
  if (!apiKey) {
    logger.warn(`Missing API key for ${req.ip} on ${req.path}`);
    return res.status(401).json({ error: 'API key required' });
  }

  // In production, you'd validate against a database
  const validApiKeys = process.env.VALID_API_KEYS?.split(',') || [];
  
  if (!validApiKeys.includes(apiKey)) {
    logger.warn(`Invalid API key attempt from ${req.ip} on ${req.path}`);
    return res.status(401).json({ error: 'Invalid API key' });
  }

  req.apiKey = apiKey;
  next();
};

// JWT authentication middleware
const jwtAuth = (req, res, next) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  
  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    logger.warn(`Invalid JWT token from ${req.ip}:`, error.message);
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};

// Input sanitization middleware
const sanitizeInput = (req, res, next) => {
  const sanitize = (obj) => {
    if (typeof obj !== 'object' || obj === null) return obj;
    
    for (const key in obj) {
      if (typeof obj[key] === 'string') {
        // Remove potentially dangerous characters
        obj[key] = obj[key]
          .replace(/[<>]/g, '') // Remove < >
          .replace(/javascript:/gi, '') // Remove javascript: protocol
          .replace(/on\w+\s*=/gi, '') // Remove event handlers
          .trim();
      } else if (typeof obj[key] === 'object') {
        sanitize(obj[key]);
      }
    }
    return obj;
  };

  if (req.body) req.body = sanitize(req.body);
  if (req.query) req.query = sanitize(req.query);
  if (req.params) req.params = sanitize(req.params);
  
  next();
};

// Domain validation middleware
const validateDomain = (req, res, next) => {
  const domain = req.body.domain || req.params.domain;
  
  if (!domain) {
    return next();
  }

  // Basic domain validation
  const domainRegex = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,61}[a-zA-Z0-9]?\\.[a-zA-Z]{2,}$/;
  
  if (!domainRegex.test(domain)) {
    logger.warn(`Invalid domain format: ${domain} from ${req.ip}`);
    return res.status(400).json({ error: 'Invalid domain format' });
  }

  // Check against blocked domains
  const blockedDomains = process.env.BLOCKED_DOMAINS?.split(',') || [];
  const blockedTlds = process.env.BLOCKED_TLDS?.split(',') || ['.tk', '.ml', '.ga', '.cf'];
  
  if (blockedDomains.includes(domain) || blockedTlds.some(tld => domain.endsWith(tld))) {
    logger.warn(`Blocked domain attempted: ${domain} from ${req.ip}`);
    return res.status(403).json({ error: 'Domain not allowed' });
  }

  next();
};

// Repository URL validation middleware
const validateRepoUrl = (req, res, next) => {
  const repoUrl = req.body.repoUrl;
  
  if (!repoUrl) {
    return next();
  }

  // Only allow GitHub, GitLab, and Bitbucket repositories
  const allowedHosts = [
    'github.com',
    'gitlab.com',
    'bitbucket.org'
  ];

  try {
    const url = new URL(repoUrl);
    
    if (!allowedHosts.includes(url.hostname)) {
      logger.warn(`Blocked repository host: ${url.hostname} from ${req.ip}`);
      return res.status(403).json({ error: 'Repository host not allowed' });
    }

    // Ensure it's a git repository URL
    if (!repoUrl.endsWith('.git') && !repoUrl.includes('/')) {
      logger.warn(`Invalid repository URL format: ${repoUrl} from ${req.ip}`);
      return res.status(400).json({ error: 'Invalid repository URL format' });
    }

  } catch (error) {
    logger.warn(`Invalid repository URL: ${repoUrl} from ${req.ip}`);
    return res.status(400).json({ error: 'Invalid repository URL' });
  }

  next();
};

// Audit logging middleware
const auditLog = (req, res, next) => {
  const start = Date.now();
  const originalSend = res.send;

  res.send = function(data) {
    const duration = Date.now() - start;
    
    logger.info('API Request', {
      method: req.method,
      url: req.originalUrl,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      statusCode: res.statusCode,
      duration: `${duration}ms`,
      apiKey: req.apiKey ? 'present' : 'none',
      user: req.user?.id || 'anonymous'
    });

    originalSend.call(this, data);
  };

  next();
};

// Security headers middleware (additional to helmet)
const additionalSecurityHeaders = (req, res, next) => {
  res.setHeader('X-API-Version', '1.0');
  res.setHeader('X-Rate-Limit-Remaining', res.get('X-RateLimit-Remaining') || 'unknown');
  next();
};

module.exports = {
  createRateLimit,
  apiKeyAuth,
  jwtAuth,
  sanitizeInput,
  validateDomain,
  validateRepoUrl,
  auditLog,
  additionalSecurityHeaders
};