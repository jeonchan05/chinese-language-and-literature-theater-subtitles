'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadShow, initialState, transition, saveState, chooseDisplays } = require('../src/core');
const { data, fingerprint } = loadShow(path.join(__dirname, '../data/cues.example.json'));
const start = () => initialState(data, null, fingerprint);
test('starts blank; selection does not affect output', () => {
  const initial = start();
  assert.equal(initial.liveId, null);
  assert.equal(initial.hidden, true);
  const state = transition(data, initial, { type: 'navigate', delta: 1 });
  assert.equal(state.selectedId, data.cues[1].id); assert.equal(state.liveId, null);
});
test('example cue numbers match playback positions, including blackouts', () => {
  assert.deepEqual(data.cues.map(cue => cue.id), data.cues.map((_, index) => index + 1));
  let state = start();
  for (const cue of data.cues) {
    state = transition(data, state, { type: 'step', delta: 1 });
    assert.equal(state.liveId, cue.id);
  }
  assert.ok(data.cues.some(cue => cue.blackout));
});
test('Space sends selected then advances; final cue does not wrap', () => {
  let state = transition(data, start(), { type: 'advance' });
  assert.equal(state.liveId, data.cues[0].id); assert.equal(state.hidden, false);
  state = transition(data, state, { type: 'advance' }); assert.equal(state.liveId, data.cues[1].id);
  state = transition(data, state, { type: 'jump', id: data.cues.at(-1).id }); assert.equal(state.liveId, data.cues[1].id);
  state = transition(data, state, { type: 'advance' }); assert.equal(state.liveId, data.cues.at(-1).id);
  assert.deepEqual(transition(data, state, { type: 'advance' }), state);
});
test('hide retains live scene; Space restores same cue', () => {
  let state = transition(data, start(), { type: 'send' });
  state = transition(data, state, { type: 'hide' });
  assert.equal(state.liveId, data.cues[0].id); assert.equal(state.hidden, true);
  state = transition(data, state, { type: 'advance' }); assert.equal(state.liveId, data.cues[0].id); assert.equal(state.hidden, false);
});
test('unknown cue and malformed commands are rejected without mutation', () => {
  const state = start();
  assert.throws(() => transition(data, state, { type: 'jump', id: 999 }));
  assert.throws(() => transition(data, state, { type: 'navigate', delta: 100 }));
  assert.deepEqual(state, start());
});
test('navigation uses array order and clamps at boundaries', () => {
  const sparse = { cues: [{ id: 20 }, { id: 3 }] };
  assert.equal(transition(sparse, { selectedId: 20 }, { type: 'navigate', delta: -1 }).selectedId, 20);
  assert.equal(transition(sparse, { selectedId: 20 }, { type: 'navigate', delta: 1 }).selectedId, 3);
});
test('saved progress survives restart; changed script resets', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-cue-test-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'progress.json');
  const state = transition(data, start(), { type: 'send' }); saveState(file, fingerprint, state);
  const saved = JSON.parse(fs.readFileSync(file));
  assert.deepEqual(initialState(data, saved, fingerprint), state);
  assert.deepEqual(initialState(data, saved, 'changed'), start());
  assert.deepEqual(initialState(data, { fingerprint, state: { selectedId: 999 } }, fingerprint), start());
});
test('built-in display wins even when external is primary', () => {
  const internal = { id: 1, internal: true }; const external = { id: 2, internal: false };
  assert.deepEqual(chooseDisplays([external, internal], external), { internal, external });
  assert.equal(chooseDisplays([internal], internal).external, null);
});
test('data validation catches duplicate cues and missing backgrounds', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-data-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'bg.svg'), '<svg/>');
  const sample = { title: 'test', scenes: [{ id: 'a', name: 'A', background: 'bg.svg' }], cues: [{ ...data.cues[0], scene: 'a', effect: undefined }, { ...data.cues[0], scene: 'a', effect: undefined }] };
  const file = path.join(dir, 'cues.json'); fs.writeFileSync(file, JSON.stringify(sample)); assert.throws(() => loadShow(file), /Cue/);
  sample.cues.pop(); sample.scenes[0].background = 'https://example.com/bg.png'; fs.writeFileSync(file, JSON.stringify(sample)); assert.throws(() => loadShow(file), /상대 경로/);
  sample.scenes[0].background = 'missing.png'; fs.writeFileSync(file, JSON.stringify(sample)); assert.throws(() => loadShow(file));
});
test('scene background fit accepts contain and rejects unknown modes', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-fit-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'bg.svg'), '<svg/>');
  const sample = { title: 'test', scenes: [{ id: 'a', name: 'A', background: 'bg.svg', backgroundFit: 'contain' }], cues: [{ ...data.cues[0], scene: 'a', effect: undefined }] };
  const file = path.join(dir, 'cues.json'); fs.writeFileSync(file, JSON.stringify(sample));
  assert.equal(loadShow(file).data.scenes[0].backgroundFit, 'contain');
  sample.scenes[0].backgroundFit = 'stretch'; fs.writeFileSync(file, JSON.stringify(sample));
  assert.throws(() => loadShow(file), /배경 맞춤/);
});
test('left/right send relative to live cue independently from browsing and clamp', () => {
  let s = transition(data, start(), {type:'step',delta:1});
  assert.equal(s.liveId,data.cues[0].id);
  s = transition(data,s,{type:'jump',id:data.cues.at(-1).id});
  s = transition(data,s,{type:'step',delta:1});
  assert.equal(s.liveId,data.cues[1].id);assert.equal(s.selectedId,data.cues[1].id);
  s = transition(data,s,{type:'hide'});
  s = transition(data,s,{type:'step',delta:-1});
  assert.equal(s.liveId,data.cues[0].id);assert.equal(s.hidden,false);
  s = transition(data,s,{type:'step',delta:-1});assert.equal(s.liveId,data.cues[0].id);
  const last=data.cues.at(-1).id;
  s=transition(data,{selectedId:last,liveId:last,hidden:false},{type:'step',delta:1});
  assert.equal(s.liveId,last);
  assert.throws(()=>transition(data,s,{type:'step',delta:0}));
});
