// The game itself. Knows nothing about Fluxer, so it can be tested on its own.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function loadWords(dir) {
  const { dim, words, aliases } = JSON.parse(readFileSync(`${dir}/words.json`, 'utf8'));
  const buf = readFileSync(`${dir}/words.bin`);
  const vectors = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  if (vectors.length !== words.length * dim) throw new Error('words.bin and words.json do not match; rebuild them');
  const index = new Map(words.map((w, i) => [w, i]));
  const secrets = [...new Set(
    readFileSync(`${dir}/secrets.txt`, 'utf8').split('\n')
      .map((l) => l.trim().toLowerCase())
      .filter((l) => l && !l.startsWith('#') && index.has(l)),
  )];
  if (!secrets.length) throw new Error('secrets.txt has no usable words');
  return { dim, words, vectors, index, aliases: new Map(Object.entries(aliases)), secrets };
}

function shuffled(list, seed) {
  const out = [...list];
  let s = seed >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const localDate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export class Game {
  constructor(data, file, now = () => new Date()) {
    this.data = data;
    this.file = file;
    this.now = now;
    this.cache = new Map();
    this.state = { games: {}, dailyDone: {}, recent: {} };
    if (existsSync(file)) Object.assign(this.state, JSON.parse(readFileSync(file, 'utf8')));
    // Drop saved games whose secret is no longer in the word list.
    for (const [id, g] of Object.entries(this.state.games)) {
      if (!data.index.has(g.secret)) delete this.state.games[id];
    }
  }

  // A storage problem must not stop the game, so it is logged and play goes on
  // from memory. Returns whether the save worked.
  save() {
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state));
      renameSync(`${this.file}.tmp`, this.file);
      this.saveFailed = false;
      return true;
    } catch (err) {
      if (!this.saveFailed) {
        console.error(`WARNING: can't save games to ${this.file} (${err.message}). ` +
          'Games still work, but a restart will lose them. If permission was denied, run: ' +
          'docker compose exec --user 0:0 bot chown -R node:node /data');
      }
      this.saveFailed = true;
      return false;
    }
  }

  // Every word ordered by closeness to the secret. The secret itself is rank 1.
  ranking(secret) {
    let hit = this.cache.get(secret);
    if (hit) return hit;
    const { dim, vectors, words, index } = this.data;
    const s = index.get(secret) * dim;
    const score = new Float32Array(words.length);
    for (let w = 0, p = 0; w < words.length; w++) {
      let sum = 0;
      for (let i = 0; i < dim; i++) sum += vectors[p++] * vectors[s + i];
      score[w] = sum;
    }
    score[index.get(secret)] = Infinity;
    const order = Uint32Array.from(words.keys()).sort((a, b) => score[b] - score[a]);
    const rank = new Uint32Array(words.length);
    order.forEach((w, i) => { rank[w] = i + 1; });
    hit = { order, rank };
    if (this.cache.size >= 50) this.cache.delete(this.cache.keys().next().value);
    this.cache.set(secret, hit);
    return hit;
  }

  wordAt(secret, rank) {
    return this.data.words[this.ranking(secret).order[rank - 1]];
  }

  current(channel) {
    return this.state.games[channel];
  }

  start(channel, kind) {
    if (this.current(channel)) return { status: 'busy' };
    const { secrets } = this.data;
    const today = localDate(this.now());
    let secret;
    if (kind === 'daily') {
      if (this.state.dailyDone[channel] === today) return { status: 'daily-done' };
      const day = Math.floor(Date.parse(`${today}T00:00:00Z`) / 86400000);
      secret = shuffled(secrets, Math.floor(day / secrets.length))[day % secrets.length];
    } else {
      const recent = this.state.recent[channel] ?? [];
      const pool = secrets.filter((w) => !recent.includes(w));
      secret = pool[Math.floor(Math.random() * pool.length)];
      // Don't repeat a word until half the list has been used.
      const remember = Math.floor(secrets.length / 2);
      this.state.recent[channel] = remember ? [...recent, secret].slice(-remember) : [];
    }
    this.state.games[channel] = { kind, date: today, secret, guesses: [], messages: [] };
    this.save();
    return { status: 'started' };
  }

  // Remembers a chat message that belongs to a game, so it can be deleted later.
  track(game, messageId) {
    (game.messages ??= []).push(messageId);
    this.save();
  }

  finish(channel) {
    const game = this.current(channel);
    if (game.kind === 'daily') this.state.dailyDone[channel] = game.date;
    delete this.state.games[channel];
    this.save();
    return game;
  }

  guess(channel, input, by) {
    const game = this.current(channel);
    if (!game) return { status: 'no-game' };
    let word = input.toLowerCase();
    word = this.data.aliases.get(word) ?? word;
    if (!this.data.index.has(word)) return { status: 'unknown' };
    const rank = this.ranking(game.secret).rank[this.data.index.get(word)];
    const before = game.guesses.find((g) => g.word === word);
    if (before) return { status: 'repeat', word, rank, by: before.by };
    game.guesses.push({ word, rank, by });
    if (rank === 1) return { status: 'won', word, game: this.finish(channel) };
    this.save();
    return { status: 'ok', word, rank, game };
  }

  // Reveals a word about twice as close as the best guess so far.
  hint(channel) {
    const game = this.current(channel);
    if (!game) return { status: 'no-game' };
    const used = new Set(game.guesses.map((g) => g.rank));
    const best = Math.min(600, ...used);
    let rank = Math.max(2, Math.floor(best / 2));
    while (used.has(rank)) rank++;
    if (rank > this.data.words.length) return { status: 'none-left' };
    const word = this.wordAt(game.secret, rank);
    game.guesses.push({ word, rank, hint: true });
    this.save();
    return { status: 'ok', word, rank };
  }

  giveUp(channel) {
    if (!this.current(channel)) return { status: 'no-game' };
    return { status: 'ok', game: this.finish(channel) };
  }

  nearest(secret, count) {
    const out = [];
    for (let r = 2; r <= count + 1 && r <= this.data.words.length; r++) out.push(this.wordAt(secret, r));
    return out;
  }
}
