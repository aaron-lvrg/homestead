# Built once, on whatever is doing the building, for every kind of processor: nothing in node_modules is compiled for one.
# npm under ARM emulation is slow, and sometimes never finishes.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json LICENSE ./
COPY server ./server
COPY shared ./shared
# so "node backup.js" and "node reset-password.js" work from /app, as the README and compose files have them
RUN ln -s server/backup.js server/reset-password.js ./
# pg_dump, for the backup container (backup.js). Same major version as the Postgres in the compose files
RUN apk upgrade --no-cache && apk add --no-cache postgresql17-client
# npm, yarn and corepack come with the base image. Nothing here runs them, and their own packages turn up in security scans
RUN rm -rf /usr/local/lib/node_modules /opt/yarn-* /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg /usr/local/bin/corepack
ENV NODE_ENV=production
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/api/health" >/dev/null || exit 1
CMD ["node", "server/index.js"]
