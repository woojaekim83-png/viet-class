import { makeQuestion, shuffle, toneVariants, strip, toneOf, TONE_INFO } from './core.js';
import { setRange, rangeItems, recentMix, scrapBtn, handleScrap } from './quiz.js';
import * as scenes from './scenes.js';

let timers = [];
const later = (fn, ms) => timers.push(setTimeout(fn, ms));
const every = (fn, ms) => timers.push(setInterval(fn, ms));
const stopAll = () => { timers.forEach(t => { clearTimeout(t); clearInterval(t); }); timers = []; };

function menu(root, ctx) {
  stopAll();
  root.onclick = null;
  const best = ctx.store.get('best', {});
  const due = rangeItems(ctx, 'due').length;
  root.innerHTML = `
    <h2>게임</h2>
    <div id="mission-box"></div>
    <p class="muted">게임 점수는 모두 XP로 쌓여 이번 주 순위에 반영됩니다.</p>
    <div class="menu">
      <button class="tile t-sky wide" data-g="scene"><span class="em">📍</span><b>상황극 · 생존 베트남어</b>
        <small>택시·식당·마사지·백화점·공항… 현지인의 말에 알맞게 답하며 대화를 이어 가요</small></button>
      <button class="tile t-bold" data-g="speed"><span class="em">⚡</span><b>60초 스피드 퀴즈</b>
        <small>60초 동안 최대한 많이! 3연속 정답마다 콤보 보너스 +5 · 최고 ${best.speed || 0}점</small></button>
      <button class="tile t-rose" data-g="memory"><span class="em">🃏</span><b>짝맞추기</b>
        <small>카드를 뒤집어 베트남어와 뜻의 짝 찾기. 뒤집으면 발음이 나와요</small></button>
      <button class="tile t-lav" data-g="tone"><span class="em">🎧</span><b>성조 듣기</b>
        <small>소리를 듣고 맞는 성조 고르기 (ma · má · mà · mả · mã · mạ)</small></button>
      <button class="tile t-mint" data-g="review"><span class="em">⏰</span><b>오늘의 복습 ${due}</b>
        <small>틀렸던 단어를 잊어버릴 때쯤 다시 (다음날→3일→7일→14일)</small></button>
    </div>`;
  scenes.loadScenes().then(data => {
    const box = root.querySelector('#mission-box');
    if (!box) return;
    box.innerHTML = scenes.missionCard(data);
    box.addEventListener('click', e => {
      const m = e.target.closest('[data-mission]');
      if (m) openScenes(root, ctx, m.dataset.mission, true);
    });
  }).catch(() => {});
  root.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', () => {
    const g = b.dataset.g;
    if (g === 'scene') openScenes(root, ctx);
    if (g === 'speed') speed(root, ctx);
    if (g === 'memory') memory(root, ctx);
    if (g === 'tone') tone(root, ctx);
    if (g === 'review') {
      if (!due) return ctx.toast('지금 복습할 단어가 없어요. 퀴즈를 풀면 생겨요!');
      setRange('due'); ctx.go('quiz');
    }
  }));
}

// 상황극(장면 목록 → 대화) 열기. sceneId 가 있으면 그 장면을 바로 시작, mission 이면 오늘의 미션
async function openScenes(root, ctx, sceneId = null, mission = false) {
  stopAll();
  const data = await scenes.loadScenes();
  const toMenu = () => menu(root, ctx);
  const toList = () => scenes.picker(root, ctx, data, toMenu, id => openScenes(root, ctx, id));
  if (!sceneId) return toList();
  scenes.play(root, ctx, data, sceneId, { mission, back: mission ? toMenu : toList, again: id => openScenes(root, ctx, id, mission), go: id => openScenes(root, ctx, id) });
}

const backBar = (title, right = '') => `<div class="q-top"><button class="icon-btn" data-back>✕</button><b style="color:var(--ink)">${title}</b><span>${right}</span></div>`;

function endScreen(root, ctx, title, lines, xp, again) {
  stopAll();
  ctx.addXp(xp, title);
  root.innerHTML = `<div class="result"><div class="muted">${title}</div><div class="score">+${xp} XP</div>${lines}</div>
    <div class="row"><button class="btn sec" data-e="menu" style="flex:1">게임 목록</button><button class="btn" data-e="again" style="flex:1">한 번 더</button></div>`;
  root.onclick = e => {
    const b = e.target.closest('[data-e]'); if (!b) return;
    root.onclick = null;
    b.dataset.e === 'again' ? again() : menu(root, ctx);
  };
}

function bindBack(root, ctx) {
  root.onclick = e => { if (e.target.closest('[data-back]')) { root.onclick = null; menu(root, ctx); } };
}

