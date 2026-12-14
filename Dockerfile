FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV CI=true
RUN npm install --global pnpm@10.15.0 && npm cache clean --force
WORKDIR /app

FROM base AS dependencies
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/ai/package.json packages/ai/
COPY packages/data/package.json packages/data/
COPY packages/domain/package.json packages/domain/
COPY packages/infra/package.json packages/infra/
COPY packages/jobs/package.json packages/jobs/
COPY packages/processing/package.json packages/processing/
COPY packages/services/package.json packages/services/
COPY packages/data/prisma packages/data/prisma
ENV DATABASE_URL=postgresql://placeholder:placeholder@localhost:5432/placeholder
RUN pnpm install --frozen-lockfile

FROM dependencies AS builder
COPY . .
ENV BETTER_AUTH_SECRET=build-time-placeholder-0123456789abcdef
ENV BETTER_AUTH_URL=http://localhost:3000
RUN pnpm build

FROM node:22-bookworm-slim AS runner
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN npm install --global pnpm@10.15.0 && npm cache clean --force
RUN groupadd --system --gid 1001 app \
  && useradd --system --uid 1001 --gid app --home-dir /app app
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder --chown=app:app /app ./
RUN mkdir -p /data && chown app:app /data
USER app
ENV INVOICE_DB_PATH=/data/agentic-invoice.db
ENV INVOICE_OBJECT_STORE_PATH=/data/objects
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["pnpm", "--filter", "@invoice/web", "start"]
