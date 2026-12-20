FROM node:22-slim AS words
RUN apt-get update && apt-get install -y --no-install-recommends wamerican && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY build-words.mjs secrets.txt ./
RUN node build-words.mjs

FROM node:22-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY --from=words /build/words.json /build/words.bin ./
COPY bot.mjs commands.mjs game.mjs secrets.txt ./
# Created here so the volume belongs to the non-root "node" user.
RUN mkdir /data && chown node:node /data
ENV DATA_DIR=/data
USER node
CMD ["node", "bot.mjs"]
