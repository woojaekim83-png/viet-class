import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strip, makeRng, pickChoices, makeQuestion, srsNext, streak, toneVariants, weekKey } from '../js/core.js';

const it = (id, vi, mean, extra = {}) => ({ id, vi, means: [mean], ex: '', exKo: '', kind: 'word', ...extra });
const pool = [
  it('a', 'bắt đầu', '시작하다', { ex: 'Tôi bắt đầu.', exKo: '시작해요.' }),
  it('b', 'xong', '끝나다', { ex: 'Xong rồi.', exKo: '끝났어요.' }),
  it('c', 'dài', '길다', { ex: 'Dài quá.', exKo: '너무 길어요.' }),
  it('d', 'giúp', '돕다', { ex: 'Giúp tôi.', exKo: '도와줘요.' }),
  it('e', 'an toàn', '안전'),
  it('f', 'ngủ', '자다'),
];

test('strip removes tones and đ', () => {
  assert.equal(strip('Bắt Đầu'), 'bat dau');
  assert.equal(strip('người'), 'nguoi');
});

test('pickChoices: 4 unique, includes answer', () => {
  const r = makeRng(1);
  for (let k = 0; k < 20; k++) {
    const c = pickChoices(pool, pool[0], 4, 'mean', r);
    assert.equal(c.length, 4);
    assert.equal(new Set(c.map(x => x.id)).size, 4);
    assert.ok(c.some(x => x.id === 'a'));
  }
});

test('makeQuestion ex2ko only uses items with example', () => {
  const r = makeRng(2);
  for (let k = 0; k < 20; k++) {
    const q = makeQuestion('ex2ko', pool, r);
    assert.ok(q.item.ex);
    assert.ok(q.choices.every(ch => ch.label));
    assert.ok(q.choices.some(ch => ch.id === q.answerId));
  }
});

test('makeQuestion returns null when pool too small', () => {
  assert.equal(makeQuestion('vi2mean', pool.slice(0, 2), makeRng(3)), null);
});

test('srsNext', () => {
  const day = 86400000, now = 1000 * day;
  assert.deepEqual(srsNext(3, false, now), { box: 1, due: now + day });
  assert.deepEqual(srsNext(0, true, now), { box: 1, due: now + day });
  assert.deepEqual(srsNext(1, true, now), { box: 2, due: now + 3 * day });
  assert.deepEqual(srsNext(4, true, now), { box: 4, due: now + 14 * day });
});

test('streak', () => {
  assert.equal(streak(['2026-12-07', '2026-12-08', '2026-12-09'], '2026-12-09'), 3);
  assert.equal(streak(['2026-12-07', '2026-12-08'], '2026-12-09'), 2);
  assert.equal(streak(['2026-12-05', '2026-12-09'], '2026-12-09'), 1);
  assert.equal(streak(['2026-12-01'], '2026-12-09'), 0);
});

test('toneVariants', () => {
  assert.deepEqual(toneVariants('má').sort(), ['ma', 'mà', 'mả', 'mã', 'má', 'mạ'].sort());
  assert.deepEqual(toneVariants('hợp').sort(), ['hớp', 'hợp'].sort());
  assert.ok(toneVariants('mai').includes('mái'));
  assert.ok(toneVariants('quà').includes('quá'));
  assert.ok(toneVariants('nhưng').includes('những'));
  assert.ok(toneVariants('người').includes('ngưởi'));
});

test('weekKey uses Vietnam time Monday', () => {
  // 2026-12-13 (Sun) 16:59 UTC = Sun 23:59 VN; 17:00 UTC = Mon 00:00 VN
  assert.equal(weekKey(Date.UTC(2026, 11, 13, 16, 59)), '2026-12-07');
  assert.equal(weekKey(Date.UTC(2026, 11, 13, 17, 0)), '2026-12-14');
});
