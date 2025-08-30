#!/bin/bash

# Mini PaaS API Test Script
# Make sure to set your API key and server URL

API_BASE="http://localhost:3000"
API_KEY="your_api_key_here"

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo -e "${YELLOW}🧪 Mini PaaS API Test Suite${NC}"
echo "=================================="

# Test 1: Health Check
echo -e "\n${YELLOW}1. Testing health check...${NC}"
response=$(curl -s -w "\n%{http_code}" "$API_BASE/health")
http_code=$(echo "$response" | tail -n1)
body=$(echo "$response" | head -n -1)

if [ "$http_code" -eq 200 ]; then
    echo -e "${GREEN}✅ Health check passed${NC}"
    echo "$body" | jq . 2>/dev/null || echo "$body"
else
    echo -e "${RED}❌ Health check failed (HTTP $http_code)${NC}"
    echo "$body"
fi

# Test 2: Domain Check
echo -e "\n${YELLOW}2. Testing domain availability check...${NC}"
response=$(curl -s -w "\n%{http_code}" -X POST "$API_BASE/api/domain/check" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{"domain": "test-domain-123456.com"}')

http_code=$(echo "$response" | tail -n1)
body=$(echo "$response" | head -n -1)

if [ "$http_code" -eq 200 ]; then
    echo -e "${GREEN}✅ Domain check passed${NC}"
    echo "$body" | jq . 2>/dev/null || echo "$body"
else
    echo -e "${RED}❌ Domain check failed (HTTP $http_code)${NC}"
    echo "$body"
fi

# Test 3: Simple Static Deployment
echo -e "\n${YELLOW}3. Testing static site deployment...${NC}"
DOMAIN="test-static-$(date +%s).local"

response=$(curl -s -w "\n%{http_code}" -X POST "$API_BASE/api/deploy" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d "{
    \"framework\": \"static\",
    \"repoUrl\": \"https://github.com/octocat/Hello-World.git\",
    \"domain\": \"$DOMAIN\",
    \"branch\": \"master\",
    \"registerDomain\": false,
    \"enableSSL\": false,
    \"enableIsolation\": false
  }")

http_code=$(echo "$response" | tail -n1)
body=$(echo "$response" | head -n -1)

if [ "$http_code" -eq 200 ]; then
    echo -e "${GREEN}✅ Static deployment initiated${NC}"
    echo "$body" | jq . 2>/dev/null || echo "$body"
    
    # Wait a bit and check status
    echo -e "\n${YELLOW}   Waiting 10 seconds then checking status...${NC}"
    sleep 10
    
    status_response=$(curl -s "$API_BASE/api/status/$DOMAIN" -H "X-API-Key: $API_KEY")
    echo -e "${GREEN}   Status check:${NC}"
    echo "$status_response" | jq . 2>/dev/null || echo "$status_response"
    
else
    echo -e "${RED}❌ Static deployment failed (HTTP $http_code)${NC}"
    echo "$body"
fi

# Test 4: Health Status Check
echo -e "\n${YELLOW}4. Testing health status...${NC}"
response=$(curl -s -w "\n%{http_code}" "$API_BASE/api/status/health/all" \
  -H "X-API-Key: $API_KEY")

http_code=$(echo "$response" | tail -n1)
body=$(echo "$response" | head -n -1)

if [ "$http_code" -eq 200 ]; then
    echo -e "${GREEN}✅ Health status check passed${NC}"
    echo "$body" | jq . 2>/dev/null || echo "$body"
else
    echo -e "${RED}❌ Health status check failed (HTTP $http_code)${NC}"
    echo "$body"
fi

echo -e "\n${YELLOW}🏁 Test suite completed!${NC}"
echo "=================================="
echo -e "${YELLOW}💡 Tips:${NC}"
echo "- Update API_KEY variable with your actual API key"
echo "- Make sure Mini PaaS server is running on port 3000"
echo "- Check server logs if any tests fail"
echo "- For real deployments, use actual domains and enable SSL"