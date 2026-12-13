# Single-stage build: pure Node.js 22 with no compile step
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app

# Copy manifests first so dependency installation is cached across source edits
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi

# Copy application source, migrations, and static UI
COPY . .

EXPOSE 3000
CMD ["node", "--env-file-if-exists=.env", "src/server.js"]