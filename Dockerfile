# Single-stage build: pure Node.js 22 with no compile step
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app

# Copy manifests first so dependency installation is cached across source edits
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# Copy application source, migrations, and static UI
COPY . .

EXPOSE 3000
CMD ["npm", "start"]
