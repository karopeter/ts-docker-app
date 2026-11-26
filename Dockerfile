# ---- Stage 1: build the TypeScript ----
FROM node:26-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build


# ---- Stage 2: small runtime image ----
FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4040
ENV DATA_DIR=/data
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
RUN mkdir -p /data && chown -R node:node /data
USER node
EXPOSE 4040
CMD ["node", "dist/index.js"]