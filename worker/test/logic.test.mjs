import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekStart, validNick, rank, cleanXp, nextHour } from '../logic.js';

test('weekStart uses Vietnam Monday 00:00', () => {
  assert.equal(weekStart(Date.UTC(2026, 11, 13, 16, 59)), '2026-12-07');
  assert.equal(weekStart(Date.UTC(2026, 11, 13, 17, 0)), '2026-12-14');
  assert.equal(weekStart(Date.UTC(2026, 11, 9, 3, 0)), '2026-12-07');
});

test('validNick', () => {
  assert.equal(validNick('하노이불주먹'), true);
  assert.equal(validNick('a'), false);
  assert.equal(validNick('  '), false);
  assert.equal(validNick('가나다라마바사아자차카타파'), false); // 13자
  assert.equal(validNick('<b>x</b>'), false);
});

test('rank: ties share rank', () => {
  const r = rank([{ nick: 'A', xp: 50 }, { nick: 'B', xp: 80 }, { nick: 'C', xp: 50 }, { nick: 'D', xp: 10 }]);
  assert.deepEqual(r.map(x => [x.nick, x.rank]), [['B', 1], ['A', 2], ['C', 2], ['D', 4]]);
});

test('cleanXp', () => {
  assert.equal(cleanXp(40), 40);
  assert.equal(cleanXp(0), null);
  assert.equal(cleanXp(301), null);
  assert.equal(cleanXp('50'), null);
  assert.equal(cleanXp(12.5), null);
});

test('nextHour', () => {
  assert.equal(nextHour(Date.UTC(2026, 11, 9, 3, 20)), Date.UTC(2026, 11, 9, 4, 0));
});
