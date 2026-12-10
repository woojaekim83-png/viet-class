// 상황극: 택시·식당·마사지 같은 실제 장면에서 현지인의 말에 알맞게 답하며 이어 가는 게임
// 장면은 scenes.json 에 데이터로만 적으면 늘어남 (README '상황극 장면 추가' 참고)
import { shuffle, vnToday } from './core.js';
import { playFile } from './speak.js';
import { store } from './store.js';

let cache = null;
export async function loadScenes() {
  if (!cache) cache = await (await fetch('scenes.json', { cache: 'no-cache' })).json();
  return cache;
}

const allScenes = data => data.places.flatMap(p => p.scenes.map(s => ({ ...s, place: p })));

// ── 오늘의 미션: 날짜로 정해지는 장면 하나. 하면 보너스 XP와 도장 ──
const MISSION_XP = 30;
const hashStr = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

export function missionScene(data, day = vnToday()) {
  const list = allScenes(data);
  return list[hashStr(day) % list.length];
}

export function missionInfo(today = vnToday()) {
  const m = store.get('mission', {}); // { '2026-12-10': '장면id', ... }
  let streak = 0;
  const d = new Date(today + 'T00:00:00Z');
  if (!m[today]) d.setUTCDate(d.getUTCDate() - 1);
  while (m[d.toISOString().slice(0, 10)]) { streak++; d.setUTCDate(d.getUTCDate() - 1); }
  const week = [];
  const t = new Date(today + 'T00:00:00Z');
  for (let i = 6; i >= 0; i--) {
    const x = new Date(t); x.setUTCDate(x.getUTCDate() - i);
    week.push({ day: x.toISOString().slice(0, 10), done: !!m[x.toISOString().slice(0, 10)] });
  }
  return { done: !!m[today], streak, week, xp: MISSION_XP };
}

export function missionCard(data, today = vnToday()) {
  const sc = missionScene(data, today), info = missionInfo(today);
  const dow = ['일', '월', '화', '수', '목', '금', '토'];
  return `
    <div class="mission ${info.done ? 'done' : ''}">
      <div class="m-top"><b>🎯 오늘의 미션</b><span>${info.streak ? `🔥 ${info.streak}일 연속` : '오늘 시작해 보세요'}</span></div>
      <button class="m-go" data-mission="${sc.id}">
        <span class="m-ic">${sc.place.icon}</span>
        <span class="m-tx"><b>${sc.place.name} · ${sc.title}</b><small>${info.done ? '오늘 미션 완료! 다시 해도 좋아요' : `완료하면 보너스 +${info.xp} XP`}</small></span>
        <span class="m-st">${info.done ? '✅' : '▶'}</span>
      </button>
      <div class="m-week">${info.week.map(w => `<span class="${w.done ? 'on' : ''}">${dow[new Date(w.day + 'T00:00:00Z').getUTCDay()]}<i>${w.done ? '●' : '○'}</i></span>`).join('')}</div>
    </div>`;
}

// ── 장면 고르기 ──
export function picker(root, ctx, data, back, openScene) {
  const prog = store.get('scenes', {});
  const star = n => (n ? '⭐ 완료' : '');
  root.innerHTML = `
    <div class="q-top"><button class="icon-btn" data-back>✕</button><b style="color:var(--ink)">📍 상황극</b><span></span></div>
    <p class="muted">현지인이 말을 걸어요. 상황에 알맞은 대답을 골라 대화를 끝까지 이어 보세요.</p>
    ${data.places.map(p => `
      <h3>${p.icon} ${p.name}</h3>
      <div class="scene-list">${p.scenes.map(s => `
        <button class="scene-card" data-scene="${s.id}"><span class="sc-ic">${s.stage[1] || p.icon}</span>
          <span class="sc-tx"><b>${ctx.esc(s.title)}</b><small>${s.steps.length}마디 대화</small></span>
          <span class="sc-star">${star(prog[s.id]?.best)}</span></button>`).join('')}</div>`).join('')}`;
  root.onclick = e => {
    if (e.target.closest('[data-back]')) { root.onclick = null; return back(); }
    const b = e.target.closest('[data-scene]');
    if (b) { root.onclick = null; openScene(b.dataset.scene); }
  };
}

