import { store } from './store.js';
import { speak } from './speak.js';
import { vnToday, weekKey, streak, srsNext } from './core.js';
import * as learn from './learn.js';
import * as quiz from './quiz.js';
import * as games from './games.js';
import * as board from './board.js';
import { API } from './config.js';
import { deviceId } from './store.js';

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
    `<button class="pill" data-tip="🔥 연속 학습 ${s.streak}일째 (하루라도 빠지면 0부터)">🔥${s.streak}</button><button class="pill" data-tip="⭐ 이번 주 XP ${s.weekXp}점 (월요일에 0으로 시작)">⭐${s.weekXp}</button>`;
  const nick = store.get('nick');
  const el = document.getElementById('hdr-nick');
  el.textContent = nick || '';
  el.hidden = !nick;
}

document.getElementById('hdr-stats').addEventListener('click', e => {
  const b = e.target.closest('[data-tip]');
  if (b) toast(b.dataset.tip);
});
// 구글 번역: 화면에서 글자를 선택하고 누르면 그 글자를, 아니면 빈 번역창을 엽니다
document.getElementById('gt').addEventListener('click', () => {
  const sel = String(window.getSelection() || '').trim();
  window.open(gtUrl(sel), '_blank', 'noopener');
});

// 처음 열었을 때 닉네임·지역을 정하는 환영 화면
function welcome() {
  return new Promise(resolve => {
    const box = document.getElementById('welcome');
    let region = store.get('region', 'north');
    box.hidden = false;
    box.innerHTML = `
      <div class="wl-card">
        <img src="icon-192.png" alt="">
        <h2>26하 내정발령에 오신 걸 환영해요 👋</h2>
        <p class="muted">순위표와 상단에 보일 <b>닉네임</b>을 정해 주세요. 실명은 받지 않아요.</p>
        <input type="text" id="wl-nick" maxlength="12" placeholder="닉네임 (2~12자)" autocomplete="off">
        <p class="muted" style="margin:14px 0 6px">어느 지역 발음으로 공부할까요? (나중에 바꿀 수 있어요)</p>
        <div class="seg" id="wl-rg">
          <button data-r="north" class="${region === 'north' ? 'on' : ''}">북부 · 하노이</button>
          <button data-r="south" class="${region === 'south' ? 'on' : ''}">남부 · 호치민</button>
        </div>
        <button class="btn block" id="wl-ok" style="margin-top:16px">시작하기</button>
        <p class="wl-err" id="wl-err"></p>
      </div>`;
    box.querySelector('#wl-rg').addEventListener('click', e => {
      const b = e.target.closest('[data-r]'); if (!b) return;
      region = b.dataset.r;
      box.querySelectorAll('#wl-rg button').forEach(x => x.classList.toggle('on', x === b));
    });
    const ok = box.querySelector('#wl-ok'), err = box.querySelector('#wl-err');
    ok.addEventListener('click', async () => {
      const nickname = box.querySelector('#wl-nick').value.trim();
      if ([...nickname].length < 2) { err.textContent = '닉네임은 2자 이상으로 정해 주세요'; return; }
      ok.disabled = true; err.textContent = '';
      try {
        const res = await fetch(API + '/api/nickname', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceId: deviceId(), nickname }),
        });
        const data = await res.json();
        if (!res.ok) { err.textContent = data.error || '닉네임을 저장하지 못했어요'; ok.disabled = false; return; }
        store.set('nick', data.nick);
        store.set('region', region);
        box.hidden = true; box.innerHTML = '';
        resolve();
      } catch {
        err.textContent = '서버에 연결할 수 없어요. 인터넷을 확인하고 다시 눌러 주세요';
        ok.disabled = false;
      }
    });
  });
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
  ctx.packs = data.packs || [];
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
  if (!store.get('nick')) await welcome();
  updateHeader();
  if (ctx.words.length) go(location.hash.slice(1) || 'learn');
  board.flush();
}

start();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// ── 앱 설치 안내 (크롬의 '앱 설치'가 안 뜨는 경우를 위해 앱 안에 설치 버튼을 둠) ──
let installEvt = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function showInstall(html, withBtn) {
  const box = document.getElementById('install');
  if (standalone() || store.get('installHide') === vnToday()) return;
  box.hidden = false;
  box.innerHTML = `<span>${html}</span>${withBtn ? '<button class="btn" id="inst-go">설치</button>' : ''}<button class="icon-btn" id="inst-x" aria-label="닫기">✕</button>`;
  box.querySelector('#inst-x').onclick = () => { store.set('installHide', vnToday()); box.hidden = true; };
  const go = box.querySelector('#inst-go');
  if (go) go.onclick = async () => {
    if (!installEvt) return;
    installEvt.prompt();
    await installEvt.userChoice.catch(() => {});
    installEvt = null; box.hidden = true;
  };
}
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installEvt = e;
  showInstall('📲 홈 화면에 앱으로 설치할 수 있어요', true);
});
window.addEventListener('appinstalled', () => { document.getElementById('install').hidden = true; });
// 크롬이 아닌 곳(카카오톡·네이버 앱 안, 삼성 인터넷 등)에서 열면 '크롬에서 열기'부터 안내 → 크롬에서 열리면 위의 '설치' 버튼이 뜸
setTimeout(() => {
  if (installEvt || standalone()) return;
  const ua = navigator.userAgent, url = location.href.split('#')[0];
  const android = /Android/i.test(ua), ios = /iPhone|iPad|iPod/i.test(ua);
  const inApp = /KAKAOTALK|NAVER|Line\/|Instagram|FBAN|FBAV|DaumApps/i.test(ua);
  const chromeAndroid = android && /Chrome\//.test(ua) && !/SamsungBrowser|; wv\)|EdgA|OPR\//.test(ua) && !inApp;
  if (chromeAndroid) return; // 크롬이면 설치 이벤트를 기다림
  let href = '';
  if (/KAKAOTALK/i.test(ua)) href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(url);
  else if (android) href = 'intent://' + url.replace(/^https?:\/\//, '') + '#Intent;scheme=https;package=com.android.chrome;end';
  const box = document.getElementById('install');
  if (href) {
    showInstall('📲 크롬에서 열면 <b>앱으로 설치</b>할 수 있어요', false);
    if (!box.hidden) box.querySelector('span').insertAdjacentHTML('afterend', `<a class="btn" href="${href}">${/KAKAOTALK/i.test(ua) ? '브라우저에서 열기' : '크롬에서 열기'}</a>`);
  } else if (ios) showInstall('📲 앱으로 설치: 사파리 아래 <b>공유 버튼 → 홈 화면에 추가</b>' + (inApp ? ' (지금 화면은 앱 안 브라우저라 사파리로 열어야 해요)' : ''), false);
}, 1500);
