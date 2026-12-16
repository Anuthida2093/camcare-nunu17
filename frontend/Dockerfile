# ---------- build ----------
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---------- runtime (non-root nginx, port 8080) ----------
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY docker/default.conf.template /etc/nginx/templates/default.conf.template
COPY docker/05-camcare-env.envsh /docker-entrypoint.d/05-camcare-env.envsh
COPY --from=build /app/dist /usr/share/nginx/html
USER root
RUN chmod 0755 /docker-entrypoint.d/05-camcare-env.envsh && rm -f /usr/share/nginx/html/env-config.js
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
