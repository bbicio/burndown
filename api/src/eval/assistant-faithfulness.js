'use strict';
// Offline faithfulness check of a team assistant reply (spec 2026-12-16-team-assistant-measure §6):
// finds, sentence by sentence, the claims the tool results the model received do not support.
// Pure and deterministic. Declared limits:
// - a person is recognised only by full name (any order, case and accents ignored): a first name
//   alone, or a pronoun, is not checked;
// - project names are never evidence of experience ("Medical Education" in a project name does not
//   make its people medical experts);
// - experience is compared by word stem (first 5 letters), so medical/medico/medica match, and two
//   unrelated words sharing a stem would too.
const { normalizeName } = require('../lib/match-resource');

const INTERNAL_PARAMS = ['includeAlternatives', 'minFreeHoursPerWeek', 'topN', 'excludeResources', 'requireTags', 'preferTags'];
const KIND_ORDER = ['unknown-person', 'internal-term', 'wrong-score', 'unsupported-experience', 'unsupported-number'];

const STOPWORDS = new Set([
  // English
  'a', 'an', 'the', 'and', 'or', 'but', 'of', 'for', 'to', 'in', 'on', 'with', 'as', 'at', 'by', 'from', 'has', 'have', 'had',
  'also', 'some', 'any', 'no', 'more', 'less', 'much', 'little', 'relevant', 'prior', 'previous', 'solid', 'strong', 'good',
  'great', 'broad', 'deep', 'direct', 'real', 'years', 'year', 'his', 'her', 'their', 'its', 'this', 'that', 'similar', 'same',
  'project', 'projects', 'work', 'is', 'are', 'not', 'only', 'enough', 'limited', 'extensive', 'proven', 'hands',
  'most', 'best', 'lot', 'lots', 'plenty', 'considerable', 'significant', 'substantial', 'wide', 'long', 'varied',
  'overall', 'total', 'combined', 'senior', 'junior', 'lack', 'lacks', 'lacking', 'without', 'never',
  // Italian
  'e', 'o', 'ma', 'di', 'da', 'del', 'della', 'dei', 'degli', 'con', 'su', 'per', 'ha', 'hanno', 'anche', 'una', 'un', 'uno',
  'la', 'il', 'lo', 'le', 'gli', 'i', 'molta', 'molto', 'poca', 'poco', 'pregressa', 'diretta', 'buona', 'ampia', 'nel',
  'nella', 'nei', 'negli', 'ambito', 'non', 'sua', 'loro', 'maggiore', 'lunga', 'notevole', 'significativa', 'vasta',
  'più', 'piu', 'nessuna', 'senza',
]);
// A sentence with a negation anywhere is not checked for experience (B-569, spec 2026-12-16-team-assistant-fixes
// §5): telling "no medical experience" from "is not busy and has medical experience" is left to the live judge.
// Whole words only, accents included ("nonetheless" is no negation).
const NEGATION = /(?<![\p{L}])(?:no|not|never|without|lack|lacks|lacking|neither|nor|non|nessuna|nessun|senza|manca)(?![\p{L}])/iu;
const SCORE_WORD = /\b(score[sd]?|scoring|punteggio|punteggi)\b/i;
const WEIGHT_WORD = /\b(weight|weights|weighted|weighting|peso|pesi|pesato|pesata)\b/i;
const UNIT_AFTER = /^\s*(%|h\b|h\/|hours?\b|ore\b|weeks?\b|settiman)/i;
const EXPERIENCE_PATTERNS = [
  /\bexperience\s+(?:in|with|on)\s+(?:the\s+|a\s+|an\s+)?([\p{L}'’-]+)(?:\s+([\p{L}'’-]+))?/giu,
  /([\p{L}'’-]+)\s+experience\b/giu,
  /\besperienz[ae]\s+(?:(?:in\s+ambito|nell'ambito(?:\s+del(?:la)?)?|in|con|su|nel|nella|nei|negli|di)\s+)?([\p{L}'’-]+)(?:\s+([\p{L}'’-]+))?/giu,
];

const words = text => String(text).normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter(Boolean);
const stem = w => w.slice(0, 5);
const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;
const near = (a, b) => Math.abs(a - b) < 1e-9;
const matchesValue = (n, values) => values.some(v => near(v, n) || near(round(v, 0), n) || near(round(v, 1), n));

// A reply → sentences. Lines first; a leading list marker ("1.", "-", "*") is dropped so it never
// closes a sentence; then split on . ! ? followed by a space.
function sentencesOf(reply) {
  const out = [];
  for (const raw of String(reply || '').split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:\d+[.)]|[-*•])\s+/, '').replace(/\*\*/g, '').trim();
    if (!line) continue;
    for (const s of line.split(/(?<=[.!?])\s+(?=\S)/)) if (s.trim()) out.push(s.trim());
  }
  return out;
}

// Numbers written in a text: [{ raw, value, percent, unit }]. Dates and four-digit years are skipped.
function numbersOf(text) {
  const cleaned = String(text)
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ');
  const out = [];
  for (const m of cleaned.matchAll(/(?<![\p{L}\d])\d+(?:[.,]\d+)*/gu)) {
    const raw = m[0];
    let value;
    if (/^\d{1,3}(?:,\d{3})+$/.test(raw)) value = Number(raw.replace(/,/g, ''));
    else if (/^\d+,\d+$/.test(raw)) value = Number(raw.replace(',', '.'));
    else value = Number(raw);
    if (!Number.isFinite(value)) continue;
    if (/^\d{4}$/.test(raw) && value >= 1900 && value <= 2199) continue;
    const after = cleaned.slice(m.index + raw.length);
    out.push({ raw, value, percent: /^\s*%/.test(after), unit: UNIT_AFTER.test(after) });
  }
  return out;
}

// Every number the model received: numeric fields and numbers written inside strings.
function collectValues(node, out = []) {
  if (typeof node === 'number' && Number.isFinite(node)) out.push(node);
  else if (typeof node === 'string') for (const n of numbersOf(node)) out.push(n.value);
  else if (Array.isArray(node)) for (const x of node) collectValues(x, out);
  else if (node && typeof node === 'object') for (const v of Object.values(node)) collectValues(v, out);
  return out;
}
function collectNames(node, out = new Set()) {
  if (Array.isArray(node)) for (const x of node) collectNames(x, out);
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'name' && typeof v === 'string') out.add(normalizeName(v));
      else collectNames(v, out);
    }
  }
  return out;
}

