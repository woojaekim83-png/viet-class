import { makeQuestion, shuffle } from './core.js';

const TYPES = [
  ['mean2vi', '🇰🇷 → 🇻🇳', '뜻을 보고 베트남어 고르기', 't-peach'],
  ['vi2mean', '🇻🇳 → 🇰🇷', '베트남어를 보고 뜻 고르기', 't-sky'],
  ['ex2ko', '📝 예문 해석', '예문을 읽고 알맞은 해석 고르기', 't-mint'],
];
const RANGES = [
  ['all', '전체'], ['new', '🆕 최근 추가'], ['due', '⏰ 복습할 단어'], ['wrong', '❌ 오답노트'], ['extra', '⭐ 중요표현'], ['scrap', '🔖 스크랩'],
];
const N = 10;
let range = 'all';
let keepRange = false; // 게임의 '오늘의 복습'에서 넘어온 경우에만 범위 유지

export function rangeItems(ctx, key) {
  const W = ctx.words;
  if (key === 'wrong') { const w = ctx.store.get('wrong', {}); return W.filter(x => w[x.id]); }
  if (key === 'due') { const s = ctx.store.get('srs', {}), now = Date.now(); return W.filter(x => s[x.id] && s[x.id].due <= now); }
  if (key === 'extra') return W.filter(x => x.extra);
  if (key === 'scrap') { const sc = ctx.store.get('scrap', {}); return W.filter(x => sc[x.id]); }
  if (key === 'new') {
    const latest = W.reduce((m, w) => (w.added > m ? w.added : m), '');
    const d = new Date(latest + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 13);
    const cut = d.toISOString().slice(0, 10);
    return W.filter(x => x.added >= cut && x.added !== '2026-12-01');
  }
  return W;
}

function menu(root, ctx) {
  const dueN = rangeItems(ctx, 'due').length, wrongN = rangeItems(ctx, 'wrong').length;
  root.innerHTML = `
    <h2>퀴즈</h2>
    <p class="muted">10문제 · 정답마다 10 XP · 틀린 단어는 오답노트와 복습 일정(다음날→3일→7일→14일)에 들어갑니다.</p>
    ${range === 'due' ? `<p class="muted">⏰ 복습할 단어 ${dueN}개로 출제합니다.</p>` : ''}
    <div class="menu">${TYPES.map(([k, t, d, c]) => `
      <button class="tile ${c}" data-t="${k}"><span class="em">${t.split(' ')[0]}</span><b>${t.split(' ').slice(1).join(' ')}</b><small>${d}</small></button>`).join('')}
      <button class="tile t-lav" data-t="mix"><span class="em">🎲</span><b>섞어서</b><small>세 가지 유형을 골고루</small></button>
    </div>`;
  root.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => run(root, ctx, b.dataset.t)));
}

// 최근 추가한 단어를 약 60% 비율로 앞쪽에 섞은 순서 (퀴즈 '전체' 범위와 게임에서 사용)
const RECENT_SHARE = 0.6;
export function recentMix(ctx, items) {
  const recent = rangeItems(ctx, 'new');
  const ids = new Set(recent.map(x => x.id));
  const rs = shuffle(items.filter(x => ids.has(x.id))), os = shuffle(items.filter(x => !ids.has(x.id)));
  if (rs.length < 3 || !os.length) return shuffle(items);
  const out = [];
  while (rs.length || os.length) {
    out.push(rs.length && (Math.random() < RECENT_SHARE || !os.length) ? rs.shift() : os.shift());
  }
  return out;
}

// pop()으로 뒤에서 꺼내므로 뒤집어 반환
function weightedPool(ctx, items) {
  return range === 'all' ? recentMix(ctx, items).reverse() : shuffle(items);
}

// 퀴즈·게임에서 답을 보여 줄 때 붙이는 스크랩 버튼 (학습 화면과 같은 'scrap' 기록을 씀)
export function scrapBtn(ctx, w) {
  const on = !!ctx.store.get('scrap', {})[w.id];
  return `<button class="icon-btn ${on ? 'on' : ''}" data-scrap="${ctx.esc(w.id)}" aria-label="스크랩">${on ? '🔖' : '🏷️'}</button>`;
}
export function handleScrap(ctx, e) {
  const b = e.target.closest('[data-scrap]'); if (!b) return false;
  const scrap = ctx.store.get('scrap', {}), id = b.dataset.scrap;
  if (scrap[id]) delete scrap[id]; else scrap[id] = 1;
  ctx.store.set('scrap', scrap);
  b.classList.toggle('on', !!scrap[id]); b.textContent = scrap[id] ? '🔖' : '🏷️';
  ctx.toast(scrap[id] ? '스크랩했어요 🔖 (학습 > 스크랩에서 다시 보기)' : '스크랩을 뺐어요');
  return true;
}

