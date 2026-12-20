# The first two stages run on the building machine's own architecture. Their
# output works on any architecture, so building for ARM needs no emulation.
FROM --platform=$BUILDPLATFORM node:22-slim AS words
RUN apt-get update && apt-get install -y --no-install-recommends wamerican && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY build-words.mjs secrets.txt ./
RUN node build-words.mjs

FROM --platform=$BUILDPLATFORM node:22-slim AS deps
WORKDIR /deps
COPY package.json ./
# Stop if a dependency ever ships compiled code, which would break the note above.
RUN npm install --omit=dev --no-audit --no-fund \
 && if find node_modules -name '*.node' | grep .; then exit 1; fi \
 && mkdir /data

FROM node:22-slim
LABEL org.opencontainers.image.source=https://github.com/XxSmack003xX/word-guess-bot
WORKDIR /app
COPY --from=deps /deps/node_modules ./node_modules
COPY --from=words /build/words.json /build/words.bin ./
COPY package.json bot.mjs commands.mjs game.mjs secrets.txt ./
# Copied with this owner so the volume belongs to the non-root "node" user.
COPY --from=deps --chown=node:node /data /data
ENV DATA_DIR=/data
USER node
CMD ["node", "bot.mjs"]
