# Separate worker image. The local Docker probe implements the same npm scripts.
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /workspace/alohris-automation

FROM base AS build
ARG APP_SOURCE=alohris-automation
COPY packages/ /workspace/packages/
RUN --mount=type=cache,target=/root/.npm if [ "$APP_SOURCE" = "alohris-automation" ]; then \
    for p in shared-types job-contracts database; do \
      (cd /workspace/packages/$p && npm ci --no-audit --no-fund && npm run build) || exit 1; \
    done; fi
COPY ${APP_SOURCE}/package.json ${APP_SOURCE}/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY ${APP_SOURCE}/ ./
RUN npm run build && npm prune --omit=dev --no-audit --no-fund
RUN if [ "$APP_SOURCE" = "alohris-automation" ]; then for p in shared-types job-contracts database; do \
      (cd /workspace/packages/$p && npm prune --omit=dev --no-audit --no-fund) || exit 1; \
    done; fi

FROM base AS production
ENV NODE_ENV=production
COPY --from=build /workspace/ /workspace/
RUN mkdir -p /var/lib/alohris/reports && chown node:node /var/lib/alohris/reports
USER node
HEALTHCHECK --interval=30s --timeout=10s --start-period=25s --retries=3 CMD ["npm", "run", "--silent", "healthcheck"]
CMD ["sh","-ec","if [ -f dist/server.js ]; then exec node dist/server.js; else exec node probe.mjs; fi"]
