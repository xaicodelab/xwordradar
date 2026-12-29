// Refresh data/seed.json from verified public online sources (build-time tool).
// Usage: node scripts/update-lexicon.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const seedPath = join(root, 'data', 'seed.json');
const seed = JSON.parse(readFileSync(seedPath, 'utf8'));

// Reuse the same sanitizer and parsers as the extension.
const sandbox = { console, globalThis: null };
sandbox.globalThis = sandbox;
const sourcesMod = readFileSync(join(root, 'data', 'sources.js'), 'utf8');
const parser = new Function(`${sourcesMod}\nreturn globalThis.XWordSources;`)();

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.text();
}

function addTerms(lib, category, items, cap = 300) {
  const set = new Set();
  Object.values(seed.libraries[lib] || {}).forEach((list) => list.forEach((w) => set.add(w)));
  if (!seed.libraries[lib][category]) seed.libraries[lib][category] = [];
  let added = 0;
  for (const item of items) {
    const word = typeof item === 'string' ? item : item.word;
    const w = parser.sanitizeWord(word);
    if (!w || set.has(w)) continue;
    set.add(w);
    seed.libraries[lib][category].push(w);
    added++;
    if (added >= cap) break;
  }
  return added;
}

const summary = {};
try {
  const [omlText, konshengText, skillText, rulesText] = await Promise.all([
    fetchText('https://cdn.jsdelivr.net/npm/open-moderation-lexicon@0.1.0/data/generated/lexicon.json'),
    fetchText('https://raw.githubusercontent.com/konsheng/Sensitive-lexicon/main/Vocabulary/广告类型.txt'),
    fetchText('https://raw.githubusercontent.com/mengbao/content-compliance-checker/main/SKILL.md'),
    fetchText('https://raw.githubusercontent.com/mintsuite-lab/cn-ad-compliance-checker/main/src/rules.js')
  ]);

  const oml = parser.parseWords(omlText, 'oml-lexicon', { allowedCategories: parser.OML_SAFE_CATEGORIES });
  summary.sensitive = addTerms('sensitive', 'open-moderation-lexicon 安全分类', oml, 400);
  summary.banned = (summary.banned || 0) + addTerms('banned', 'Sensitive-lexicon 广告类型',
    parser.parseWords(konshengText, 'tokens'), 150);

  const sk = parser.parseWords(skillText, 'markdown-sections', {
    sections: ['一、广告法极限词', '二、医疗功效词', '三、金融承诺词']
  });
  summary.extreme = addTerms('extreme', '广告法极限词在线补充', sk, 120);
  summary.banned = (summary.banned || 0) + addTerms('banned', '医疗与金融合规补充', sk, 200);

  const ruleWords = [...rulesText.matchAll(/\{\s*word:\s*"([^"]+)"/g)].map((m) => m[1]);
  summary.extreme = (summary.extreme || 0) + addTerms('extreme', '2026 开源规则补充', ruleWords, 100);
} catch (err) {
  console.error('Online refresh failed:', err.message);
  process.exitCode = 1;
}

seed.generatedAt = new Date().toISOString().slice(0, 10);
seed.version = seed.generatedAt.replace(/-/g, '.');
writeFileSync(seedPath, JSON.stringify(seed, null, 2) + '\n', 'utf8');
console.log('Seed updated', seed.version, summary);