// ── 장면 진행 ──
export function play(root, ctx, data, sceneId, { mission = false, back, again, go }) {
  const scene = allScenes(data).find(s => s.id === sceneId);
  const { esc } = ctx;
  const south = () => store.get('region', 'north') === 'south';
  const sayLine = (line, slow = false) => playFile((south() ? 's-' : 'n-') + line.h, line.vi, slow).catch(() => {});
  // 음성 파일이 없는 대사는 브라우저 음성으로
  const say = (line, slow) => (line.h ? sayLine(line, slow) : playFile(null, line.vi, slow));

  let i = 0, mistakes = 0, tries = 0, xp = 0, busy = false;
  const timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  ctx.cleanup = () => { timers.forEach(clearTimeout); root.onclick = null; };

  root.innerHTML = `
    <div class="q-top"><button class="icon-btn" data-back>✕</button><b style="color:var(--ink)">${scene.place.icon} ${esc(scene.title)}</b><span id="sp">1 / ${scene.steps.length}</span></div>
    <div class="progress"><i id="spb" style="width:0%"></i></div>
    <div class="perfect" id="pf">✨ 실수 없이 끝까지 가면 XP를 받아요</div>
    <div class="stage" id="stage"><span class="st st1">${scene.stage[0] || ''}</span><span class="st st2">${scene.stage[1] || ''}</span><span class="st st3">${scene.stage[2] || ''}</span></div>
    <p class="muted scene-intro">${esc(scene.intro)}</p>
    <div class="chat" id="chat"></div>
    <div class="opts" id="opts"></div>`;
  const chat = root.querySelector('#chat'), opts = root.querySelector('#opts'), stage = root.querySelector('#stage');
  const scroll = () => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });

  const npcBubble = (line, then) => {
    const wrap = document.createElement('div');
    wrap.className = 'msg npc';
    wrap.innerHTML = `<span class="av talk">${scene.who.icon}</span><div class="bub typing"><i></i><i></i><i></i></div>`;
    chat.appendChild(wrap); scroll(); stage.classList.add('talking');
    later(() => {
      wrap.querySelector('.bub').outerHTML = `<div class="bub"><div class="vi">${esc(line.vi)}</div><div class="ko">${esc(line.ko)}</div>
        <button class="icon-btn mini" data-say="1" aria-label="다시 듣기">🔊</button></div>`;
      wrap._line = line; say(line); scroll();
      later(() => { wrap.querySelector('.av').classList.remove('talk'); stage.classList.remove('talking'); }, 900);
      then && then();
    }, 650);
  };

  let shuffleMap = [];
  const buildOpts = () => {
    const st = scene.steps[i];
    shuffleMap = shuffle(st.o);
    opts.innerHTML = shuffleMap.map((o, k) => `
      <div class="opt"><button class="icon-btn mini" data-listen="${k}" aria-label="듣기">🔊</button>
        <button class="choice" data-o="${k}"><span class="vi">${esc(o.vi)}</span></button></div>`).join('');
    busy = false; tries = 0; scroll();
  };

  const setProgress = () => {
    root.querySelector('#sp').textContent = `${Math.min(i + 1, scene.steps.length)} / ${scene.steps.length}`;
    root.querySelector('#spb').style.width = (i / scene.steps.length * 100) + '%';
  };

  const next = () => {
    setProgress();
    if (i >= scene.steps.length) return finish();
    npcBubble(scene.steps[i].n, buildOpts);
  };

  const finish = () => {
    opts.innerHTML = '';
    npcBubble(scene.end, () => later(result, 1700));
  };

  const result = () => {
    const perfect = mistakes === 0;
    const sib = scene.place.scenes, nextScene = sib[sib.findIndex(x => x.id === scene.id) + 1] || null;
    const prog = store.get('scenes', {});
    const first = !prog[scene.id]?.best;
    let missionLine = '', gain = 0;
    if (perfect) {
      // 모든 대화를 연속으로 성공했을 때만 XP: 마디당 10 + 완료 보너스(첫 완료 20, 이후 5) (+ 오늘의 미션 30)
      gain = scene.steps.length * 10 + (first ? 20 : 5);
      const day = vnToday(), m = store.get('mission', {});
      if (mission && !m[day]) {
        m[day] = scene.id; store.set('mission', m);
        gain += MISSION_XP;
        missionLine = `<p class="m-done">🎯 오늘의 미션 완료! 보너스 +${MISSION_XP} XP</p>`;
      }
      ctx.addXp(gain, 'scene');
    }
    prog[scene.id] = { best: perfect ? 3 : (prog[scene.id]?.best || 0), count: (prog[scene.id]?.count || 0) + 1 };
    store.set('scenes', prog);
    const info = missionInfo();
    const full = scene.steps.length * 10 + (first ? 20 : 5);
    root.innerHTML = `<div class="result"><div class="muted">${esc(scene.title)}</div>
      <div class="score">${perfect ? '⭐⭐⭐ 퍼펙트!' : '💪 아쉬워요'}</div>
      ${perfect
        ? `<p>모든 대화를 한 번에 성공했어요<br><b>+${gain} XP</b>${first ? ' (첫 완료 보너스 포함)' : ''}</p>${missionLine}`
        : `<p>실수가 ${mistakes}번 있었어요.<br>XP는 <b>실수 없이 끝까지</b> 해야 쌓여요.<br><span class="muted">성공하면 +${full} XP${mission ? ' + 미션 보너스 ' + MISSION_XP : ''}</span></p>`}
      ${mission && info.done ? `<p class="muted">🔥 미션 ${info.streak}일 연속</p>` : ''}</div>
      ${nextScene ? `<p class="muted" style="text-align:center">다음 장면 · <b>${esc(nextScene.title)}</b></p>` : `<p class="muted" style="text-align:center">🎉 ${esc(scene.place.name)} 장면을 모두 둘러봤어요</p>`}
      <div class="row" style="flex-wrap:wrap">${nextScene ? `<button class="btn ${perfect ? '' : 'sec'}" data-e="next" style="flex:1 1 100%;margin-bottom:8px">다음 시나리오 ▶</button>` : ''}
        <button class="btn sec" data-e="list" style="flex:1">장면 목록</button><button class="btn ${perfect || nextScene ? 'sec' : ''}" data-e="again" style="flex:1">${perfect ? '다시 해 보기' : '다시 도전'}</button></div>`;
    root.onclick = e => {
      const b = e.target.closest('[data-e]'); if (!b) return;
      root.onclick = null;
      if (b.dataset.e === 'next') go(nextScene.id);
      else if (b.dataset.e === 'again') again(scene.id);
      else back();
    };
  };

  root.onclick = e => {
    if (e.target.closest('[data-back]')) { ctx.cleanup(); ctx.cleanup = null; return back(); }
    const say1 = e.target.closest('[data-say]');
    if (say1) { const w = say1.closest('.msg'); return say(w._line); }
    const ls = e.target.closest('[data-listen]');
    if (ls) return say(shuffleMap[+ls.dataset.listen]);
    const c = e.target.closest('[data-o]');
    if (!c || busy || c.disabled) return;
    const o = shuffleMap[+c.dataset.o];
    tries++;
    c.insertAdjacentHTML('beforeend', `<small class="ko">${esc(o.ko)}</small>`); // 고른 뒤에야 한글 해석을 보여 줌
    if (o.ok) {
      busy = true;
      c.classList.add('ok');
      opts.querySelectorAll('.choice').forEach(x => { x.disabled = true; });
      say(o); scroll();
      i++;
      later(() => {
        const me = document.createElement('div');
        me.className = 'msg me';
        me.innerHTML = `<div class="bub"><div class="vi">${esc(o.vi)}</div><div class="ko">${esc(o.ko)}</div></div><span class="av">🙂</span>`;
        chat.appendChild(me); opts.innerHTML = ''; scroll();
        later(next, 600);
      }, 1500);
    } else {
      mistakes++;
      c.disabled = true; c.classList.add('bad');
      c.closest('.opt').insertAdjacentHTML('beforeend', `<div class="why">${esc(o.why || '상황에 맞지 않아요.')}</div>`);
      const pf = root.querySelector('#pf');
      pf.classList.add('lost'); pf.textContent = '실수가 있어서 이번엔 XP를 받을 수 없어요. 끝까지 읽고 다시 도전해 보세요';
      say(o);
    }
  };

  next();
}
