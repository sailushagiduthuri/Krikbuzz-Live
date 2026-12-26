# Multi-stage build for Krikbuzz Live (React SPA + Node Express/WS server)
FROM node:24-slim AS client-builder
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
RUN npm run build

FROM node:24-slim AS production
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001

COPY package.json ./
COPY server/package*.json ./server/
RUN npm --prefix server ci --omit=dev --no-audit --no-fund

COPY server/ ./server/
COPY --from=client-builder /app/client/dist ./client/dist

RUN mkdir -p /app/data
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/src/index.js"]
