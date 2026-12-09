# syntax=docker/dockerfile:1
FROM node:22-slim AS base
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY server/package.json server/
COPY shared/package.json shared/
RUN pnpm install --frozen-lockfile

FROM deps AS src
COPY . .

# ---- API (Express). tsx chạy thẳng TypeScript, cũng dùng cho `pnpm migrate`.
FROM src AS api
ENV NODE_ENV=production
WORKDIR /app/server
EXPOSE 4000
CMD ["pnpm", "start"]

# ---- FE (Next). API_URL được nướng vào rewrites lúc build.
FROM src AS web-build
ARG API_URL=http://api:4000
ENV API_URL=$API_URL
RUN pnpm build

FROM web-build AS web
ENV NODE_ENV=production
EXPOSE 3000
CMD ["pnpm", "start", "-H", "0.0.0.0", "-p", "3000"]
