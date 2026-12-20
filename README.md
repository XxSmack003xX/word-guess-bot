# Word guess bot for Fluxer

A word game in the style of contexto.me. Players guess a secret word, and each
guess is ranked by how close its meaning is. #1 is the secret word.

It is an independent version with its own words and rankings. It does not
contact contexto.me, and its daily word is not the same as theirs.

## Set up

You need Docker, and about 100 MB of download for the word data.

1. On your Fluxer server, open User Settings > Applications. Create an
   application, generate a bot token, and invite the bot to your community.
   Let it view channels, send messages and read message history.
2. In this folder, run `cp .env.example .env`, then set `FLUXER_URL` and
   `FLUXER_BOT_TOKEN` in `.env`.
3. Run `docker compose up -d --build`.
4. Run `docker compose logs -f`. You should see `Online as ...`.

## Commands

| Command | What it does |
|---|---|
| `!play` | Start a random game |
| `!daily` | Start today's word (the same in every channel) |
| `!g word` | Guess |
| `!hint` | Reveal a closer word |
| `!top` | Show the closest guesses |
| `!giveup` | End the game and show the answer |
| `!wordhelp` | Show the commands |

Each channel has one game at a time, shared by everyone in it. Games survive a
restart.

## Change things

- Settings are in `.env`. After a change, run `docker compose up -d`.
- Set `GUESS_CHANNELS` to let people guess without typing `!g`.
- Secret words are in `secrets.txt`. After a change, run
  `docker compose up -d --build`.

## If it won't start

- **Build fails while downloading:** the server can't reach github.com.
- **It can't find the Fluxer server:** open
  `https://your-domain/.well-known/fluxer` in a browser. If that works but the
  bot fails, Cloudflare may be challenging it. Turn Bot Fight Mode off.
- **Token rejected:** the token must come from your own server, not
  fluxer.com or Discord.

## Credits

Word data: GloVe by Stanford NLP (PDDL licence), via gensim-data.
