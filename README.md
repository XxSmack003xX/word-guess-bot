# Word guess bot for Fluxer

A word game in the style of contexto.me. Players guess a secret word, and each
guess is ranked by how close its meaning is. #1 is the secret word.

It is an independent version with its own words and rankings. It does not
contact contexto.me, and its daily word is not the same as theirs.

## Set up

You need Docker with Compose.

First, create the bot. On your Fluxer server, open User Settings > Applications.
Create an application, generate a bot token, and invite the bot to your
community. Give it these permissions: View Channel, Send Messages, Read Message
History and Manage Messages.

Then pick one way to run it.

### With one file, no clone

1. Save [`compose.standalone.yaml`](compose.standalone.yaml) as `compose.yaml`
   in an empty folder, or paste it into a tool like Portainer.
2. Fill in `FLUXER_URL` and `FLUXER_BOT_TOKEN`.
3. Run `docker compose up -d`. Docker pulls the ready-made image from
   `ghcr.io/xxsmack003xx/word-guess-bot`.

To update, run `docker compose pull`, then `docker compose up -d`.

### From a clone

Use this if you want to edit the secret words. It builds the image on your
server, which downloads about 100 MB of word data.

1. Clone this repository and open its folder.
2. Run `cp .env.example .env`, then set `FLUXER_URL` and `FLUXER_BOT_TOKEN`.
3. Run `docker compose up -d --build`.

To update, run `git pull` first, then the same command.

Either way, `docker compose logs -f` should show `Online as ...`.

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

When someone wins, the bot deletes that game's messages: the commands, guesses
and its own replies. The winning guess and the result stay. Other chat in the
channel is never deleted, and `!giveup` deletes nothing.

## Change things

- Settings are in `.env`, or in the compose file if you use the single-file
  setup. After a change, run `docker compose up -d`.
- Set `DELETE_AFTER_WIN` to `false` to keep every message.
- Set `GUESS_CHANNELS` to let people guess without typing `!g`.
- Secret words are in `secrets.txt` (clone only). After a change, run
  `docker compose up -d --build`.

## If something goes wrong

- **Build fails while downloading:** the server can't reach github.com.
- **It can't find the Fluxer server:** open
  `https://your-domain/.well-known/fluxer` in a browser. If that works but the
  bot fails, Cloudflare may be challenging it. Turn Bot Fight Mode off.
- **Token rejected:** the token must come from your own server, not
  fluxer.com or Discord.
- **Games are lost after a restart:** the bot can't write to its data folder,
  and the log says so. Run
  `docker compose exec --user 0:0 bot chown -R node:node /data`, then
  `docker compose restart bot`. This mostly happens when `/data` is a folder on
  your server instead of the named volume.
- **Old messages aren't deleted:** give the bot Manage Messages in that channel.
  If your community requires two-factor authentication for moderation, the bot's
  owner may need it turned on too.

## Credits

Word data: GloVe by Stanford NLP (PDDL licence), via gensim-data.
