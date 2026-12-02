# syntax=docker/dockerfile:1
#
# The single-origin nginx in front of `backend` and `web`, plus the static
# build of the scene plugin `plugins/scenes` (admin scene templates and the
# users' own scene editor), served at /plugins/scenes/.
# Build context is the repo root: the plugin imports the shared
# plugins/sdk.ts and src/frontend/src/features/scenes/sceneLayout.ts by
# relative path, so both are copied to the same relative paths.

FROM node:22-alpine AS scenes

WORKDIR /app/plugins/scenes

COPY plugins/scenes/package.json plugins/scenes/package-lock.json ./
RUN npm ci

COPY plugins/scenes ./
COPY plugins/sdk.ts /app/plugins/sdk.ts
COPY src/frontend/src/features/scenes/sceneLayout.ts /app/src/frontend/src/features/scenes/sceneLayout.ts
RUN npm run build

FROM nginx:1.27-alpine

COPY src/frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=scenes /app/plugins/scenes/dist /usr/share/nginx/plugins/scenes
