FROM node:22

WORKDIR /app

RUN npm install -g pnpm

COPY . .

RUN pnpm install --no-frozen-lockfile --shamefully-hoist

RUN pnpm --filter @workspace/api-server run build

EXPOSE 8080

CMD ["pnpm","--filter","@workspace/api-server","run","start"]