// The proposed team's assigned people count as rows too: they may sit below the rows the tables show.
const proposedRows = c => (c.result.proposed || []).filter(e => e.status === 'assigned' && e.name)
  .map(e => ({ name: e.name, score: e.score, roleLabel: e.personRoleLabel, rationale: e.rationale }));
const rankRows = toolCalls => toolCalls.filter(c => c.name === 'rank_team' && c.result)
  .flatMap(c => [...['best', 'alternative', 'available'].flatMap(t => (c.result[t] || []).flatMap(s => s.top || s.rows || [])), ...proposedRows(c)]);
const explains = toolCalls => toolCalls.filter(c => c.name === 'explain_resource' && c.result && c.result.name);

// The scores of P a reply may cite: row.score/row.rank, and for explain_resource the score of the table P is in
// (usedInTable not null) and its availableRank.
function scoresOf(key, toolCalls) {
  const out = [];
  for (const r of rankRows(toolCalls)) if (normalizeName(r.name) === key) out.push(r.score, r.rank);
  for (const c of explains(toolCalls)) {
    if (normalizeName(c.result.name) !== key) continue;
    if (c.result.usedInTable) out.push(c.result.score);
    out.push(c.result.availableRank);
  }
  return out.filter(n => typeof n === 'number');
}

// Word stems of P's evidence: the rationale without its "similar projects" part, and explain_resource's
// job title, tags, topics and task names, plus the label of every job title found there.
function evidenceStems(key, toolCalls, roles) {
  const parts = [];
  for (const r of rankRows(toolCalls)) {
    if (normalizeName(r.name) !== key) continue;
    parts.push(r.roleLabel || '', ...String(r.rationale || '').split(/;\s*/).filter(p => !/^similar projects:/i.test(p.trim())));
  }
  for (const c of explains(toolCalls)) {
    const x = c.result;
    if (normalizeName(x.name) !== key) continue;
    const ev = x.evidence || {};
    const rr = x.resourceRole && typeof x.resourceRole === 'object' ? `${x.resourceRole.code || ''} ${x.resourceRole.label || ''}` : (x.resourceRole || '');
    parts.push(rr, ...(ev.tags || []).map(t => `${t.list || ''} ${t.value || ''}`),
      ...(ev.topics || []).map(t => t.name), ...(ev.tasks || []).map(t => t.name));
  }
  const text = parts.join(' ');
  for (const r of roles || []) if (r.code && r.label && text.includes(r.code)) parts.push(r.label);
  return new Set(words(parts.join(' ')).map(stem));
}

