import { strip, shuffle } from './core.js';

const FILTERS = [
  ['new', '🆕', '최근'], ['todo', '☐', '안 외움'], ['all', '📚', '전체'], ['scrap', '🔖', '스크랩'],
];
let state = { q: '', f: 'all', mode: 'list', idx: 0, shown: 60, order: null };
const flashList = ctx => { const l = filterWords(ctx); return state.order ? l.sort((a, b) => state.order.get(a.id) - state.order.get(b.id)) : l; };

function recentCut(words) {
  const latest = words.reduce((m, w) => (w.added > m ? w.added : m), '');
  const d = new Date(latest + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - 13);
  return d.toISOString().slice(0, 10);
}

export function filterWords(ctx) {
  const known = ctx.store.get('known', {});
  const wrong = ctx.store.get('wrong', {});
  const cut = recentCut(ctx.words);
  const q = strip(state.q);
  return ctx.words.filter(w => {
    switch (state.f) {
      case 'word': if (w.kind !== 'word' || w.extra) return false; break;
      case 'expr': if (w.kind === 'word') return false; break;
      case 'extra': if (!w.extra) return false; break;
      case 'new': if (w.added < cut || w.added === '2026-12-01') return false; break;
      case 'todo': if (known[w.id]) return false; break;
      case 'wrong': if (!wrong[w.id]) return false; break;
      case 'scrap': if (!ctx.store.get('scrap', {})[w.id]) return false; break;
    }
    if (!q) return true;
    return [w.vi, w.means.join(' '), w.ex, w.exKo, w.hn].some(s => strip(s).includes(q));
  });
}

function tags(w, ctx, cut) {
  let t = '';
  if (w.extra) t += '<span class="tag star">⭐ 중요표현</span>';
  if (w.kind === 'grammar') t += '<span class="tag gram">문법</span>';
  if (w.kind === 'phrase') t += '<span class="tag phr">표현</span>';
  if (w.added >= cut && w.added !== '2026-12-01') t += '<span class="tag new">NEW</span>';
  return t ? `<div>${t}</div>` : '';
}

const pronHtml = (w, region) => `
  <span class="rg ${region === 'north' ? 'on' : ''}">하노이</span> <b>${w.hn}</b>
  <span class="rg ${region === 'south' ? 'on' : ''}">호치민</span> <b>${w.hcm}</b>`;

export function cardHtml(w, ctx, cut, known) {
  const { esc } = ctx;
  const scrap = ctx.store.get('scrap', {});
  const region = ctx.store.get('region', 'north');
  const ex = w.ex ? `
    <div class="w-ex">
      <div class="ex-text"><div class="vi">${esc(w.ex)}</div><div class="ko">${esc(w.exKo)}</div></div>
      <div class="ex-acts"><button class="icon-btn" data-act="ex" aria-label="예문 듣기">🔊</button><button class="icon-btn" data-act="exslow" aria-label="예문 천천히 듣기">🐢</button></div>
    </div>` : '';
  return `
  <div class="card ${w.extra ? 'extra' : ''} ${known[w.id] ? 'known' : ''}" data-id="${esc(w.id)}">
    <div class="w-head">
      <div class="w-main">${tags(w, ctx, cut)}
        <div class="w-line"><span class="w-vi">${esc(w.vi)}</span><span class="w-mean">${esc(w.means.join(' · '))}</span></div>
        <div class="w-pron">${pronHtml(w, region)}</div>
      </div>
      <div class="w-acts">
        <button class="icon-btn" data-act="say" aria-label="발음 듣기">🔊</button>
        <button class="icon-btn ${scrap[w.id] ? 'on' : ''}" data-act="scrap" aria-label="스크랩">${scrap[w.id] ? '🔖' : '🏷️'}</button>
        <button class="icon-btn ${known[w.id] ? 'on' : ''}" data-act="known" aria-label="외웠어요">✓</button>
      </div>
    </div>
    ${ex}
    ${w.note ? `<div class="w-note">💡 ${esc(w.note)}</div>` : ''}
  </div>`;
}

function renderList(box, ctx) {
  const list = filterWords(ctx);
  const known = ctx.store.get('known', {});
  const cut = recentCut(ctx.words);
  if (!list.length) { box.innerHTML = '<div class="empty">해당하는 단어가 없습니다.</div>'; return; }
  box.innerHTML = `<p class="muted">${list.length}개</p>` +
    list.slice(0, state.shown).map(w => cardHtml(w, ctx, cut, known)).join('') +
    (list.length > state.shown ? '<button class="btn sec block" data-act="more">더 보기</button>' : '');
}