// 보기마다 붙는 작은 설명: 그 보기가 실제로 무슨 뜻인지 (답한 뒤에 보여 줌)
function choiceSub(type, it) {
  if (type === 'mean2vi') return it.means.join(' · ');
  if (type === 'vi2mean') return it.vi;
  return it.ex; // ex2ko: 이 해석이 원래 어느 베트남어 문장의 뜻인지
}

// 틀린 이유: 내가 고른 보기가 실제로는 무엇인지 정답과 나란히 보여 줌
export function whyHtml(ctx, type, picked, answer) {
  const { esc } = ctx;
  const mine = type === 'mean2vi'
    ? `내가 고른 <b>${esc(picked.vi)}</b> → 뜻: <b>${esc(picked.means.join(' · '))}</b>`
    : type === 'vi2mean'
      ? `내가 고른 뜻 <b>${esc(picked.means[0])}</b> → 단어: <b>${esc(picked.vi)}</b>`
      : `내가 고른 해석 → 원래 문장: <b>${esc(picked.ex)}</b>`;
  const right = type === 'ex2ko'
    ? `이 문장의 핵심 단어: <b>${esc(answer.vi)}</b> (${esc(answer.means.join(' · '))})`
    : `정답 <b>${esc(answer.vi)}</b> → 뜻: <b>${esc(answer.means.join(' · '))}</b>`;
  return `<div class="why-box"><div class="why-h">❌ 왜 틀렸을까?</div>
    <div class="why-row"><span>${mine}</span><span class="why-acts"><button class="icon-btn mini" data-sayid="${esc(picked.id)}" aria-label="고른 단어 듣기">🔊</button>${scrapBtn(ctx, picked)}</span></div>
    <div class="why-row ok"><span>✅ ${right}</span></div></div>`;
}

function buildQuestions(ctx, type) {
  const items = rangeItems(ctx, range);
  const qs = [];
  const types = type === 'mix' ? ['mean2vi', 'vi2mean', 'ex2ko'] : [type];
  let pool = weightedPool(ctx, items);
  let guard = 0;
  while (qs.length < N && guard++ < 200) {
    if (!pool.length) pool = weightedPool(ctx, items);
    const t = types[qs.length % types.length];
    const item = pool.pop();
    if (!item) break;
    if (t === 'ex2ko' && !(item.ex && item.exKo)) continue;
    const q = makeQuestion(t, ctx.words, Math.random, item);
    if (q) qs.push(q);
  }
  return qs;
}

