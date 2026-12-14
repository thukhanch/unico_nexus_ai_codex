FROM node:24.22.3-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig*.json ./
COPY api api
COPY painel painel
RUN npm run build && npm prune --offline --omit=dev --no-audit --no-fund
FROM node:24.22.3-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY banco/migrate.mjs banco/migrate.mjs
COPY banco/runtime-config.cjs banco/runtime-config.cjs
COPY banco/migrations banco/migrations
COPY package.json ./
USER node
CMD ["sh","-ec","node banco/runtime-config.cjs && node banco/migrate.mjs && exec node dist/api/server.js"]