function renderFlash(box, ctx) {
  const list = flashList(ctx);
  if (!list.length) { box.innerHTML = '<div class="empty">해당하는 단어가 없습니다.</div>'; return; }
  state.idx = Math.min(state.idx, list.length - 1);
  const w = list[state.idx];
  const { esc } = ctx;
  box.innerHTML = `
    <div class="row between muted"><span>${state.idx + 1} / ${list.length}</span><span><button class="icon-btn ${ctx.store.get('scrap', {})[w.id] ? 'on' : ''}" data-act="scrap">${ctx.store.get('scrap', {})[w.id] ? '🔖' : '🏷️'}</button> <button class="icon-btn" data-act="shuffle">🔀</button></span></div>
    <div class="flash" data-act="flip">
      <div class="flash-in">
        <div class="face front"><div class="big">${esc(w.vi)}</div><div class="muted" style="margin-top:10px">눌러서 뜻 보기</div></div>
        <div class="face back">
          <div class="big" style="font-size:26px">${esc(w.means.join(' · '))}</div>
          <div class="w-pron" style="margin-top:8px">${pronHtml(w, ctx.store.get('region', 'north'))}</div>
          ${w.ex ? `<div style="margin-top:14px">${esc(w.ex)}<div class="muted">${esc(w.exKo)}</div></div>` : ''}
        </div>
      </div>
    </div>
    <div class="row center" style="gap:8px">
      <button class="btn sec" data-act="prev">◀ 이전</button>
      <button class="icon-btn" data-act="fsay" style="height:42px;width:48px">🔊</button>
      ${w.ex ? '<button class="icon-btn" data-act="fex" style="height:42px">예문🔊</button><button class="icon-btn" data-act="fexslow" style="height:42px" aria-label="예문 천천히 듣기">🐢</button>' : ''}
      <button class="btn" data-act="next">다음 ▶</button>
    </div>`;
  box.dataset.id = w.id;
  ctx.speak(w);
}

export function render(root, ctx) {
  root.innerHTML = `
    <input type="search" id="q" placeholder="베트남어·한국어 검색 (성조 없이도 됨: bat dau)" value="${ctx.esc(state.q)}">
    <div class="chips icons" id="chips">${FILTERS.map(([k, i, l]) => `<button class="chip ${state.f === k ? 'on' : ''}" data-f="${k}"><span>${i}</span>${l}</button>`).join('')}
      <i class="sep"></i>
      <button class="chip ${state.mode === 'list' ? 'on' : ''}" data-mode="list"><span>📋</span>목록</button>
      <button class="chip ${state.mode === 'flash' ? 'on' : ''}" data-mode="flash"><span>🃏</span>카드</button>
      <i class="sep"></i>
      <button class="chip" id="rgn"><span>📍</span>${ctx.store.get('region', 'north') === 'south' ? '남부' : '북부'}</button>
    </div>
    <div id="lbox"></div>`;
  const box = root.querySelector('#lbox');
  const draw = () => (state.mode === 'list' ? renderList : renderFlash)(box, ctx);
  draw();

  root.querySelector('#q').addEventListener('input', e => { state.q = e.target.value; state.shown = 60; state.idx = 0; draw(); });
  root.querySelector('#rgn').addEventListener('click', e => {
    const south = ctx.store.get('region', 'north') !== 'south';
    ctx.store.set('region', south ? 'south' : 'north');
    e.currentTarget.innerHTML = '<span>📍</span>' + (south ? '남부' : '북부');
    ctx.toast(south ? '남부(호치민) 기준으로 바꿨어요' : '북부(하노이) 기준으로 바꿨어요');
    draw();
  });
  root.querySelector('#chips').addEventListener('click', e => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    state.f = b.dataset.f; state.shown = 60; state.idx = 0;
    root.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('on', x === b));
    draw();
  });
  root.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => {
    state.mode = b.dataset.mode;
    root.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('on', x === b));
    draw();
  }));

  const byId = id => ctx.words.find(w => w.id === id);
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'A') return;
    const act = b.dataset.act;
    const card = b.closest('.card');
    const w = card ? byId(card.dataset.id) : byId(box.dataset.id);
    switch (act) {
      case 'say': ctx.speak(w); break;
      case 'exslow': ctx.speak(w, { which: 'ex', slow: true }); break;
      case 'ex': ctx.speak(w, { which: 'ex' }); break;
      case 'known': {
        const known = ctx.store.get('known', {});
        if (known[w.id]) delete known[w.id]; else known[w.id] = 1;
        ctx.store.set('known', known);
        card.classList.toggle('known', !!known[w.id]);
        b.classList.toggle('on', !!known[w.id]);
        break;
      }
      case 'scrap': {
        const scrap = ctx.store.get('scrap', {});
        if (scrap[w.id]) delete scrap[w.id]; else scrap[w.id] = 1;
        ctx.store.set('scrap', scrap);
        ctx.toast(scrap[w.id] ? '스크랩했어요 🔖' : '스크랩을 뺐어요');
        draw();
        break;
      }
      case 'more': state.shown += 60; draw(); break;
      case 'flip': box.querySelector('.flash').classList.toggle('flip'); break;
      case 'prev': state.idx = Math.max(0, state.idx - 1); draw(); break;
      case 'next': { const n = filterWords(ctx).length; state.idx = (state.idx + 1) % n; draw(); break; }
      case 'fsay': ctx.speak(w); break;
      case 'fex': ctx.speak(w, { which: 'ex' }); break;
      case 'fexslow': ctx.speak(w, { which: 'ex', slow: true }); break;
      case 'shuffle': {
        state.order = new Map(shuffle(ctx.words.map(x => x.id)).map((id, i) => [id, i]));
        state.idx = 0; draw(); break;
      }
    }
  });
  let sx = null;
  box.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
  box.addEventListener('touchend', e => {
    if (state.mode !== 'flash' || sx == null) return;
    const dx = e.changedTouches[0].clientX - sx; sx = null;
    if (Math.abs(dx) < 50) return;
    box.querySelector(`[data-act="${dx < 0 ? 'next' : 'prev'}"]`)?.click();
  });
}