// ── 60초 스피드 퀴즈 ──
function speed(root, ctx) {
  const { esc } = ctx;
  let left = 60, score = 0, combo = 0, right = 0, total = 0, locked = false, q;
  root.innerHTML = backBar('⚡ 60초 스피드', '') + `
    <div class="row between" style="margin:10px 0"><span class="timer" id="tm">60</span><span id="sc" style="font-weight:700">0점</span><span class="combo" id="cb"></span></div>
    <div class="progress"><i id="bar" style="width:100%"></i></div>
    <div id="qa"></div>`;
  let queue = [];
  const next = () => {
    const t = Math.random() < 0.5 ? 'vi2mean' : 'mean2vi';
    if (!queue.length) queue = recentMix(ctx, ctx.words);
    q = makeQuestion(t, ctx.words, Math.random, queue.shift());
    locked = false;
    root.querySelector('#qa').innerHTML = `<div class="q-prompt">${esc(q.prompt)}</div>
      <div class="choices">${q.choices.map(c => `<button class="choice" data-id="${esc(c.id)}">${esc(c.label)}</button>`).join('')}</div>`;
  };
  root.onclick = e => {
    if (e.target.closest('[data-back]')) { stopAll(); root.onclick = null; return menu(root, ctx); }
    const b = e.target.closest('.choice'); if (!b || locked) return;
    locked = true; total++;
    const ok = b.dataset.id === q.answerId;
    ctx.markResult(q.item, ok);
    if (ok) {
      right++; combo++; score += 10 + (combo % 3 === 0 ? 5 : 0);
      b.classList.add('ok');
    } else {
      combo = 0; b.classList.add('bad');
      root.querySelector(`.choice[data-id="${CSS.escape(q.answerId)}"]`)?.classList.add('ok');
    }
    root.querySelector('#sc').textContent = score + '점';
    root.querySelector('#cb').textContent = combo >= 3 ? `🔥 ${combo}콤보` : '';
    later(next, ok ? 250 : 700);
  };
  every(() => {
    left--;
    root.querySelector('#tm').textContent = left;
    root.querySelector('#bar').style.width = (left / 60 * 100) + '%';
    if (left <= 0) {
      const best = ctx.store.get('best', {});
      const nb = score > (best.speed || 0);
      if (nb) { best.speed = score; ctx.store.set('best', best); }
      endScreen(root, ctx, '60초 스피드', `<p>${total}문제 중 ${right}개 정답 · ${score}점 ${nb ? '<br>🏅 개인 최고 기록!' : ''}</p>`, score, () => speed(root, ctx));
    }
  }, 1000);
  next();
}

// ── 짝맞추기 ──
function memory(root, ctx) {
  const { esc } = ctx;
  const PAIRS = 6;
  const cand = recentMix(ctx, ctx.words.filter(w => w.means[0].length <= 10 && w.vi.length <= 16));
  const picked = [], seenM = new Set();
  for (const w of cand) {
    const m = strip(w.means[0]);
    if (seenM.has(m)) continue;
    seenM.add(m); picked.push(w);
    if (picked.length === PAIRS) break;
  }
  const cards = shuffle(picked.flatMap(w => [{ id: w.id, side: 'vi', label: w.vi, w }, { id: w.id, side: 'ko', label: w.means[0], w }]));
  let open = [], done = 0, miss = 0, busy = false;
  const flips = cards.map(() => 0); // 카드별로 지금까지 뒤집은 횟수
  const t0 = Date.now();
  root.innerHTML = backBar('🃏 짝맞추기', '<span id="mm">실수 0</span>') +
    `<p class="muted">베트남어 카드(흰색)와 뜻 카드(주황)를 짝지어 보세요. 처음 뒤집는 카드는 틀려도 실수가 아니에요. 한 번 본 카드를 다시 뒤집었는데 짝이 틀리면 실수예요.</p>
    <div class="mem">${cards.map((c, i) => `<button class="mcard ${c.side}" data-i="${i}"><span class="q">?</span></button>`).join('')}</div>`;
  root.onclick = e => {
    if (e.target.closest('[data-back]')) { root.onclick = null; return menu(root, ctx); }
    const b = e.target.closest('.mcard'); if (!b || busy || b.classList.contains('open') || b.classList.contains('done')) return;
    const c = cards[+b.dataset.i];
    flips[+b.dataset.i]++;
    b.classList.add('open'); b.textContent = c.label;
    if (c.side === 'vi') ctx.speak(c.w);
    open.push([b, c]);
    if (open.length < 2) return;
    const [[b1, c1], [b2, c2]] = open; open = [];
    if (c1.id === c2.id && c1.side !== c2.side) {
      [b1, b2].forEach(x => x.classList.add('done'));
      ctx.markResult(c1.w, true);
      if (++done === PAIRS) {
        const sec = Math.round((Date.now() - t0) / 1000);
        const xp = Math.max(15, 60 - miss * 4 - Math.max(0, sec - 40));
        later(() => endScreen(root, ctx, '짝맞추기', `<p>${sec}초 · 실수 ${miss}번</p>`, xp, () => memory(root, ctx)), 500);
      }
    } else {
      busy = true;
      // 처음 뒤집어 보는 카드끼리의 불일치는 실수가 아님. 이미 한 번 본 카드(두 번째 이상 뒤집음)가 짝을 못 맞추면 실수
      if ([b1, b2].some(x => flips[+x.dataset.i] >= 2)) miss++;
      root.querySelector('#mm').textContent = '실수 ' + miss;
      later(() => { [b1, b2].forEach(x => { x.classList.remove('open'); x.innerHTML = '<span class="q">?</span>'; }); busy = false; }, 900);
    }
  };
}

