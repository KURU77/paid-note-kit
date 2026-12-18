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

test('追加で読み込むと、同じ id は増えない', () => {
  const s = C.initialState(D);
  const add = { series: [{ id: 's1', title: 'a' }], plans: [{ id: 'p1' }], sessions: [{ id: 'x1', min: 5 }] };
  assert.deepEqual(C.merge(s, add), { series: 1, plans: 1, sessions: 1 });
  assert.deepEqual(s.series[0].needs, []);
  assert.deepEqual(s.plans[0].checked, {});
  assert.deepEqual(C.merge(s, add), {});
  assert.equal(s.series.length, 1);
});

test('週の始まりは月曜日', () => {
  assert.equal(C.weekStart('2026-12-18'), '2026-12-14'); // 金
  assert.equal(C.weekStart('2026-12-20'), '2026-12-14'); // 日
  assert.equal(C.weekStart('2026-12-21'), '2026-12-21'); // 月
  assert.equal(C.weekStart('2027-01-01'), '2026-12-28'); // 年をまたぐ
});

test('勉強時間の集計と表示', () => {
  const ss = [
    { date: '2026-12-18', cat: '人文科学', min: 90 },
    { date: '2026-12-18', cat: '院試', min: 30 },
    { date: '2026-12-15', cat: '人文科学', min: 20 },
    { date: '2026-12-13', cat: '人文科学', min: 999 },
  ];
  const s = C.studySummary(ss, '2026-12-18');
  assert.equal(s.today, 120);
  assert.equal(s.week, 140);
  assert.deepEqual(s.byCat, { 人文科学: 110, 院試: 30 });
  assert.equal(C.hm(140), '2時間20分');
  assert.equal(C.hm(45), '45分');
  assert.equal(C.clock(3725000), '1:02:05');
  assert.equal(C.minutesBetween(0, 89 * 1000), 1);
});

test('Excel に貼る形（日付・区分・内容・時間）', () => {
  const tsv = C.sessionsTSV([
    { date: '2026-12-19', cat: '院試', min: 30, start: 2, memo: '' },
    { date: '2026-12-18', cat: '人文科学', min: 90, start: 1, memo: '日本史\tテーマ1\n2' },
  ]);
  assert.equal(tsv, '2026/12/18\t人文科学\t日本史 テーマ1 2\t90\n2026/12/19\t院試\t\t30');
});

test('初期データ（連載の予定）は一度だけ足され、消したものは戻らない', () => {
  const s = C.normalize(null, D);
  assert.equal(C.applySeed(s, D.seed), true);
  assert.equal(s.series.length, D.seed.series.length);
  assert.ok(s.series.every((x) => Array.isArray(x.needs)));
  assert.equal(s.plans.length, D.seed.plans.length);
  s.series.pop();
  assert.equal(C.applySeed(C.normalize(JSON.parse(JSON.stringify(s)), D), D.seed), false);
  // 古い保存データ（seedVersion なし・自分の予定あり）にも足される
  const old = C.normalize({ tips: [], series: [{ id: 'mine', title: '自分の回' }] }, D);
  C.applySeed(old, D.seed);
  assert.equal(old.series.length, D.seed.series.length + 1);
});
