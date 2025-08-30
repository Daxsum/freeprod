/**
 * Mini PaaS API Usage Examples
 * 
 * This file contains practical examples of how to use the Mini PaaS API
 * for different deployment scenarios.
 */

const axios = require('axios');

// Configuration
const API_BASE_URL = 'http://localhost:3000/api';
const API_KEY = 'your_api_key_here';

// Create axios instance with default headers
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'X-API-Key': API_KEY,
    'Content-Type': 'application/json'
  }
});

// Example 1: Deploy a Next.js application
async function deployNextJSApp() {
  try {
    console.log('🚀 Deploying Next.js application...');
    
    const response = await api.post('/deploy', {
      framework: 'nextjs',
      repoUrl: 'https://github.com/vercel/next.js.git',
      domain: 'my-nextjs-app.com',
      branch: 'canary',
      registerDomain: false,
      enableSSL: true,
      enableIsolation: true,
      resourceLimits: {
        maxMemory: '1G',
        maxCPU: '100',
        maxProcesses: 100,
        maxOpenFiles: 2048
      }
    });
    
    console.log('✅ Deployment successful:', response.data);
    return response.data;
  } catch (error) {
    console.error('❌ Deployment failed:', error.response?.data || error.message);
    throw error;
  }
}

// Example 2: Deploy a React SPA
async function deployReactApp() {
  try {
    console.log('🚀 Deploying React application...');
    
    const response = await api.post('/deploy', {
      framework: 'react',
      repoUrl: 'https://github.com/facebook/create-react-app.git',
      domain: 'my-react-app.com',
      branch: 'main',
      registerDomain: false,
      enableSSL: true,
      enableIsolation: true
    });
    
    console.log('✅ Deployment successful:', response.data);
    return response.data;
  } catch (error) {
    console.error('❌ Deployment failed:', error.response?.data || error.message);
    throw error;
  }
}

// Example 3: Deploy a PHP application
async function deployPHPApp() {
  try {
    console.log('🚀 Deploying PHP application...');
    
    const response = await api.post('/deploy', {
      framework: 'php',
      repoUrl: 'https://github.com/laravel/laravel.git',
      domain: 'my-php-app.com',
      branch: 'main',
      registerDomain: false,
      enableSSL: true,
      enableIsolation: true,
      resourceLimits: {
        maxMemory: '512M',
        maxCPU: '50',
        maxProcesses: 50
      }
    });
    
    console.log('✅ Deployment successful:', response.data);
    return response.data;
  } catch (error) {
    console.error('❌ Deployment failed:', error.response?.data || error.message);
    throw error;
  }
}

// Example 4: Deploy with domain registration
async function deployWithDomainRegistration() {
  try {
    console.log('🚀 Deploying with domain registration...');
    
    const response = await api.post('/deploy', {
      framework: 'nextjs',
      repoUrl: 'https://github.com/user/my-app.git',
      domain: 'new-domain.com',
      branch: 'main',
      registerDomain: true, // This will register the domain
      enableSSL: true,
      enableIsolation: true,
      registrant: {
        nameFirst: 'John',
        nameLast: 'Doe',
        email: 'john@example.com',
        phone: '+1.1234567890',
        organization: 'Example Corp',
        addressMailing: {
          address1: '123 Main St',
          city: 'Anytown',
          state: 'CA',
          postalCode: '12345',
          country: 'US'
        }
      }
    });
    
    console.log('✅ Deployment with domain registration successful:', response.data);
    return response.data;
  } catch (error) {
    console.error('❌ Deployment failed:', error.response?.data || error.message);
    throw error;
  }
}

// Example 5: Check domain availability
async function checkDomainAvailability(domain) {
  try {
    console.log(`🔍 Checking availability for ${domain}...`);
    
    const response = await api.post('/domain/check', {
      domain: domain
    });
    
    console.log('✅ Domain check result:', response.data);
    return response.data;
  } catch (error) {
    console.error('❌ Domain check failed:', error.response?.data || error.message);
    throw error;
  }
}

// Example 6: Configure DNS for existing domain
async function configureDNS(domain, vpsIP) {
  try {
    console.log(`🌐 Configuring DNS for ${domain}...`);
    
    const response = await api.post('/domain/dns/setup', {
      domain: domain,
      vpsIP: vpsIP
    });
    
    console.log('✅ DNS configuration successful:', response.data);
    return response.data;
  } catch (error) {
    console.error('❌ DNS configuration failed:', error.response?.data || error.message);
    throw error;
  }
}

// Example 7: Check application status
async function checkAppStatus(domain) {
  try {
    console.log(`📊 Checking status for ${domain}...`);
    
    const response = await api.get(`/status/${domain}`);
    
    console.log('✅ Status check result:', response.data);
    return response.data;
  } catch (error) {
    console.error('❌ Status check failed:', error.response?.data || error.message);
    throw error;
  }
}

// Example 8: Get health status of all applications
async function getHealthStatus() {
  try {
    console.log('🏥 Getting health status of all applications...');
    
    const response = await api.get('/status/health/all');
    
    console.log('✅ Health status:', response.data);
    return response.data;
  } catch (error) {
    console.error('❌ Health status check failed:', error.response?.data || error.message);
    throw error;
  }
}

