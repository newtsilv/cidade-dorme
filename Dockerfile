FROM node:22-slim

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server ./server
COPY src/features/game ./src/features/game
COPY tsconfig.json ./tsconfig.json

USER node
CMD ["node_modules/.bin/tsx", "server/src/index.ts"]
