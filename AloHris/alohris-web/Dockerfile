# Build from the AloHris root. Only the local migration overlay changes APP_SOURCE.
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /workspace/alohris-web

FROM base AS dependencies
ARG APP_SOURCE=alohris-web
COPY packages/ /workspace/packages/
RUN --mount=type=cache,target=/root/.npm if [ "$APP_SOURCE" = "alohris-web" ]; then \
    for p in shared-types job-contracts database; do \
      (cd /workspace/packages/$p && npm ci --no-audit --no-fund && npm run build) || exit 1; \
    done; fi
COPY ${APP_SOURCE}/package.json ${APP_SOURCE}/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

FROM dependencies AS source
COPY ${APP_SOURCE}/ ./
RUN mkdir -p public data/attendance-uploads .next && chown node:node . data data/attendance-uploads .next

FROM source AS development
RUN if [ -f tsconfig.json ]; then chown node:node tsconfig.json; fi
RUN chown -R node:node /workspace/alohris-web/src || test ! -d /workspace/alohris-web/src
# The original GeoPunch project generates its client inside app/generated.
RUN if [ -f prisma/schema.prisma ]; then ./node_modules/.bin/prisma generate; fi
ENV NODE_ENV=development
USER node
EXPOSE 3000
CMD ["npm", "run", "dev", "--", "--hostname", "0.0.0.0", "--port", "3000"]

FROM source AS build
# Generation may parse a URL. The build must never connect to a tenant database.
RUN DATABASE_URL=postgresql://build@127.0.0.1:5432/build npm run build
# Handle both a single package and outputFileTracingRoot at the workspace root.
RUN set -eu; mkdir /runtime; \
    if [ -f .next/standalone/alohris-web/server.js ]; then cp -a .next/standalone/. /runtime/; \
    else cp -a .next/standalone /runtime/alohris-web; fi; \
    test -f /runtime/alohris-web/server.js; \
    cp -r public /runtime/alohris-web/; cp -r .next/static /runtime/alohris-web/.next/

FROM base AS production
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /runtime/ /workspace/
RUN mkdir -p data/attendance-uploads && chown -R node:node data
USER node
EXPOSE 3000
CMD ["node", "server.js"]
