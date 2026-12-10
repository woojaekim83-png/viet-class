import { store, deviceId } from './store.js';
import { API } from './config.js';

// ── 점수 전송: 기기에 쌓아 두었다가 닉네임이 있고 연결되면 보냄 ──
export function enqueue(xp, game) {
  const q = store.get('pending', []);
  let left = Math.round(xp);
  while (left > 0) { const n = Math.min(300, left); q.push({ xp: n, game }); left -= n; }
  store.set('pending', q.slice(-200));
  flush();
}

let flushing = false;
export async function flush() {
  if (flushing || !store.get('nick')) return;
  flushing = true;
  try {
    let q = store.get('pending', []);
    while (q.length) {
      const it = q[0];
      const res = await fetch(API + '/api/score', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: deviceId(), xp: it.xp, game: it.game }),
      });
      if (res.status === 429) break;          // 잠시 후 다시
      if (!res.ok && res.status !== 400) break; // 서버 문제: 다음에
      q = q.slice(1);                           // 성공 또는 잘못된 점수(버림)
      store.set('pending', q);
    }
  } catch { /* 오프라인: 다음에 */ }
  flushing = false;
}

const hhmm = ts => new Date(ts).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
const medal = r => (r === 1 ? '🥇' : r === 2 ? '🥈' : r === 3 ? '🥉' : r);
let tab = 'total';

function nickForm(root, ctx, current = '') {
  root.innerHTML = `
    <h2>순위표 참가</h2>
    <div class="card">
      <p style="margin-top:0">순위표에는 <b>직접 정한 닉네임</b>만 보입니다. 실명은 받지 않아요.</p>
      <input type="text" id="nk" maxlength="12" placeholder="닉네임 (2~12자)" value="${ctx.esc(current)}">
      ${current ? '' : '<input type="tel" id="nkpin" maxlength="6" inputmode="numeric" placeholder="이어받기 코드 (숫자 6자리)" style="margin-top:8px"><p class="muted">🔑 다른 기기에서 같은 닉네임+코드로 점수를 이어받을 수 있어요.</p>'}
      <p class="muted">순위는 매시간 정각에 새로 게시되고, 매주 1~3등은 명예의 전당에 영구히 남습니다.</p>
      <button class="btn block" id="nkok">이 닉네임으로 참가</button>
      ${current ? '<button class="btn sec block" id="nkcancel" style="margin-top:8px">취소</button>' : ''}
    </div>`;
  const input = root.querySelector('#nk');
  root.querySelector('#nkcancel')?.addEventListener('click', () => render(root, ctx));
  root.querySelector('#nkok').addEventListener('click', async () => {
    const nickname = input.value.trim();
    if ([...nickname].length < 2) return ctx.toast('닉네임은 2자 이상으로 정해 주세요');
    const pin = root.querySelector('#nkpin')?.value.trim() || undefined;
    if (!current && !/^\d{6}$/.test(pin || '')) return ctx.toast('이어받기 코드는 숫자 6자리로 정해 주세요');
    try {
      const res = await fetch(API + '/api/nickname', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: deviceId(), nickname, pin }),
      });
      const data = await res.json();
      if (!res.ok) return ctx.toast(data.error || '닉네임을 저장하지 못했어요');
      if (data.device) store.set('device', data.device);
      if (pin) store.set('pinSet', 1);
      store.set('nick', data.nick);
      ctx.toast(`${data.nick} 님, 환영합니다!`);
      flush();
      render(root, ctx);
    } catch {
      ctx.toast('순위 서버에 연결할 수 없어요. 인터넷을 확인해 주세요');
    }
  });
}

function rows(list, me, esc) {
  if (!list.length) return '<div class="empty">아직 기록이 없어요. 첫 번째 주인공이 되어 보세요!</div>';
  return `<div class="board">${list.map(r => `
    <div class="board-row ${r.nick === me ? 'me' : ''}"><span class="rk">${medal(r.rank)}</span><span class="nm">${esc(r.nick)}</span><b>${r.xp.toLocaleString()} XP</b></div>`).join('')}</div>`;
}

