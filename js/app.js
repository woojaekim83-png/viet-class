import { store } from './store.js';
import { speak } from './speak.js';
import { vnToday, weekKey, streak, srsNext } from './core.js';
import * as learn from './learn.js';
import * as quiz from './quiz.js';
import * as games from './games.js';
import * as board from './board.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const gtUrl = text => 'https://translate.google.com/?sl=vi&tl=ko&op=translate&text=' + encodeURIComponent(text);

const view = document.getElementById('view');
const tabs = { learn, quiz, game: games, board };
let toastTimer;

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1600);
}

function stats() {
  const wk = store.get('week', { key: '', xp: 0 });
  return {
    streak: streak(store.get('days', []), vnToday()),
    weekXp: wk.key === weekKey(Date.now()) ? wk.xp : 0,
    total: store.get('xp', 0),
  };
}

function updateHeader() {
  const s = stats();
  document.getElementById('hdr-stats').innerHTML =
    `<span class="pill" title="연속 학습일">🔥 ${s.streak}</span><span class="pill" title="이번 주 XP">⭐ ${s.weekXp}</span>`;
}

function touchDay() {
  const days = store.get('days', []);
  const t = vnToday();
  if (!days.includes(t)) { days.push(t); store.set('days', days.slice(-120)); }
}

function addXp(n, game) {
  if (!n) return;
  store.set('xp', store.get('xp', 0) + n);
  const wk = store.get('week', { key: '', xp: 0 });
  const key = weekKey(Date.now());
  store.set('week', { key, xp: (wk.key === key ? wk.xp : 0) + n });
  touchDay();
  board.enqueue(n, game);
  updateHeader();
}

// 퀴즈·게임 결과를 복습 상자(간격 반복)와 오답노트에 반영
function markResult(item, correct) {
  const srs = store.get('srs', {});
  const cur = srs[item.id] || { box: 0, due: 0 };
  srs[item.id] = srsNext(cur.box, correct, Date.now());
  store.set('srs', srs);
  const wrong = store.get('wrong', {});
  if (correct) { if (wrong[item.id]) { wrong[item.id]--; if (!wrong[item.id]) delete wrong[item.id]; } }
  else wrong[item.id] = (wrong[item.id] || 0) + 1;
  store.set('wrong', wrong);
  touchDay();
}

const ctx = { words: [], store, speak, toast, addXp, markResult, esc, gtUrl, stats, go };

function go(name) {
  if (!tabs[name]) name = 'learn';
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  if (ctx.cleanup) { ctx.cleanup(); ctx.cleanup = null; }
  view.innerHTML = '';
  window.scrollTo(0, 0);
  tabs[name].render(view, ctx);
  if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
}

document.getElementById('tabs').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) go(b.dataset.tab);
});

async function loadWords() {
  const res = await fetch('words.json', { cache: 'no-cache' });
  const data = await res.json();
  return data.items;
}

async function start() {
  const splash = document.getElementById('splash');
  const bar = splash.querySelector('.bar i');
  requestAnimationFrame(() => { bar.style.width = '100%'; });
  const minWait = new Promise(r => setTimeout(r, 1300));
  try {
    ctx.words = await loadWords();
  } catch {
    view.innerHTML = '<div class="empty">단어 데이터를 불러오지 못했습니다.<br>인터넷 연결을 확인한 뒤 새로고침해 주세요.</div>';
  }
  const pool = ctx.words.filter(w => w.extra);
  if (pool.length) {
    const w = pool[Math.floor(Math.random() * pool.length)];
    document.getElementById('splash-quote').textContent = `오늘의 한마디 · ${w.vi} — ${w.means[0]}`;
  }
  await minWait;
  splash.classList.add('hide');
  setTimeout(() => splash.remove(), 500);
  updateHeader();
  if (ctx.words.length) go(location.hash.slice(1) || 'learn');
  board.flush();
}

start();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
