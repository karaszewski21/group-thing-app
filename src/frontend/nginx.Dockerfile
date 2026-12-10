# syntax=docker/dockerfile:1
#
# The single-origin nginx in front of `backend` and `web`, plus the static
# build of the scene plugin `plugins/scenes` (admin scene templates and the
# users' own scene editor), served at /plugins/scenes/. Organization
# subdomains and the optional TLS server come from APP_PUBLIC_BASE_URL and
# the certificates mounted at /etc/nginx/certs (nginx/40-public-host.sh).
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
# Outside conf.d/, which the image includes at http level: the locations are
# server context, included by the port-80 and the generated 443 server.
COPY src/frontend/nginx/locations.conf /etc/nginx/locations.conf
# Writes /etc/nginx/public-host/*.conf from APP_PUBLIC_BASE_URL at start.
# CRs stripped, since a Windows checkout may turn the script into CRLF.
COPY src/frontend/nginx/40-public-host.sh /docker-entrypoint.d/40-public-host.sh
RUN sed -i 's/\r$//' /docker-entrypoint.d/40-public-host.sh \
    && chmod 755 /docker-entrypoint.d/40-public-host.sh
COPY --from=scenes /app/plugins/scenes/dist /usr/share/nginx/plugins/scenes
