import { Client, Events } from '@fluxerjs/core';
import { createHandler } from './commands.mjs';
import { Game, loadWords } from './game.mjs';

const { FLUXER_URL, FLUXER_BOT_TOKEN } = process.env;
if (!FLUXER_URL || !FLUXER_BOT_TOKEN) {
  console.error('Set FLUXER_URL and FLUXER_BOT_TOKEN in the .env file.');
  process.exit(1);
}

const deleteAfterWin = (process.env.DELETE_AFTER_WIN || 'true').toLowerCase() !== 'false';

const data = loadWords(import.meta.dirname);
const game = new Game(data, `${process.env.DATA_DIR || './data'}/games.json`);
const handle = createHandler(game, {
  prefix: process.env.PREFIX || '!',
  guessChannels: (process.env.GUESS_CHANNELS || '').split(',').map((s) => s.trim()).filter(Boolean),
});
game.save(); // warns right away if the data folder can't be written to
console.log(`Loaded ${data.words.length} words and ${data.secrets.length} secret words.`);

const client = await Client.fromDiscovery(FLUXER_URL.replace(/\/+$/, ''));

client.on('error', (err) => console.error('Connection error:', err));
client.on(Events.Ready, () => console.log(`Online as ${client.user?.username}`));

// Replies still being sent, per game, so a win can wait for them before deleting.
const sending = new WeakMap();

async function clearGame(message, finished) {
  await Promise.allSettled(sending.get(finished) ?? []);
  const ids = [...new Set(finished.messages ?? [])];
  try {
    const channel = message.channel ?? await client.channels.fetch(message.channelId);
    // Fluxer deletes at most 100 messages per request.
    for (let i = 0; i < ids.length; i += 100) await channel.bulkDelete(ids.slice(i, i + 100));
  } catch (err) {
    console.error('Could not delete the old game messages:', err);
    await message.reply("I couldn't clear the old messages. Check that I have the Manage Messages permission.", { ping: false });
  }
}

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot) return;
  try {
    const result = handle({
      content: message.content,
      channelId: message.channelId,
      userName: message.author.globalName || message.author.username,
    });
    if (!result) return;

    const reply = message.reply(result.text, { ping: false });
    if (result.won) {
      // The winning guess and this reply are never tracked, so they stay.
      await reply;
      if (deleteAfterWin && message.guildId) await clearGame(message, result.game);
    } else if (result.game) {
      game.track(result.game, message.id);
      const tracked = reply.then((sent) => game.track(result.game, sent.id));
      if (!sending.has(result.game)) sending.set(result.game, new Set());
      const queue = sending.get(result.game);
      queue.add(tracked);
      await tracked.finally(() => queue.delete(tracked));
    } else {
      await reply;
    }
  } catch (err) {
    console.error('Could not handle a message:', err);
    await message.reply('Something went wrong. The details are in my log.', { ping: false }).catch(() => {});
  }
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await client.destroy().catch(() => {});
    process.exit(0);
  });
}

await client.login(FLUXER_BOT_TOKEN);
