FROM node:24-alpine
WORKDIR /app
COPY core.js node.js package.json ./
ENV NODE_ENV=production PORT=8787 RECHESS_DB=/data/rechess-sync.db
VOLUME /data
EXPOSE 8787
USER node
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:8787/api/info >/dev/null || exit 1
CMD ["node", "--no-warnings=ExperimentalWarning", "node.js"]
