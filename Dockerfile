# Self-host image: builds the app and runs Next.js's standalone server.
# Usage and configuration are documented in README.md.

FROM node:22-bookworm-slim AS build
WORKDIR /app
# HUSKY=0: there is no .git inside the build context, so the repo's
# `prepare` hook has nothing to install and would fail the build.
ENV PNPM_HOME=/pnpm \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    HUSKY=0 \
    NEXT_TELEMETRY_DISABLED=1
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable

# Install first, against the lockfile only, so dependency layers cache.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# Run as a non-root user; nothing in the image needs to write to disk.
RUN groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 --gid nodejs nextjs

COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
# The standalone bundle contains only traced code; the migrations are raw SQL
# that `RUN_MIGRATIONS_ON_START` applies at boot, so copy them in explicitly.
COPY --from=build --chown=nextjs:nodejs /app/lib/db/migrations ./lib/db/migrations

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
