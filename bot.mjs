import { Client, Events } from '@fluxerjs/core';
import { createHandler } from './commands.mjs';
import { Game, loadWords } from './game.mjs';

const { FLUXER_URL, FLUXER_BOT_TOKEN } = process.env;
if (!FLUXER_URL || !FLUXER_BOT_TOKEN) {
  console.error('Set FLUXER_URL and FLUXER_BOT_TOKEN in the .env file.');
  process.exit(1);
}

const data = loadWords(import.meta.dirname);
const game = new Game(data, `${process.env.DATA_DIR || './data'}/games.json`);
const handle = createHandler(game, {
  prefix: process.env.PREFIX || '!',
  guessChannels: (process.env.GUESS_CHANNELS || '').split(',').map((s) => s.trim()).filter(Boolean),
});
console.log(`Loaded ${data.words.length} words and ${data.secrets.length} secret words.`);

const client = await Client.fromDiscovery(FLUXER_URL.replace(/\/+$/, ''));

client.on('error', (err) => console.error('Connection error:', err));
client.on(Events.Ready, () => console.log(`Online as ${client.user?.username}`));
client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot) return;
  try {
    const reply = handle({
      content: message.content,
      channelId: message.channelId,
      userName: message.author.globalName || message.author.username,
    });
    if (reply) await message.reply(reply, { ping: false });
  } catch (err) {
    console.error('Could not handle a message:', err);
  }
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await client.destroy().catch(() => {});
    process.exit(0);
  });
}

await client.login(FLUXER_BOT_TOKEN);
