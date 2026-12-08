import { mkdir, readFile, writeFile } from 'node:fs/promises';

const count = 150;
// KyleBing/english-vocabulary, pinned to keep the selected entries reproducible.
// For copyright and license terms see decks/LICENSE-KyleBing.txt.
const source = 'https://raw.githubusercontent.com/KyleBing/english-vocabulary/731240a848dca14e2cf17510f384312b788863c1/json/3-CET4-%E9%A1%BA%E5%BA%8F.json';
const output = new URL('../decks/cet4.json', import.meta.url);
const response = await fetch(source, { signal: AbortSignal.timeout(45_000) });
if (!response.ok) throw new Error(`CET4 download failed: HTTP ${response.status}`);

const vocabulary = await response.json();
if (!Array.isArray(vocabulary) || vocabulary.length < count) {
  throw new Error('The source is missing the first 150 CET4 entries');
}

const notes = (await readFile(new URL('./cet4-notes.txt', import.meta.url), 'utf8'))
  .trim().split(/\r?\n/).map(line => line.split('|'));
const notesByWord = new Map(notes.map(([word, ...fields]) => [word, fields]));
if (notes.length !== count || notesByWord.size !== count) {
  throw new Error('Expected 150 unique entries in cet4-notes.txt');
}

// The source may list two parts of speech. Select the sense used by the cloze.
const sensePos = {
  advance: 'v', advocate: 'v', appeal: 'v', attempt: 'v',
  bid: 'v', boost: 'v', caution: 'n', challenge: 'n',
  chemical: 'n', coach: 'n',
};

const seen = new Set();
const cards = vocabulary.slice(0, count).map(({ word, translations }) => {
  const fields = notesByWord.get(word);
  if (!fields || fields.length !== 6 || seen.has(word)) {
    throw new Error(`Missing, invalid or duplicate entry: ${word}`);
  }
  seen.add(word);

  const [ipa, syllableText, meaning, options, mnemonic, cloze] = fields;
  const pos = sensePos[word] ?? translations?.[0]?.type;
  const syllables = Number(syllableText);
  const distractors = options.split('、');
  if (!ipa || !['n', 'v', 'adj', 'adv'].includes(pos) ||
      !Number.isInteger(syllables) || syllables < 1 ||
      !meaning || distractors.length !== 3 || new Set(distractors).size !== 3 ||
      distractors.some(option => !option || meaning.split('；').includes(option)) ||
      !mnemonic || cloze.split('_____').length !== 2 ||
      cloze.toLowerCase().match(new RegExp(`\\b${word.toLowerCase()}\\b`))) {
    throw new Error(`Invalid card fields: ${word}`);
  }
  return { word, phonetic: `/${ipa}/`, pos: pos + '.', syllables, meaning, distractors, mnemonic, cloze };
});

await mkdir(new URL('.', output), { recursive: true });
await writeFile(output, `${JSON.stringify(cards, null, 2)}\n`, 'utf8');
console.log(`Generated ${cards.length} cards in decks/cet4.json`);
