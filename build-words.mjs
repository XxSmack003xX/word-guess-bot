// Builds words.json + words.bin, the word data the game ranks guesses with.
// Runs once, while the Docker image is being built.
//
// Source: GloVe vectors (Stanford, public domain PDDL licence), as repackaged by
// the gensim-data project. The file lists words from most to least common, so
// we stop downloading once we have enough of them.
import { readFileSync, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';

const URL_ = process.env.GLOVE_URL ||
  'https://github.com/piskvorky/gensim-data/releases/download/glove-wiki-gigaword-300/glove-wiki-gigaword-300.gz';
const DICT = process.env.DICT_FILE || '/usr/share/dict/american-english';
const SCAN = Number(process.env.SCAN_WORDS || 100000);

const STOP = new Set(`a an and are as at be been but by can could did do does for from had has have he her hers him his
how i if in into is it its me my no nor not of off on or our ours out she should so some such than that the their theirs
them then there these they this those to too up us was we were what when where which while who whom why will with would
you your yours`.split(/\s+/));

const lines = (file) => readFileSync(file, 'utf8').split('\n').map((l) => l.trim());
const secrets = new Set(lines('secrets.txt').filter((l) => l && !l.startsWith('#')).map((w) => w.toLowerCase()));
// Names are capitalised in the dictionary, so keeping lowercase entries drops them.
const dict = new Set(lines(DICT).filter((w) => /^[a-z]{2,}$/.test(w)));

const words = [];
const vectors = [];
let dim = 0;
let total = 0;
let seen = 0;
let finished = false;

function takeLine(line) {
  if (!dim) {
    [total, dim] = line.trim().split(' ').map(Number);
    if (!total || !dim) throw new Error('Unexpected file format: no "<count> <size>" header');
    return;
  }
  seen++;
  const word = line.slice(0, line.indexOf(' '));
  if (!secrets.has(word) && (!dict.has(word) || STOP.has(word))) return;
  const v = Float32Array.from(line.trim().split(' ').slice(1), Number);
  if (v.length !== dim) throw new Error(`Bad vector for "${word}"`);
  let norm = 0;
  for (const x of v) norm += x * x;
  norm = Math.sqrt(norm);
  if (!(norm > 0)) return;
  for (let i = 0; i < dim; i++) v[i] /= norm;
  words.push(word);
  vectors.push(v);
}

console.log(`Downloading word vectors from ${URL_}`);
const res = await fetch(URL_);
if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
try {
  await pipeline(Readable.fromWeb(res.body), createGunzip(), async (src) => {
    src.setEncoding('utf8');
    let rest = '';
    for await (const chunk of src) {
      const parts = (rest + chunk).split('\n');
      rest = parts.pop();
      for (const line of parts) {
        if (line) takeLine(line);
        if (seen >= SCAN) { finished = true; return; }
      }
    }
    if (rest) takeLine(rest);
    finished = seen >= total;
  });
} catch (err) {
  if (!finished) throw err; // stopping early on purpose also lands here
}
if (!finished) throw new Error(`Download ended early after ${seen} words`);

// Treat a plural as its singular ("dogs" -> "dog"), but only when the two are
// close in meaning, so "news" doesn't turn into "new".
const index = new Map(words.map((w, i) => [w, i]));
const dot = (a, b) => { let s = 0; for (let i = 0; i < dim; i++) s += a[i] * b[i]; return s; };
const singulars = (w) => {
  const out = [];
  if (w.endsWith('ies')) out.push(w.slice(0, -3) + 'y');
  if (/(s|x|z|ch|sh|o)es$/.test(w)) out.push(w.slice(0, -2));
  if (w.endsWith('s') && !/(ss|us|is)$/.test(w)) out.push(w.slice(0, -1));
  return out;
};
const aliases = {};
for (const [w, i] of index) {
  if (secrets.has(w)) continue;
  const base = singulars(w).find((s) => index.has(s) && dot(vectors[i], vectors[index.get(s)]) >= 0.5);
  if (base) aliases[w] = base;
}

const keep = words.map((w, i) => [w, i]).filter(([w]) => !Object.hasOwn(aliases, w));
const bin = new Float32Array(keep.length * dim);
keep.forEach(([, i], row) => bin.set(vectors[i], row * dim));
writeFileSync('words.bin', Buffer.from(bin.buffer));
writeFileSync('words.json', JSON.stringify({ dim, words: keep.map(([w]) => w), aliases }));

const missing = [...secrets].filter((w) => !index.has(w));
if (missing.length) console.warn(`Skipping secret words with no data: ${missing.join(', ')}`);
console.log(`Done: ${keep.length} words, ${Object.keys(aliases).length} plurals, ${secrets.size - missing.length} secret words.`);
