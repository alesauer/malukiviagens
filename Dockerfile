# Multi-stage Dockerfile for Maluki Viagens (TanStack Start / Node.js)
FROM node:22-alpine AS builder

WORKDIR /app

# Install build dependencies (força IPv4 para evitar timeouts DNS na VPS + cache BuildKit + npm ci)
COPY package.json package-lock.json* bun.lock* ./
RUN --mount=type=cache,target=/root/.npm \
    NODE_OPTIONS="--dns-result-order=ipv4first" npm ci --legacy-peer-deps --no-audit --no-fund

# Copy project files
COPY . .

# Build application with node-server preset
ENV NODE_ENV=production
ENV NITRO_PRESET=node-server
RUN npm run build

# Production image
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0

# Copy built artifacts from builder stage
COPY --from=builder /app/.output ./.output
COPY --from=builder /app/package.json ./package.json

EXPOSE 3000

CMD ["node", ".output/server/index.mjs"]

