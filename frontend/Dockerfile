# syntax=docker/dockerfile:1.7
# ---------------------------------------------------------------------------
# CommerceCore frontend - multi-stage container image
#
# Stage 1 (build)  : Node 22, installs dependencies and builds the Vite SPA.
# Stage 2 (final)  : nginx:alpine serving the static files.
#
# nginx serves ONLY static files and the SPA fallback. It does NOT proxy API
# traffic: Caddy routes /api/* to the backend in the Docker stack.
# ---------------------------------------------------------------------------

FROM node:22-alpine AS build
WORKDIR /app

# Install dependencies from the lockfile first for a cached npm layer.
COPY package.json package-lock.json ./
RUN npm ci

# Copy the rest of the project and build the production bundle into dist/.
COPY . .
RUN npm run build

FROM nginx:1.27-alpine AS final

# Custom server block: SPA fallback, long-lived hashed asset caching, and a
# deliberate 404 for /api/* so API calls can never silently return index.html.
COPY nginx.conf /etc/nginx/conf.d/default.conf
# Shared security headers (frame/CSP/HSTS etc.) included by nginx.conf.
COPY security-headers.conf /etc/nginx/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
