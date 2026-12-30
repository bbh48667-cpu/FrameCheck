const assert = require('node:assert/strict');
const test = require('node:test');
const fc = require('../core.js');
const fs = require('node:fs');
const vm = require('node:vm');
const item = { start: 3.6, end: 4.08, type: '停顿与跳变', level: '阻断', text: '行人停住后跳变' };
const done = () => ({
  ...fc.blank(),
  scores: [4, 3, 3, 4, 1, 2],
  verdict: '退回',
  reason: '动作断裂',
  issues: [item],
  done: true,
});

test('centisecond clock rounds with carry', () => {
  assert.equal(fc.clock(59.999), '01:00.00');
  assert.equal(fc.clock(2.2), '00:02.20');
});
test('incomplete or unsupported ratings need work', () => {
  assert.ok(fc.validate(fc.blank()));
  assert.ok(fc.validate({ ...done(), scores: [1, 2, 3, 4, 5, 6] }));
  assert.ok(fc.validate({ ...done(), reason: '  ' }));
  assert.ok(fc.validate({ ...done(), issues: [] }));
  assert.equal(fc.validate(done()), '');
});
test('strong ratings cannot cancel a blocker', () => {
  const r = { ...done(), scores: [5, 5, 5, 5, 5, 5], verdict: '通过' };
  assert.match(fc.validate(r), /阻断/);
  assert.equal(fc.validate({ ...r, verdict: '复核' }), '');
});
test('single-point and interval annotations stay in bounds', () => {
  assert.ok(fc.validIssue(item, 5.64));
  assert.ok(fc.validIssue({ ...item, end: 3.6 }, 5.64));
  for (const edit of [{ start: -1 }, { start: 4.5 }, { end: 5.65 }, { text: '  ' }, { end: NaN }])
    assert.equal(fc.validIssue({ ...item, ...edit }, 5.64), false);
});
test('report excludes private object URLs and unconfirmed pair preferences', () => {
  const v = { review: done(), src: 'blob:local', filename: 'a.mp4', label: 'A' };
  const c = {
    versions: [v, { ...v, label: 'B', review: fc.blank() }],
    choice: 'A 更好',
    explain: '偏好',
  };
  const doc = fc.snapshot([c]);
  assert.equal(doc.cases[0].preference, '');
  assert.doesNotMatch(JSON.stringify(doc), /blob:local/);
  c.versions[1].review = done();
  assert.equal(fc.snapshot([c]).cases[0].preference, c.choice);
});
test('CSV keeps commas, double quotes and spreadsheet formula prefixes as text', () => {
  const v = { review: { ...done(), reason: '=x,"a"' }, filename: '+cmd', label: 'A' };
  const rows = fc.csv(fc.snapshot([{ versions: [v] }]));
  assert.ok(rows.startsWith('\ufeff'));
  assert.ok(rows.includes('"\'+cmd"'));
  assert.ok(rows.includes('"\'=x,""a"""'));
});
test('review media match the known pulse and held interval', () => {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve('../media/signals.js'), 'utf-8'), ctx);
  const s = ctx.window.SIGNALS,
    a = s['rain-a'],
    b = s['rain-b'];
  assert.equal(a.luma.length, 141);
  assert.ok(a.luma[50] - a.luma[49] > 45 && a.luma[54] - a.luma[55] > 45);
  assert.ok(a.diff.slice(90, 102).every((n) => n < 1));
  assert.ok(a.diff[102] > 15 && b.diff[102] < 8);
  assert.ok(s['lake-b'].fps === 8 && s['lake-a'].diff.length === 49);
});
