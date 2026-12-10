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
        <input type="tel" id="wl-pin" maxlength="6" inputmode="numeric" placeholder="이어받기 코드 (숫자 6자리)" autocomplete="off" style="margin-top:8px">
        <p class="muted" style="margin:6px 0 0;font-size:12px">🔑 폰을 바꾸거나 다른 브라우저로 열 때 <b>같은 닉네임 + 이 코드</b>를 입력하면 점수가 그대로 이어져요. 꼭 기억해 두세요.</p>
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
      const pin = box.querySelector('#wl-pin').value.trim();
      if ([...nickname].length < 2) { err.textContent = '닉네임은 2자 이상으로 정해 주세요'; return; }
      if (!/^\d{6}$/.test(pin)) { err.textContent = '이어받기 코드는 숫자 6자리로 정해 주세요'; return; }
      ok.disabled = true; err.textContent = '';
      try {
        const res = await fetch(API + '/api/nickname', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceId: deviceId(), nickname, pin }),
        });
        const data = await res.json();
        if (!res.ok) { err.textContent = data.error || '닉네임을 저장하지 못했어요'; ok.disabled = false; return; }
        if (data.device) store.set('device', data.device); // 이어받기: 원래 기기 번호를 가져옴
        store.set('nick', data.nick);
        store.set('pinSet', 1);
        store.set('region', region);
        if (data.resumed) toast(`${data.nick} 님, 점수를 이어받았어요!`);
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
  await gate();
  if (!store.get('nick')) await welcome();
  updateHeader();
  afterWelcome();
  if (ctx.words.length) go(location.hash.slice(1) || 'learn');
  board.flush();
}

start();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// ── 앱 설치 흐름: 카톡 링크 → 브라우저(크롬/사파리)로 열기 → 앱 설치 ──
const ua = navigator.userAgent, pageUrl = location.href.split('#')[0];
const android = /Android/i.test(ua), ios = /iPhone|iPad|iPod/i.test(ua);
const inApp = /KAKAOTALK|NAVER|Line\/|Instagram|FBAN|FBAV|DaumApps/i.test(ua);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
let installEvt = null;

// 1) 카톡·네이버 등 앱 안에서 열렸으면, 닉네임보다 먼저 '브라우저에서 열기'를 크게 보여줌 (앱 안과 브라우저는 저장 공간이 달라서)
function externalHref() {
  if (/KAKAOTALK/i.test(ua)) return 'kakaotalk://web/openExternal?url=' + encodeURIComponent(pageUrl);
  if (android) return 'intent://' + pageUrl.replace(/^https?:\/\//, '') + '#Intent;scheme=https;package=com.android.chrome;end';
  return '';
}
function gate() {
  return new Promise(resolve => {
    const href = externalHref();
    if (!inApp || standalone() || sessionStorage.getItem('vc:gateSkip')) return resolve();
    const box = document.getElementById('gate');
    const how = ios ? '<div class="steps">① 오른쪽 아래(또는 위) <b>⋯ / 공유</b> 버튼<br>② <b>Safari로 열기</b> 선택<br>③ Safari에서 <b>공유 → 홈 화면에 추가</b></div>'
                    : '<div class="steps">① 아래 버튼을 누르면 크롬이 열려요<br>② 크롬에서 <b>설치</b> 버튼을 누르면 앱 완성!</div>';
    box.hidden = false;
    box.innerHTML = `<div style="font-size:44px">📲</div><h2>앱으로 설치하고 열어요</h2>
      <p>지금은 카톡 안의 화면이라 설치가 안 돼요.<br>브라우저로 열면 홈 화면에 앱을 만들 수 있어요.</p>
      ${href ? `<a class="btn" href="${href}">${/KAKAOTALK/i.test(ua) ? '브라우저에서 열기' : '크롬에서 열기'}</a>` : ''}${how}
      <button class="skip" id="gate-skip">설치 없이 여기서 계속</button>`;
    box.querySelector('#gate-skip').onclick = () => { sessionStorage.setItem('vc:gateSkip', '1'); box.hidden = true; resolve(); };
    // 카톡 안드로이드는 자동으로 한 번 시도 (막히면 버튼을 누르면 됨)
    if (href && !sessionStorage.getItem('vc:gateTry')) { sessionStorage.setItem('vc:gateTry', '1'); setTimeout(() => { location.href = href; }, 400); }
  });
}

// 2) 브라우저에서 열렸으면 설치 버튼(크롬) 또는 홈 화면 추가 안내(사파리·기타)
function showInstall(html, withBtn) {
  const box = document.getElementById('install');
  if (standalone() || sessionStorage.getItem('vc:installHide')) return;
  box.hidden = false;
  box.innerHTML = `<span>${html}</span>${withBtn ? '<button class="btn" id="inst-go">앱 설치</button>' : ''}<button class="icon-btn" id="inst-x" aria-label="닫기">✕</button>`;
  box.querySelector('#inst-x').onclick = () => { sessionStorage.setItem('vc:installHide', '1'); box.hidden = true; };
  const g = box.querySelector('#inst-go');
  if (g) g.onclick = async () => {
    if (!installEvt) return;
    installEvt.prompt();
    await installEvt.userChoice.catch(() => {});
    installEvt = null; box.hidden = true;
  };
}
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installEvt = e;
  if (!document.getElementById('welcome').hidden) return; // 닉네임 정하는 중이면 끝난 뒤에 (아래 afterWelcome)
  showInstall('📲 홈 화면에 <b>앱으로 설치</b>할 수 있어요', true);
});
window.addEventListener('appinstalled', () => { document.getElementById('install').hidden = true; });
function afterWelcome() {
  if (standalone() || inApp) return;
  if (installEvt) return showInstall('📲 홈 화면에 <b>앱으로 설치</b>할 수 있어요', true);
  setTimeout(() => {
    if (installEvt) return showInstall('📲 홈 화면에 <b>앱으로 설치</b>할 수 있어요', true);
    if (ios) showInstall('📲 앱으로 설치: 아래 <b>공유 버튼 → 홈 화면에 추가</b>', false);
    else if (android) showInstall('📲 앱으로 설치: 브라우저 <b>⋮ 메뉴 → 앱 설치(홈 화면에 추가)</b>', false);
  }, 2500);
}
