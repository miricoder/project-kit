# NORTH API + PWA (same origin). Pin the base image by digest when building on the owner's host:
#   docker pull node:22-alpine && docker inspect --format '{{index .RepoDigests 0}}' node:22-alpine
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY packages packages
RUN npm ci --ignore-scripts
COPY . .
RUN NODE_ENV=production npm run build:web

FROM node:22-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 NORTH_STATIC_DIR=/app/apps/web/dist
WORKDIR /app
COPY --from=build /src/package.json /src/package-lock.json ./
COPY --from=build /src/apps/api apps/api
COPY --from=build /src/packages packages
COPY --from=build /src/apps/web/dist apps/web/dist
COPY --from=build /src/apps/web/package.json apps/web/package.json
RUN npm ci --omit=dev --ignore-scripts -w @north/api && npm cache clean --force
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8787/v1/healthz || exit 1
CMD ["node", "--experimental-strip-types", "apps/api/src/server.ts"]
