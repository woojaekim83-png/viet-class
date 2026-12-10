// 순위표 순수 로직 — worker/test/logic.test.mjs 로 검증
const VN = 7 * 3600000;

export function weekStart(ts) {
  const d = new Date(ts + VN);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export function validNick(s) {
  if (typeof s !== 'string') return false;
  const t = s.trim();
  const len = [...t].length;
  return len >= 2 && len <= 12 && !/[<>&"'\u0000-\u001f]/.test(t);
}

export function rank(rows) {
  const sorted = rows.slice().sort((a, b) => b.xp - a.xp);
  let prev = null, r = 0;
  return sorted.map((x, i) => {
    if (x.xp !== prev) { r = i + 1; prev = x.xp; }
    return { ...x, rank: r };
  });
}

export function cleanXp(x) {
  return Number.isInteger(x) && x >= 1 && x <= 300 ? x : null;
}

export function nextHour(ts) {
  return Math.floor(ts / 3600000) * 3600000 + 3600000;
}

// 이어받기 코드: 숫자 6자리
export function validPin(p) { return typeof p === 'string' && /^\d{6}$/.test(p); }