export async function render(root, ctx) {
  const nick = store.get('nick');
  if (!nick) return nickForm(root, ctx);
  const { esc } = ctx;
  const s = ctx.stats();
  root.innerHTML = `
    <div class="row between"><h2>순위</h2><button class="icon-btn" id="chg">✏️ ${esc(nick)}</button></div>
    <div class="card row between" style="background:var(--lavender);border:0">
      <div><div class="muted">이번 주 내 XP (이 기기)</div><b style="font-size:22px">${s.weekXp} XP</b></div>
      <div style="text-align:right"><div class="muted">연속 학습</div><b style="font-size:22px">🔥 ${s.streak}일</b></div>
    </div>
    <div class="card" id="pincard" hidden style="background:var(--yellow);border:0">
      <b>🔑 이어받기 코드를 만들어 두세요</b>
      <p class="muted" style="margin:4px 0 8px">폰을 바꾸거나 카톡·크롬 등 다른 곳에서 열어도 <b>같은 닉네임 + 코드</b>로 점수가 이어져요.</p>
      <div class="row" style="gap:8px"><input type="tel" id="pinset" maxlength="6" inputmode="numeric" placeholder="숫자 6자리" style="flex:1"><button class="btn" id="pinok">저장</button></div>
    </div>
    <p class="muted" id="pend"></p>
    <div class="chips" id="bt">
      <button class="chip ${tab === 'total' ? 'on' : ''}" data-b="total">누적</button>
      <button class="chip ${tab === 'hall' ? 'on' : ''}" data-b="hall">🏛️ 명예의 전당</button>
    </div>
    <div id="bb"><div class="empty">불러오는 중…</div></div>`;
  root.querySelector('#chg').addEventListener('click', () => nickForm(root, ctx, nick));
  const bb = root.querySelector('#bb');
  if (!store.get('pinSet')) {
    fetch(API + '/api/me?device=' + deviceId()).then(r => r.json()).then(d => {
      if (d.hasPin) store.set('pinSet', 1); else root.querySelector('#pincard').hidden = false;
    }).catch(() => {});
    root.querySelector('#pinok').addEventListener('click', async () => {
      const pin = root.querySelector('#pinset').value.trim();
      if (!/^\d{6}$/.test(pin)) return ctx.toast('숫자 6자리로 정해 주세요');
      try {
        const res = await fetch(API + '/api/pin', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deviceId: deviceId(), pin }) });
        if (!res.ok) return ctx.toast((await res.json()).error || '저장하지 못했어요');
        store.set('pinSet', 1); root.querySelector('#pincard').hidden = true; ctx.toast('이어받기 코드를 저장했어요 🔑');
      } catch { ctx.toast('순위 서버에 연결할 수 없어요'); }
    });
  }
  let data;
  const draw = () => {
    if (!data) return;
    const info = `<p class="muted">${hhmm(data.updatedAt)} 기준 · 다음 게시 ${hhmm(data.nextAt)} (매시 정각)</p>`;
    if (tab === 'total') bb.innerHTML = info + rows(data.totalRows, nick, esc);
    if (tab === 'hall') bb.innerHTML = `<div class="hall"><h3>🏛️ 명예의 전당</h3>${data.hall.length ? data.hall.map(h => `
      <div class="wk"><small>${h.week} 주</small><div>${h.top.map(t => `${medal(t.rank)} <b>${esc(t.nick)}</b> ${t.xp} XP`).join('<br>')}</div></div>`).join('')
      : '<small>첫 주가 끝나는 월요일 0시(베트남 시간)에 첫 기록이 올라갑니다.</small>'}</div>`;
  };
  root.querySelector('#bt').addEventListener('click', e => {
    const b = e.target.closest('[data-b]'); if (!b) return;
    tab = b.dataset.b;
    root.querySelectorAll('[data-b]').forEach(x => x.classList.toggle('on', x === b));
    draw();
  });
  await flush();
  const pending = store.get('pending', []).reduce((a, b) => a + b.xp, 0);
  root.querySelector('#pend').textContent = pending ? `아직 전송 안 된 점수 ${pending} XP — 연결되면 자동으로 보냅니다.` : '';
  try {
    const res = await fetch(API + '/api/board');
    data = await res.json();
    draw();
  } catch {
    bb.innerHTML = '<div class="empty">순위 서버에 연결할 수 없어요.<br>인터넷 연결을 확인해 주세요. 점수는 이 기기에 보관됩니다.</div>';
  }
}
