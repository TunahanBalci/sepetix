FROM node:18-alpine

WORKDIR /app

# Install dependencies
RUN apk add --no-cache curl su-exec

# Copy package files and entrypoint
COPY package*.json ./

# Install npm dependencies
RUN npm install

# Copy application code
COPY . .

# Expose port and set entrypoint
EXPOSE 3800
CMD ["npm", "start"]

# Health checkW
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -f http://localhost:3800/health || exit 1

