FROM node:26-bookworm-slim AS build
WORKDIR /desk
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY src ./src
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:26-bookworm-slim
WORKDIR /desk
ENV NODE_ENV=production
COPY --from=build /desk/node_modules ./node_modules
COPY --from=build /desk/dist ./dist
COPY schema.sql package.json ./
USER node
CMD ["node","dist/main.js"]
