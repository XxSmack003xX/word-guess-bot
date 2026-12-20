// Turns chat messages into game actions and replies.
const colour = (rank) => (rank === 1 ? '🎉' : rank <= 300 ? '🟩' : rank <= 1500 ? '🟨' : '🟥');
const cleanName = (name) => String(name ?? 'someone').replace(/[`@*_~|<>\\\[\]\n]/g, '').trim().slice(0, 32) || 'someone';
const row = (g) => `${colour(g.rank)} **${g.word}** #${g.rank} (${g.hint ? 'hint' : g.by})`;
const closest = (game, n) => [...game.guesses].sort((a, b) => a.rank - b.rank).slice(0, n).map(row).join('\n');
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : one.endsWith('s') ? 'es' : 's'}`;

export function createHandler(game, { prefix = '!', guessChannels = [] } = {}) {
  const p = prefix;
  const noGame = `No game is running here. Start one with \`${p}play\` or \`${p}daily\`.`;
  const howTo = (channel) => (guessChannels.includes(channel)
    ? 'Just type a word to guess.'
    : `Guess with \`${p}g word\`.`);
  const help = [
    '**Guess the secret word.** Each guess is ranked by how close its meaning is. #1 is the secret word.',
    `\`${p}play\` start a random game`,
    `\`${p}daily\` start today's word`,
    `\`${p}g word\` guess`,
    `\`${p}hint\` reveal a closer word`,
    `\`${p}top\` show the closest guesses`,
    `\`${p}giveup\` end the game and show the answer`,
    '🟩 up to #300, 🟨 up to #1500, 🟥 further away',
  ].join('\n');

  const doGuess = (channel, word, by) => {
    const r = game.guess(channel, word, by);
    switch (r.status) {
      case 'no-game': return noGame;
      case 'unknown': return "I don't know that word, so it doesn't count.";
      case 'repeat': return `${colour(r.rank)} **${r.word}** #${r.rank} was already guessed.`;
      case 'won': {
        const hints = r.game.guesses.filter((g) => g.hint).length;
        const count = r.game.guesses.length - hints;
        return `🎉 **${by}** got it! The word was **${r.word}**.\n` +
          `Solved in ${plural(count, 'guess')} with ${plural(hints, 'hint')}.\n` +
          `Closest words: ${game.nearest(r.word, 10).join(', ')}`;
      }
      default: {
        const others = { guesses: r.game.guesses.filter((g) => g.word !== r.word) };
        const list = closest(others, 5);
        return `${colour(r.rank)} **${r.word}** is #${r.rank}${list ? `\n\nClosest so far:\n${list}` : ''}`;
      }
    }
  };

  const respond = ({ content, channelId, userName }) => {
    const text = (content ?? '').trim();
    const by = cleanName(userName);

    if (!text.startsWith(p)) {
      const open = guessChannels.includes(channelId) && game.current(channelId);
      return open && /^[a-z]+$/i.test(text) ? doGuess(channelId, text, by) : null;
    }

    const [command = '', ...args] = text.slice(p.length).trim().toLowerCase().split(/\s+/);
    switch (command) {
      case 'play':
      case 'daily': {
        const { status } = game.start(channelId, command);
        if (status === 'busy') return `A game is already running here. Finish it or use \`${p}giveup\` first.`;
        if (status === 'daily-done') return `Today's word is already done here. Try \`${p}play\` for a random one.`;
        return `${command === 'daily' ? "Today's word is" : 'A secret word is'} ready. ${howTo(channelId)}`;
      }
      case 'g':
      case 'guess':
        return args.length === 1 ? doGuess(channelId, args[0], by) : `Guess one word at a time, like \`${p}g ocean\`.`;
      case 'hint': {
        const r = game.hint(channelId);
        if (r.status === 'no-game') return noGame;
        if (r.status === 'none-left') return 'There are no hints left.';
        return `💡 ${colour(r.rank)} **${r.word}** is #${r.rank}`;
      }
      case 'top': {
        const g = game.current(channelId);
        if (!g) return noGame;
        return g.guesses.length ? `Closest so far:\n${closest(g, 15)}` : `No guesses yet. ${howTo(channelId)}`;
      }
      case 'giveup': {
        const r = game.giveUp(channelId);
        if (r.status === 'no-game') return noGame;
        return `The word was **${r.game.secret}**.\nClosest words: ${game.nearest(r.game.secret, 10).join(', ')}`;
      }
      case 'wordhelp':
        return help;
      default:
        return null; // probably meant for another bot
    }
  };

  // Returns null when the message isn't for the bot. Otherwise returns the reply,
  // the game it belongs to (if any), and whether it just won that game.
  return function handle(message) {
    const before = game.current(message.channelId);
    const text = respond(message);
    if (!text) return null;
    const after = game.current(message.channelId);
    const won = Boolean(before && !after && before.guesses.at(-1)?.rank === 1);
    return { text, game: before ?? after, won };
  };
}
