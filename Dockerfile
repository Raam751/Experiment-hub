FROM node:22-bookworm-slim AS dashboard
WORKDIR /dashboard
COPY dashboard/package*.json ./
RUN npm ci
COPY dashboard/ ./
RUN VITE_API_URL=/api VITE_DISABLE_REGISTRATION=true npm run build

FROM node:22-bookworm-slim AS api
WORKDIR /app
COPY src/package*.json ./
RUN npm ci --omit=dev

FROM node:22-bookworm-slim AS backend
RUN apt-get update && apt-get install -y --no-install-recommends python3-venv ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY bandit-service/requirements.txt ./bandit-service/
RUN python3 -m venv /opt/optimizer && /opt/optimizer/bin/pip install --no-cache-dir -r bandit-service/requirements.txt
COPY --from=api /app/node_modules ./node_modules
COPY src/ ./
COPY bandit-service/*.py ./bandit-service/
COPY deploy/start.sh ./start.sh
ENV NODE_ENV=production DISABLE_REGISTRATION=true OPENBLAS_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
USER node
EXPOSE 10000
CMD ["bash", "start.sh"]

# The default self-hosted image also serves the dashboard under the same origin.
FROM backend AS combined
COPY --from=dashboard /dashboard/dist ./public
ENV DASHBOARD_DIST=/app/public