// Example 9: Restart an application
async function restartApp(domain) {
  try {
    console.log(`🔄 Restarting ${domain}...`);
    
    const response = await api.post(`/status/${domain}/restart`);
    
    console.log('✅ Restart successful:', response.data);
    return response.data;
  } catch (error) {
    console.error('❌ Restart failed:', error.response?.data || error.message);
    throw error;
  }
}

// Example 10: Update an application
async function updateApp(domain, repoUrl, branch = 'main') {
  try {
    console.log(`🔄 Updating ${domain}...`);
    
    const response = await api.put(`/deploy/${domain}`, {
      repoUrl: repoUrl,
      branch: branch
    });
    
    console.log('✅ Update successful:', response.data);
    return response.data;
  } catch (error) {
    console.error('❌ Update failed:', error.response?.data || error.message);
    throw error;
  }
}

// Example 11: Remove an application
async function removeApp(domain) {
  try {
    console.log(`🗑️  Removing ${domain}...`);
    
    const response = await api.delete(`/deploy/${domain}`);
    
    console.log('✅ Removal successful:', response.data);
    return response.data;
  } catch (error) {
    console.error('❌ Removal failed:', error.response?.data || error.message);
    throw error;
  }
}

// Example 12: Bulk deployment workflow
async function bulkDeploymentWorkflow() {
  const apps = [
    {
      name: 'frontend',
      framework: 'react',
      repoUrl: 'https://github.com/user/frontend.git',
      domain: 'frontend.example.com'
    },
    {
      name: 'api',
      framework: 'nextjs',
      repoUrl: 'https://github.com/user/api.git',
      domain: 'api.example.com'
    },
    {
      name: 'admin',
      framework: 'php',
      repoUrl: 'https://github.com/user/admin.git',
      domain: 'admin.example.com'
    }
  ];

  console.log('🚀 Starting bulk deployment...');

  for (const app of apps) {
    try {
      console.log(`Deploying ${app.name}...`);
      
      const result = await api.post('/deploy', {
        framework: app.framework,
        repoUrl: app.repoUrl,
        domain: app.domain,
        enableSSL: true,
        enableIsolation: true
      });
      
      console.log(`✅ ${app.name} deployed successfully`);
      
      // Wait a bit between deployments to avoid overwhelming the server
      await new Promise(resolve => setTimeout(resolve, 5000));
      
    } catch (error) {
      console.error(`❌ Failed to deploy ${app.name}:`, error.response?.data || error.message);
    }
  }
  
  console.log('🏁 Bulk deployment completed');
}

// Example 13: Complete deployment pipeline
async function completeDeploymentPipeline() {
  const domain = 'my-awesome-app.com';
  const repoUrl = 'https://github.com/user/my-awesome-app.git';
  
  try {
    // Step 1: Check domain availability
    console.log('Step 1: Checking domain availability...');
    const availability = await checkDomainAvailability(domain);
    
    if (!availability.available && !process.env.SKIP_DOMAIN_CHECK) {
      throw new Error(`Domain ${domain} is not available`);
    }
    
    // Step 2: Deploy the application
    console.log('Step 2: Deploying application...');
    const deployment = await api.post('/deploy', {
      framework: 'nextjs',
      repoUrl: repoUrl,
      domain: domain,
      branch: 'production',
      registerDomain: false,
      enableSSL: true,
      enableIsolation: true,
      resourceLimits: {
        maxMemory: '1G',
        maxCPU: '75',
        maxProcesses: 75
      }
    });
    
    console.log('✅ Application deployed');
    
    // Step 3: Wait for deployment to stabilize
    console.log('Step 3: Waiting for deployment to stabilize...');
    await new Promise(resolve => setTimeout(resolve, 30000)); // Wait 30 seconds
    
    // Step 4: Health check
    console.log('Step 4: Performing health check...');
    const status = await checkAppStatus(domain);
    
    if (status.deployment.status !== 'online') {
      throw new Error(`Application is not online: ${status.deployment.status}`);
    }
    
    console.log('✅ Pipeline completed successfully!');
    console.log(`🌐 Application is live at: https://${domain}`);
    
    return {
      domain,
      url: `https://${domain}`,
      deployment,
      status
    };
    
  } catch (error) {
    console.error('❌ Pipeline failed:', error.message);
    
    // Cleanup on failure
    try {
      console.log('🧹 Cleaning up failed deployment...');
      await removeApp(domain);
      console.log('✅ Cleanup completed');
    } catch (cleanupError) {
      console.error('❌ Cleanup failed:', cleanupError.message);
    }
    
    throw error;
  }
}

// Export all functions for use in other scripts
module.exports = {
  deployNextJSApp,
  deployReactApp,
  deployPHPApp,
  deployWithDomainRegistration,
  checkDomainAvailability,
  configureDNS,
  checkAppStatus,
  getHealthStatus,
  restartApp,
  updateApp,
  removeApp,
  bulkDeploymentWorkflow,
  completeDeploymentPipeline
};

// If running directly, execute a demo
if (require.main === module) {
  async function demo() {
    console.log('🎯 Mini PaaS API Demo');
    console.log('====================\n');
    
    try {
      // Run a simple demo
      await checkDomainAvailability('example-demo.com');
      await getHealthStatus();
      
      console.log('\n✅ Demo completed successfully!');
      console.log('💡 Modify the examples above to fit your use case.');
      
    } catch (error) {
      console.error('\n❌ Demo failed:', error.message);
      console.log('💡 Make sure the Mini PaaS server is running and your API key is valid.');
    }
  }
  
  demo();
}