# syntax=docker/dockerfile:1
# Client Impact Hub : front en fichier unique + serveur Node (SQLite intégré à Node 22).

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV DATABASE_FILE=/app/data/client-impact-hub.db
WORKDIR /app
# Le serveur est un bundle autonome : aucune dépendance à installer dans l'image finale.
COPY --from=build /app/dist/server.mjs /app/dist/client-impact-hub.html ./dist/
RUN mkdir -p /app/data && chown -R node:node /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "dist/server.mjs"]
