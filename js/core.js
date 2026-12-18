// 순수 로직 (화면과 무관) — tests/core.test.mjs 로 검증
const DAY = 86400000;

export function strip(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
}

export function makeRng(seed = Date.now()) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(arr, r = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const valueOf = (item, field) => field === 'mean' ? (item.means[0] || '') : (item[field] || '');

export function pickChoices(items, answer, n = 4, field = 'mean', r = Math.random) {
  const av = strip(valueOf(answer, field));
  const seen = new Set([av]);
  const others = shuffle(items.filter(x => x.id !== answer.id && valueOf(x, field)), r)
    .sort((x, y) => (y.kind === answer.kind) - (x.kind === answer.kind));
  const picked = [];
  for (const x of others) {
    const v = strip(valueOf(x, field));
    if (seen.has(v)) continue;
    seen.add(v);
    picked.push(x);
    if (picked.length === n - 1) break;
  }
  return shuffle([answer, ...picked], r);
}

const TYPES = {
  mean2vi: { need: () => true, prompt: it => it.means.join(', '), field: 'vi' },
  vi2mean: { need: () => true, prompt: it => it.vi, field: 'mean' },
  ex2ko: { need: it => it.ex && it.exKo, prompt: it => it.ex, field: 'exKo' },
};

export function makeQuestion(type, pool, r = Math.random, forced = null) {
  const T = TYPES[type];
  const cand = pool.filter(T.need);
  const field = T.field;
  const distinct = new Set(cand.map(x => strip(valueOf(x, field))));
  if (distinct.size < 4) return null;
  const item = forced && T.need(forced) ? forced : cand[Math.floor(r() * cand.length)];
  const choices = pickChoices(cand, item, 4, field, r).map(x => ({ id: x.id, label: valueOf(x, field), item: x }));
  return { type, item, prompt: T.prompt(item), choices, answerId: item.id };
}

const BOX_DAYS = [0, 1, 3, 7, 14];
export function srsNext(box, correct, now) {
  if (!correct) return { box: 1, due: now + DAY };
  const nb = Math.min(box + 1, 4);
  return { box: nb, due: now + BOX_DAYS[nb] * DAY };
}

const ymd = d => d.toISOString().slice(0, 10);
export function streak(days, today) {
  const set = new Set(days);
  const d = new Date(today + 'T00:00:00Z');
  if (!set.has(today)) d.setUTCDate(d.getUTCDate() - 1);
  let n = 0;
  while (set.has(ymd(d))) { n++; d.setUTCDate(d.getUTCDate() - 1); }
  return n;
}

// 베트남 시간(UTC+7) 기준 이번 주 월요일 날짜
export function weekKey(ts) {
  const d = new Date(ts + 7 * 3600000);
  const dow = (d.getUTCDay() + 6) % 7; // 월=0
  d.setUTCDate(d.getUTCDate() - dow);
  return ymd(d);
}
export const vnToday = (ts = Date.now()) => ymd(new Date(ts + 7 * 3600000));

// ── 성조 ──
const TONES = ['', '́', '̀', '̉', '̃', '̣']; // 평, 사, 후옌, 호이, 응아, 낭
const TONE_SET = new Set(TONES.slice(1));
const SPECIAL = new Set(['ă', 'â', 'ê', 'ô', 'ơ', 'ư']);
const VOWELS = new Set(['a', 'ă', 'â', 'e', 'ê', 'i', 'o', 'ô', 'ơ', 'u', 'ư', 'y']);

function splitTone(ch) {
  const d = ch.normalize('NFD');
  const tone = [...d].find(c => TONE_SET.has(c)) || '';
  const base = [...d].filter(c => !TONE_SET.has(c)).join('').normalize('NFC');
  return { base, tone };
}

export function toneVariants(word) {
  const chars = [...word.normalize('NFC')];
  const parts = chars.map(splitTone);
  const bases = parts.map(p => p.base.toLowerCase());
  let pos = parts.findIndex(p => p.tone);
  if (pos < 0) {
    const vi = bases.map((b, i) => i).filter(i => VOWELS.has(bases[i]))
      .filter(i => !((bases[i] === 'u' && bases[i - 1] === 'q') || (bases[i] === 'i' && bases[i - 1] === 'g' && VOWELS.has(bases[i + 1]))));
    if (!vi.length) return [word];
    const sp = vi.filter(i => SPECIAL.has(bases[i]));
    const last = vi[vi.length - 1];
    if (sp.length) pos = sp[sp.length - 1];
    else if (last < bases.length - 1) pos = last;
    else pos = vi.length >= 2 ? vi[vi.length - 2] : vi[0];
  }
  const plain = bases.join('');
  const stop = /(p|t|c|ch)$/.test(strip(plain));
  const tones = stop ? ['́', '̣'] : TONES;
  const out = tones.map(t => {
    const c = chars.slice();
    c[pos] = (parts[pos].base + t).normalize('NFC');
    return c.map((x, i) => i === pos ? x : parts[i].base + parts[i].tone).join('').normalize('NFC');
  });
  return [...new Set(out)];
}

// 단어(철자)에 붙은 성조 번호 0~5 (여러 음절이면 처음 나오는 성조 부호)
export function toneOf(word) {
  for (const ch of String(word).normalize('NFC')) {
    const { tone } = splitTone(ch);
    if (tone) return TONES.indexOf(tone);
  }
  return 0;
}
export const TONE_INFO = [
  ['ngang', '평평하게'], ['sắc', '끝을 올림'], ['huyền', '낮게 내림'],
  ['hỏi', '내렸다가 올림'], ['ngã', '꺾이며 올림'], ['nặng', '짧고 낮게 끊음'],
];
