'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { loadShow } = require('../src/core');
const { saveEditedShow } = require('../src/editing');
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-edit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.join(__dirname, '../data'), dir, { recursive: true });
  const file = path.join(dir, 'cues.json');
  fs.copyFileSync(path.join(dir, 'cues.example.json'), file);
  return { file, ...loadShow(file) };
}
test('edits persist with previous version backup and no runtime image URLs', t => {
  const { file, data, fingerprint } = fixture(t);
  const before = fs.readFileSync(file, 'utf8');
  data.cues[0].fontSizePercent = 75; data.cues[0].subtitle = '수정한 자막'; data.scenes[0].name = '새 장면';
  const saved = saveEditedShow(file, fingerprint, data);
  assert.notEqual(saved.fingerprint, fingerprint);
  assert.equal(loadShow(file).data.cues[0].fontSizePercent, 75);
  assert.equal(loadShow(file).data.cues[1].fontSizePercent, data.cues[1].fontSizePercent);
  assert.equal(loadShow(file).data.cues[0].subtitle, '수정한 자막');
  assert.equal(fs.readFileSync(file + '.backup', 'utf8'), before);
  assert.ok(!fs.readFileSync(file, 'utf8').includes('backgroundUrl'));
});
test('invalid fields, paths and IDs cannot replace working data', t => {
  const { file, data, fingerprint } = fixture(t);
  const original = fs.readFileSync(file, 'utf8');
  for (const mutate of [d => {d.cues[0].fontSizePercent = 49;}, d => {d.cues[0].fontSizePercent = 'large';}, d => {d.cues[0].fontSizePercent = 151;}, d => { d.cues[0].id = 9999; }, d => { d.cues[0].subtitle = null; }, d => { d.scenes[0].background = '../outside.png'; }]) {
    const draft = structuredClone(data); mutate(draft);
    assert.throws(() => saveEditedShow(file, fingerprint, draft));
    assert.equal(fs.readFileSync(file, 'utf8'), original);
  }
});
test('external edits reject stale draft instead of overwriting', t => {
  const { file, data, fingerprint } = fixture(t);
  fs.appendFileSync(file, '\n');
  assert.throws(() => saveEditedShow(file, fingerprint, data), /다른 곳에서 변경/);
});