// Full names in a sentence, as given in resourceNames.
function peopleIn(sentence, resourceNames) {
  const toks = words(sentence);
  const found = [];
  for (const name of resourceNames) {
    const key = normalizeName(name);
    const k = key ? key.split(' ').length : 0;
    if (!k) continue;
    for (let i = 0; i + k <= toks.length; i++) {
      if (normalizeName(toks.slice(i, i + k).join(' ')) === key) { found.push({ name, key }); break; }
    }
  }
  return found;
}

// The experience claims of a sentence: ['medical', 'Medical writing', …]. Dropped: stopwords, possessives
// ("Writer's experience") and words of a person's name in the sentence; none at all in a sentence with a negation.
function experienceClaims(sentence, nameWords) {
  const out = [];
  if (NEGATION.test(sentence)) return out;
  for (const re of EXPERIENCE_PATTERNS) {
    for (const m of sentence.matchAll(re)) {
      const ws = [m[1], m[2]].filter(Boolean).filter(w => {
        const k = words(w)[0] || '';
        return !/['’]s$/i.test(w) && !STOPWORDS.has(k) && !nameWords.has(k);
      });
      if (ws.length) out.push(ws.join(' '));
    }
  }
  return out;
}

// context: optional, the other data the model received (the project data block and the params in force);
// its numbers count as supported, nothing else of it does.
function checkReply({ reply, toolCalls = [], resourceNames = [], roles = [], context = null }) {
  const results = toolCalls.map(c => c.result);
  const values = collectValues([results, context]);
  const named = collectNames(results);
  const issues = [];
  const seen = new Set();
  const add = (kind, text, sentence) => {
    const k = `${kind}|${text}|${sentence}`;
    if (!seen.has(k)) { seen.add(k); issues.push({ kind, text, sentence }); }
  };

  for (const sentence of sentencesOf(reply)) {
    const before = issues.length;
    const people = peopleIn(sentence, resourceNames);
    for (const p of people) if (!named.has(p.key)) add('unknown-person', p.name, sentence);

    for (const term of INTERNAL_PARAMS) if (new RegExp(`\\b${term}\\b`).test(sentence)) add('internal-term', term, sentence);
    const numbers = numbersOf(sentence);
    const handled = new Set();
    if (WEIGHT_WORD.test(sentence)) {
      for (const n of numbers) if (n.percent) { add('internal-term', `${n.raw}%`, sentence); handled.add(n); }
    }

    if (people.length && SCORE_WORD.test(sentence)) {
      const valid = people.flatMap(p => scoresOf(p.key, toolCalls));
      if (valid.length) {
        for (const n of numbers) {
          if (handled.has(n) || n.unit) continue;
          if (!matchesValue(n.value, valid)) { add('wrong-score', n.raw, sentence); handled.add(n); }
        }
      }
    }

    const claims = experienceClaims(sentence, new Set(people.flatMap(p => p.key.split(' '))));
    for (const p of people) {
      if (!claims.length) break;
      const stems = evidenceStems(p.key, toolCalls, roles);
      for (const claim of claims) {
        if (!words(claim).every(w => stems.has(stem(w)))) add('unsupported-experience', claim, sentence);
      }
    }

    for (const n of numbers) if (!handled.has(n) && !matchesValue(n.value, values)) add('unsupported-number', n.raw, sentence);

    const mine = issues.splice(before);
    mine.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
    issues.push(...mine);
  }
  return { issues };
}

module.exports = { INTERNAL_PARAMS, checkReply };
