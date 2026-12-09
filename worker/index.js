// 우리반 베트남어 순위표 서버 (Cloudflare Worker + D1)
// - 점수는 바로 저장, 순위는 매시간 정각(cron) 계산한 스냅샷만 공개 → "매시간 게시"
// - 지난주 1~3등은 명예의 전당(hall)에 영구 저장
import { weekStart, validNick, rank, cleanXp, nextHour } from './logic.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS },
});
const err = (status, message) => json({ error: message }, status);
const validDevice = d => typeof d === 'string' && /^[\w-]{8,64}$/.test(d);

async function body(req) {
  try { return await req.json(); } catch { return null; }
}

async function weekRanking(db, week) {
  const { results } = await db.prepare(
    `SELECT p.nick AS nick, SUM(s.xp) AS xp FROM scores s JOIN players p ON p.device = s.device
     WHERE s.week = ? GROUP BY s.device`).bind(week).all();
  return rank(results);
}

export async function buildSnapshot(db, now = Date.now()) {
  const week = weekStart(now);
  const prev = weekStart(now - 7 * 86400000);
  // 지난주 명예의 전당 기록 (한 번만)
  const has = await db.prepare('SELECT 1 FROM hall WHERE week = ?').bind(prev).first();
  if (!has) {
    const top = (await weekRanking(db, prev)).filter(x => x.rank <= 3);
    if (top.length) await db.prepare('INSERT INTO hall (week, json) VALUES (?, ?)').bind(prev, JSON.stringify(top)).run();
  }
  const weekRows = await weekRanking(db, week);
  const { results: totalRows } = await db.prepare(
    `SELECT p.nick AS nick, SUM(s.xp) AS xp FROM scores s JOIN players p ON p.device = s.device GROUP BY s.device`).all();
  const { results: hallRows } = await db.prepare('SELECT week, json FROM hall ORDER BY week DESC LIMIT 30').all();
  const snap = {
    updatedAt: now, nextAt: nextHour(now), week, weekRows,
    totalRows: rank(totalRows),
    hall: hallRows.map(h => ({ week: h.week, top: JSON.parse(h.json) })),
  };
  await db.prepare('INSERT INTO snapshot (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json')
    .bind(JSON.stringify(snap)).run();
  return snap;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const db = env.DB;
    const now = Date.now();

    if (url.pathname === '/api/board' && req.method === 'GET') {
      const row = await db.prepare('SELECT json FROM snapshot WHERE id = 1').first();
      return json(row ? JSON.parse(row.json) : await buildSnapshot(db, now));
    }

    if (url.pathname === '/api/me' && req.method === 'GET') {
      const device = url.searchParams.get('device');
      if (!validDevice(device)) return err(400, '기기 정보가 올바르지 않아요');
      const p = await db.prepare('SELECT nick FROM players WHERE device = ?').bind(device).first();
      return json({ nick: p ? p.nick : null });
    }

    if (url.pathname === '/api/nickname' && req.method === 'PUT') {
      const b = await body(req);
      if (!b || !validDevice(b.deviceId)) return err(400, '기기 정보가 올바르지 않아요');
      if (!validNick(b.nickname)) return err(400, '닉네임은 2~12자로, 특수문자 < > & " \' 없이 정해 주세요');
      const nick = b.nickname.trim();
      const taken = await db.prepare('SELECT device FROM players WHERE nick = ? COLLATE NOCASE').bind(nick).first();
      if (taken && taken.device !== b.deviceId) return err(409, '이미 다른 분이 쓰는 닉네임이에요');
      await db.prepare(`INSERT INTO players (device, nick, created) VALUES (?, ?, ?)
        ON CONFLICT(device) DO UPDATE SET nick = excluded.nick`).bind(b.deviceId, nick, now).run();
      return json({ ok: true, nick });
    }

    if (url.pathname === '/api/score' && req.method === 'POST') {
      const b = await body(req);
      if (!b || !validDevice(b.deviceId)) return err(400, '기기 정보가 올바르지 않아요');
      const xp = cleanXp(b.xp);
      if (xp == null) return err(400, '점수가 올바르지 않아요');
      const p = await db.prepare('SELECT 1 FROM players WHERE device = ?').bind(b.deviceId).first();
      if (!p) return err(400, '닉네임을 먼저 정해 주세요');
      const recent = await db.prepare('SELECT COUNT(*) AS n FROM scores WHERE device = ? AND ts > ?')
        .bind(b.deviceId, now - 60000).first();
      if (recent.n >= 10) return err(429, '잠시 후 다시 보내 주세요');
      const game = typeof b.game === 'string' ? b.game.slice(0, 20) : '';
      await db.prepare('INSERT INTO scores (device, week, xp, game, ts) VALUES (?, ?, ?, ?, ?)')
        .bind(b.deviceId, weekStart(now), xp, game, now).run();
      return json({ ok: true });
    }

    return err(404, 'not found');
  },

  async scheduled(event, env) {
    await buildSnapshot(env.DB, event.scheduledTime || Date.now());
  },
};
