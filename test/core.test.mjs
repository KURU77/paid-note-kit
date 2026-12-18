import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../js/core.js');
global.window = {};
require('../js/defaults.js');
const D = global.window.DEFAULTS;

test('初期データに心得とチェック項目が入る', () => {
  const s = C.initialState(D);
  assert.equal(s.tips.length, D.tips.length);
  assert.equal(s.checks.length, D.checks.length);
  assert.ok(s.tips.every((t) => t.id && t.cat && t.text));
  assert.equal(new Set(s.checks.map((c) => c.id)).size, s.checks.length);
});

test('壊れたデータや欠けた項目は補われる', () => {
  assert.equal(C.normalize(null, D).tips.length, D.tips.length);
  const s = C.normalize({ tips: [], plans: [{ id: 'a', title: 'x' }], incomeLine: 'x' }, D);
  assert.deepEqual(s.tips, []);
  assert.deepEqual(s.plans[0].checked, {});
  assert.equal(s.incomeLine, D.incomeLine);
  assert.equal(s.checks.length, D.checks.length);
});

test('年ごとの売上・経費・所得', () => {
  const money = [
    { date: '2027-03-01', kind: '売上', amount: 1200 },
    { date: '2027-05-10', kind: '売上', amount: '800' },
    { date: '2027-04-01', kind: '経費', amount: 500 },
    { date: '2026-12-31', kind: '売上', amount: 9999 },
    { kind: '売上', amount: 5 },
  ];
  assert.deepEqual(C.yearSummary(money, 2027), { sales: 2000, cost: 500, income: 1500 });
  assert.deepEqual(C.years(money, 2028), [2028, 2027, 2026]);
});

test('チェックの進み具合はテンプレートにある項目だけ数える', () => {
  const checks = [{ id: 'a' }, { id: 'b' }];
  assert.deepEqual(C.checkProgress({ checked: { a: true, z: true } }, checks), { done: 1, total: 2 });
});

test('プランの並び: 予定日あり → 日付なし → 公開済み', () => {
  const ps = [
    { id: 1, status: '公開済み', date: '2027-01-01' },
    { id: 2, status: 'アイデア', date: '' },
    { id: 3, status: '執筆中', date: '2027-05-01' },
    { id: 4, status: '執筆中', date: '2027-03-01' },
  ];
  assert.deepEqual(C.sortPlans(ps).map((p) => p.id), [4, 3, 2, 1]);
});
