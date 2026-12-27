# Multi-stage production Dockerfile for VarlıkPulse
# Builds both the Expo Web/PWA mobile app AND the Node.js real-time backend
FROM node:24-alpine AS builder
WORKDIR /app

# 1. Build Backend
COPY backend/package*.json ./backend/
RUN npm --prefix backend install
COPY backend ./backend
RUN npm --prefix backend run build

# 2. Build Expo Web/PWA bundle
COPY mobile/package*.json ./mobile/
RUN npm --prefix mobile install --legacy-peer-deps
COPY mobile ./mobile
ENV EXPO_NO_TELEMETRY=1
RUN cd mobile && npx expo export --platform web --output-dir dist-web

# 3. Slim Production Runtime
FROM node:24-alpine AS runtime
WORKDIR /app/backend
ENV NODE_ENV=production
ENV PORT=4000

COPY backend/package*.json ./
RUN npm install --omit=dev
COPY --from=builder /app/backend/dist ./dist
COPY --from=builder /app/mobile/dist-web ../mobile/dist-web
COPY --from=builder /app/mobile/assets ../mobile/assets
COPY --from=builder /app/mobile/public ../mobile/public

EXPOSE 4000
CMD ["node", "dist/index.js"]
