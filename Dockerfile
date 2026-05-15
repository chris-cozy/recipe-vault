FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci

FROM deps AS build
COPY tsconfig.base.json ./
COPY apps apps
COPY packages packages
RUN find . -name '*.tsbuildinfo' -delete
RUN npm run build
RUN npm prune --omit=dev

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000
ENV HOST=0.0.0.0
ENV RECIPE_VAULT_DATA_DIR=/app/data
ENV RECIPE_VAULT_UPLOADS_DIR=/app/uploads
ENV RECIPE_VAULT_WEB_DIST_DIR=/app/apps/web/dist

COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/apps/api/package.json apps/api/package.json
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/web/dist apps/web/dist
COPY --from=build /app/packages/shared/package.json packages/shared/package.json
COPY --from=build /app/packages/shared/dist packages/shared/dist

RUN mkdir -p /app/data /app/uploads && chown -R node:node /app
USER node
EXPOSE 4000
CMD ["npm", "start", "-w", "@recipe-vault/api"]
