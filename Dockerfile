FROM node:20-slim

WORKDIR /app

# Install dependencies first for better layer caching.
COPY package*.json ./
RUN npm ci

# Build the TypeScript, then drop dev dependencies to slim the image.
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# Config is mounted at runtime; data and feeds live on volumes.
VOLUME ["/app/data", "/app/feeds"]

ENTRYPOINT ["node", "dist/index.js"]
CMD ["watch", "-c", "/app/pagepulse.yaml"]
