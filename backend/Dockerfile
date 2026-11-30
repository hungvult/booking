# Stage 1: Install all dependencies, generate Prisma Client, and build NestJS dist
FROM node:22-alpine AS builder
WORKDIR /app

# Prisma 6 on Alpine musl requires OpenSSL 3 libraries at generate and runtime.
RUN apk add --no-cache openssl

COPY package.json package-lock.json ./
RUN npm ci

COPY prisma ./prisma
RUN npx prisma generate

COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build

# Stage 2: One-shot migration target retaining Prisma CLI from builder
FROM builder AS migrate

RUN apk add --no-cache tini

COPY --chmod=755 docker-entrypoint.sh ./

USER node

ENTRYPOINT ["/sbin/tini", "--", "/app/docker-entrypoint.sh"]
CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]

# Stage 3: Install production dependencies without Prisma/TypeScript CLI bloat.
# Keep optionalDependencies intact so native prebuilds (e.g., sharp) remain available.
FROM node:22-alpine AS prod-deps
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev \
  && rm -rf \
    node_modules/prisma \
    node_modules/typescript \
    node_modules/@prisma/engines \
    node_modules/@prisma/engines-version \
    node_modules/@prisma/fetch-engine \
    node_modules/@prisma/get-platform \
    node_modules/@prisma/config \
    node_modules/@prisma/debug \
    node_modules/effect \
    node_modules/fast-check \
  && npm cache clean --force

# Stage 4: Minimal non-root runtime image with tini PID 1 init
FROM node:22-alpine AS runner
WORKDIR /app

RUN apk add --no-cache openssl tini

ENV NODE_ENV=production

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/prisma ./prisma
COPY --chown=node:node package.json ./
COPY --chown=node:node --chmod=755 docker-entrypoint.sh ./

USER node
EXPOSE 3000

ENTRYPOINT ["/sbin/tini", "--", "/app/docker-entrypoint.sh"]
CMD ["node", "dist/main"]
