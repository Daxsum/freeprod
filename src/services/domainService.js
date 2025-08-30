const axios = require('axios');
const logger = require('../utils/logger');

class DomainService {
  constructor() {
    this.apiKey = process.env.GODADDY_API_KEY;
    this.apiSecret = process.env.GODADDY_API_SECRET;
    this.baseURL = process.env.GODADDY_API_URL || 'https://api.godaddy.com';
    
    if (!this.apiKey || !this.apiSecret) {
      logger.warn('GoDaddy API credentials not found. Domain operations will be limited.');
    }
  }

  getHeaders() {
    return {
      'Authorization': `sso-key ${this.apiKey}:${this.apiSecret}`,
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    };
  }

  async checkAvailability(domain) {
    try {
      if (!this.apiKey || !this.apiSecret) {
        throw new Error('GoDaddy API credentials not configured');
      }

      const response = await axios.get(
        `${this.baseURL}/v1/domains/available?domain=${domain}`,
        { headers: this.getHeaders() }
      );

      logger.info(`Domain availability check for ${domain}:`, response.data);
      return {
        domain,
        available: response.data.available,
        price: response.data.price,
        currency: response.data.currency,
        period: response.data.period
      };
    } catch (error) {
      logger.error(`Error checking domain availability for ${domain}:`, error.message);
      throw new Error(`Failed to check domain availability: ${error.message}`);
    }
  }

  async registerDomain(domain, registrantInfo) {
    try {
      if (!this.apiKey || !this.apiSecret) {
        throw new Error('GoDaddy API credentials not configured');
      }

      const purchaseData = {
        domain: domain,
        nameServers: registrantInfo.nameServers || [],
        renewAuto: true,
        privacy: true,
        consent: {
          agreementKeys: ['DNRA'],
          agreedAt: new Date().toISOString(),
          agreedBy: registrantInfo.email
        },
        contactAdmin: registrantInfo,
        contactBilling: registrantInfo,
        contactRegistrant: registrantInfo,
        contactTech: registrantInfo
      };

      const response = await axios.post(
        `${this.baseURL}/v1/domains/purchase`,
        purchaseData,
        { headers: this.getHeaders() }
      );

      logger.info(`Domain registration response for ${domain}:`, response.data);
      return {
        domain,
        orderId: response.data.orderId,
        status: 'registered',
        message: 'Domain registered successfully'
      };
    } catch (error) {
      logger.error(`Error registering domain ${domain}:`, error.message);
      throw new Error(`Failed to register domain: ${error.message}`);
    }
  }

  async updateDNSRecords(domain, records) {
    try {
      if (!this.apiKey || !this.apiSecret) {
        throw new Error('GoDaddy API credentials not configured');
      }

      const response = await axios.put(
        `${this.baseURL}/v1/domains/${domain}/records`,
        records,
        { headers: this.getHeaders() }
      );

      logger.info(`DNS records updated for ${domain}`);
      return {
        domain,
        status: 'updated',
        message: 'DNS records updated successfully'
      };
    } catch (error) {
      logger.error(`Error updating DNS records for ${domain}:`, error.message);
      throw new Error(`Failed to update DNS records: ${error.message}`);
    }
  }

  async addARecord(domain, vpsIP, subdomain = '@') {
    try {
      const records = [
        {
          type: 'A',
          name: subdomain,
          data: vpsIP,
          ttl: 3600
        }
      ];

      if (subdomain === '@') {
        records.push({
          type: 'A',
          name: 'www',
          data: vpsIP,
          ttl: 3600
        });
      }

      return await this.updateDNSRecords(domain, records);
    } catch (error) {
      logger.error(`Error adding A record for ${domain}:`, error.message);
      throw error;
    }
  }

  async getDomainInfo(domain) {
    try {
      if (!this.apiKey || !this.apiSecret) {
        throw new Error('GoDaddy API credentials not configured');
      }

      const response = await axios.get(
        `${this.baseURL}/v1/domains/${domain}`,
        { headers: this.getHeaders() }
      );

      return response.data;
    } catch (error) {
      logger.error(`Error getting domain info for ${domain}:`, error.message);
      throw new Error(`Failed to get domain info: ${error.message}`);
    }
  }
}

module.exports = DomainService;