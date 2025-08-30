# Multi-stage Dockerfile for Mini PaaS

FROM node:18-alpine AS builder

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

FROM node:18-alpine AS runtime

# Install system dependencies
RUN apk add --no-cache \
    openssh-client \
    git \
    curl \
    bash

# Create app user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S minipaas -u 1001

# Set working directory
WORKDIR /app

# Copy built application
COPY --from=builder /app/node_modules ./node_modules
COPY --chown=minipaas:nodejs . .

# Create logs directory
RUN mkdir -p logs && chown minipaas:nodejs logs

# Switch to app user
USER minipaas

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -f http://localhost:3000/health || exit 1

# Start application
CMD ["node", "src/server.js"]