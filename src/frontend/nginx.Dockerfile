# syntax=docker/dockerfile:1
#
# The single-origin nginx in front of `backend` and `web`, plus the static
# build of the admin plugin `plugins/scenes`, served at /plugins/scenes/.
# Build context is the repo root: the plugin imports the shared
# plugins/sdk.ts and the dependency-free src/frontend/src/features/scenes/
# sceneLayout.ts and sceneCopy.ts by relative path, so they are copied to the
# same relative paths.

FROM node:22-alpine AS scenes

WORKDIR /app/plugins/scenes

COPY plugins/scenes/package.json plugins/scenes/package-lock.json ./
RUN npm ci

COPY plugins/scenes ./
COPY plugins/sdk.ts /app/plugins/sdk.ts
COPY src/frontend/src/features/scenes/sceneLayout.ts src/frontend/src/features/scenes/sceneCopy.ts /app/src/frontend/src/features/scenes/
RUN npm run build

FROM nginx:1.27-alpine

COPY src/frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=scenes /app/plugins/scenes/dist /usr/share/nginx/plugins/scenes