function run(root, ctx, type) {
  const qs = buildQuestions(ctx, type);
  if (qs.length < 3) {
    ctx.toast('이 범위에는 문제를 낼 단어가 부족해요');
    return;
  }
  let i = 0, correct = 0;
  const wrongItems = [];
  const { esc } = ctx;

  const show = () => {
    const q = qs[i];
    const label = { mean2vi: '이 뜻의 베트남어는?', vi2mean: '이 단어의 뜻은?', ex2ko: '이 예문의 뜻은?' }[q.type];
    root.innerHTML = `
      <div class="q-top"><button class="icon-btn" data-x="quit">✕</button><span>${i + 1} / ${qs.length}</span><span>정답 ${correct}</span></div>
      <div class="progress"><i style="width:${(i / qs.length) * 100}%"></i></div>
      <div class="q-prompt"><small>${label}</small>${esc(q.prompt)}
        ${q.type !== 'mean2vi' ? `<div><button class="icon-btn" data-x="say">🔊</button></div>` : ''}</div>
      <div class="choices">${q.choices.map(c => `<button class="choice" data-id="${esc(c.id)}">${esc(c.label)}</button>`).join('')}</div>
      <div id="after"></div>`;
    if (q.type === 'vi2mean') ctx.speak(q.item);
  };

  root.onclick = e => {
    if (handleScrap(ctx, e)) return;
    const x = e.target.closest('[data-x]');
    const q = qs[i];
    if (x) {
      if (x.dataset.x === 'quit') { root.onclick = null; menu(root, ctx); }
      if (x.dataset.x === 'say') ctx.speak(q.item, { which: q.type === 'ex2ko' ? 'ex' : 'word' });
      if (x.dataset.x === 'next') { i++; i < qs.length ? show() : finish(); }
      return;
    }
    const sp = e.target.closest('[data-sayid]');
    if (sp) return ctx.speak(ctx.words.find(w => w.id === sp.dataset.sayid));
    const b = e.target.closest('.choice');
    if (!b || b.disabled) return;
    const ok = b.dataset.id === q.answerId;
    const picked = q.choices.find(c => c.id === b.dataset.id).item;
    root.querySelectorAll('.choice').forEach(c => {
      c.disabled = true;
      if (c.dataset.id === q.answerId) c.classList.add('ok');
      const it = q.choices.find(x => x.id === c.dataset.id).item;
      c.insertAdjacentHTML('beforeend', `<small class="c-sub">${esc(choiceSub(q.type, it))}</small>`);
    });
    if (!ok) { b.classList.add('bad'); wrongItems.push({ item: q.item, picked, type: q.type }); } else correct++;
    ctx.markResult(q.item, ok);
    ctx.speak(q.item, { which: q.type === 'ex2ko' ? 'ex' : 'word' });
    root.querySelector('#after').innerHTML = `
      ${ok ? '' : whyHtml(ctx, q.type, picked, q.item)}
      <div class="card" style="margin-top:12px"><div class="row between"><span><b>${esc(q.item.vi)}</b> — ${esc(q.item.means.join(' · '))}</span>${scrapBtn(ctx, q.item)}</div>
        ${q.item.ant ? `<div class="w-ant">↔ 반대말 <b>${esc(q.item.ant.vi)}</b> ${esc(q.item.ant.ko)}</div>` : ''}
        ${q.item.note ? `<div class="w-note">💡 ${esc(q.item.note)}</div>` : ''}</div>
      <button class="btn block" data-x="next">${i + 1 < qs.length ? '다음 문제' : '결과 보기'}</button>`;
  };

  const finish = () => {
    const xp = correct * 10;
    ctx.addXp(xp, 'quiz');
    root.innerHTML = `
      <div class="result"><div class="muted">정답</div><div class="score">${correct} / ${qs.length}</div>
      <p>+${xp} XP ${correct === qs.length ? '🎉 만점!' : correct >= qs.length * 0.7 ? '👍 잘했어요!' : '💪 오답노트로 다시!'}</p></div>
      ${wrongItems.length ? `<h3>틀린 단어</h3><div class="wrong-list">${wrongItems.map(({ item: w, picked: p, type: t }) => `
        <div class="card row between"><div><b>${esc(w.vi)}</b> <span class="muted">${esc(w.means.join(' · '))}</span>
          <div class="picked">내가 고른 답: ${esc(t === 'vi2mean' ? p.means[0] : t === 'ex2ko' ? p.exKo : p.vi)} <span class="muted">→ ${esc(t === 'vi2mean' ? p.vi : t === 'ex2ko' ? p.ex : p.means.join(' · '))}</span></div></div>
        <span><button class="icon-btn" data-say="${esc(w.id)}">🔊</button> ${scrapBtn(ctx, w)}</span></div>`).join('')}</div>` : ''}
      <div class="row" style="margin-top:14px"><button class="btn sec" data-x2="menu" style="flex:1">퀴즈 목록</button>
      <button class="btn" data-x2="again" style="flex:1">한 번 더</button></div>`;
    root.onclick = e => {
      if (handleScrap(ctx, e)) return;
      const s = e.target.closest('[data-say]');
      if (s) return ctx.speak(ctx.words.find(w => w.id === s.dataset.say));
      const x = e.target.closest('[data-x2]');
      if (!x) return;
      root.onclick = null;
      x.dataset.x2 === 'again' ? run(root, ctx, type) : menu(root, ctx);
    };
  };
  show();
}

export function render(root, ctx) {
  if (!keepRange) range = 'all';
  keepRange = false;
  root.onclick = null;
  menu(root, ctx);
  ctx.cleanup = () => { root.onclick = null; };
}

export function setRange(r) { range = r; keepRange = true; }
