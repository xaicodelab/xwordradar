// Refresh data/seed.json from verified public online sources (build-time tool).
// Usage: node scripts/update-lexicon.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const seedPath = join(__dirname, '..', 'data', 'seed.json');
const seed = JSON.parse(readFileSync(seedPath, 'utf8'));

const EXCLUDE = [
  /主席|总理|总书记|党委书记|领导人|国务院|台独|港独|藏独|中国复兴党|四海帮|阿波罗网/,
  /色情|淫秽|性交|性器官|裸聊|群交|轮奸|强奸|猥亵|口交|肛交|自慰/,
  /炸药|雷管|燃烧弹|原子弹|核弹|枪支|手枪|气枪|猎枪|子弹|弓弩|军刀|匕首/
];

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.text();
}

function clean(word) {
  const w = String(word || '').trim().replace(/^["'`「」]+|["'`」」]+$/g, '');
  if (w.length < 2 || w.length > 40) return '';
  if (/\s{2,}/.test(w)) return '';
  if (!/[\u3400-\u9fff]/.test(w) && !/^(?:NO\.?1|TOP\.?1|100%)$/i.test(w)) return '';
  if (EXCLUDE.some((re) => re.test(w))) return '';
  return w;
}

function existingSet(lib) {
  const set = new Set();
  Object.values(seed.libraries[lib] || {}).forEach((list) => list.forEach((w) => set.add(w)));
  return set;
}

function addTerms(lib, category, words, cap = 250) {
  const set = existingSet(lib);
  if (!seed.libraries[lib][category]) seed.libraries[lib][category] = [];
  let added = 0;
  for (const raw of words) {
    const w = clean(raw);
    if (!w || set.has(w)) continue;
    set.add(w);
    seed.libraries[lib][category].push(w);
    added++;
    if (added >= cap) break;
  }
  return added;
}

function parseRulesJs(text) {
  const buckets = { extreme: [], finance: [], medical: [], pricing: [], traffic: [], xhs_ocr: [], global_spam: [] };
  const re = /\{\s*word:\s*"([^"]+)"\s*,\s*category:\s*"([a-z_]+)"/g;
  let m;
  while ((m = re.exec(text))) {
    if (buckets[m[2]]) buckets[m[2]].push(m[1]);
  }
  return buckets;
}

function parseSkillSections(text) {
  const lines = text.split(/\r?\n/);
  const buckets = { extreme: [], medical: [], finance: [], other: [] };
  let section = '';
  for (const line of lines) {
    const heading = line.match(/^#{2,4}\s+(.+)$/);
    if (heading) {
      const h = heading[1];
      section = h.startsWith('一、') ? 'extreme'
        : h.startsWith('二、') ? 'medical'
        : h.startsWith('三、') ? 'finance'
        : h.startsWith('五、') ? 'other' : '';
      continue;
    }
    if (!section) continue;
    const body = line.trim().replace(/^[-*]\s+/, '').replace(/^\*\*[^*]+\*\*[:：]?/, '');
    if (!body || body.startsWith('|')) continue;
    body.split(/[、,，;；/]/).forEach((p) => buckets[section].push(p));
  }
  return buckets;
}

const summary = {};
try {
  const [rulesText, skillText] = await Promise.all([
    fetchText('https://raw.githubusercontent.com/mintsuite-lab/cn-ad-compliance-checker/main/src/rules.js'),
    fetchText('https://raw.githubusercontent.com/mengbao/content-compliance-checker/main/SKILL.md')
  ]);
  const r = parseRulesJs(rulesText);
  const s = parseSkillSections(skillText);
  summary.extreme = addTerms('extreme', '2026 开源规则补充', [...r.extreme, ...s.extreme], 120);
  summary.banned = addTerms('banned', '医疗与金融合规补充',
    [...r.medical, ...r.finance, ...r.pricing, ...s.medical, ...s.finance, ...s.other], 220);
  summary.sensitive = addTerms('sensitive', '平台导流与风险补充',
    [...r.traffic, ...r.xhs_ocr, ...r.global_spam], 120);
  if (!seed.sources.includes('mintsuite-lab/cn-ad-compliance-checker (MIT, 2026 规则集)')) {
    seed.sources.push('mintsuite-lab/cn-ad-compliance-checker (MIT, 2026 规则集)');
    seed.sources.push('mengbao/content-compliance-checker (2025 合规词表)');
  }
} catch (err) {
  console.error('Online refresh failed:', err.message);
  process.exitCode = 1;
}

seed.generatedAt = new Date().toISOString().slice(0, 10);
seed.version = seed.generatedAt.replace(/-/g, '.');
writeFileSync(seedPath, JSON.stringify(seed, null, 2) + '\n', 'utf8');
console.log('Seed updated', seed.version, summary);