// ── 성조 듣기 ──
function tone(root, ctx) {
  const { esc } = ctx;
  const ROUNDS = 10;
  const pool = recentMix(ctx, ctx.words.filter(w => w.audio && !/\s/.test(w.say || '') && (w.say || '').length >= 2 && toneVariants(w.say).length >= 4));
  if (pool.length < 4) return ctx.toast('성조 게임에 쓸 단어가 부족해요');
  let i = 0, right = 0, locked = false;
  const show = () => {
    const w = pool[i % pool.length];
    const choices = shuffle([w.say, ...shuffle(toneVariants(w.say).filter(v => v !== w.say)).slice(0, 3)]);
    locked = false;
    root.innerHTML = backBar('🎧 성조 듣기', `${i + 1} / ${ROUNDS}`) + `
      <div class="progress"><i style="width:${i / ROUNDS * 100}%"></i></div>
      <div class="q-prompt"><small>소리를 듣고 맞는 철자를 고르세요</small>
        <div class="row center"><button class="btn" data-play>🔊 다시 듣기</button><button class="btn sec" data-slow>🐢 천천히</button></div></div>
      <div class="choices">${choices.map(c => `<button class="choice" style="font-size:22px;text-align:center" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <div id="after"></div>`;
    ctx.speak(w);
    root.onclick = e => {
      if (e.target.closest('[data-back]')) { root.onclick = null; return menu(root, ctx); }
      if (handleScrap(ctx, e)) return;
      if (e.target.closest('[data-play]')) return ctx.speak(w);
      if (e.target.closest('[data-slow]')) return ctx.speak(w, { slow: true });
      if (e.target.closest('[data-next]')) { i++; return i < ROUNDS ? show() : endScreen(root, ctx, '성조 듣기', `<p>${ROUNDS}문제 중 ${right}개 정답</p>`, right * 10, () => tone(root, ctx)); }
      const b = e.target.closest('.choice'); if (!b || locked) return;
      locked = true;
      const ok = b.dataset.v === w.say;
      if (ok) right++;
      ctx.markResult(w, ok);
      root.querySelectorAll('.choice').forEach(c => { c.disabled = true; if (c.dataset.v === w.say) c.classList.add('ok'); });
      if (!ok) b.classList.add('bad');
      const tn = v => { const [n, d] = TONE_INFO[toneOf(v)]; return `${n} · ${d}`; };
      const same = !ok && ctx.words.find(x => x.say === b.dataset.v || x.vi === b.dataset.v);
      const why = ok ? '' : `<div class="why-box"><div class="why-h">❌ 왜 틀렸을까?</div>
        <div class="why-row"><span>내가 고른 <b>${esc(b.dataset.v)}</b> → 성조: <b>${tn(b.dataset.v)}</b>${same ? `<br><span class="muted">이 철자의 뜻: ${esc(same.means.join(' · '))}</span>` : ''}</span></div>
        <div class="why-row ok"><span>✅ 들린 소리 <b>${esc(w.say)}</b> → 성조: <b>${tn(w.say)}</b><br><span class="muted">🐢 천천히 듣기로 두 성조의 차이를 다시 들어 보세요</span></span></div></div>`;
      root.querySelector('#after').innerHTML = why + `<div class="card row between" style="margin-top:12px"><span><b>${esc(w.vi)}</b> — ${esc(w.means.join(' · '))}</span>${scrapBtn(ctx, w)}</div>
        <button class="btn block" data-next>${i + 1 < ROUNDS ? '다음' : '결과 보기'}</button>`;
    };
  };
  show();
}

export function render(root, ctx) {
  root.onclick = null;
  menu(root, ctx);
  ctx.cleanup = () => { stopAll(); root.onclick = null; };
}
