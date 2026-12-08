'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
function loadShow(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const data = JSON.parse(raw);
  if (!data || typeof data.title !== 'string' || !Array.isArray(data.scenes) || !data.scenes.length || !Array.isArray(data.cues) || !data.cues.length) throw Error('title, scenes, cues가 필요합니다.');
  const sceneIds = new Set();
  const root = fs.realpathSync(path.dirname(file));
  for (const scene of data.scenes) {
    if (!scene || typeof scene.id !== 'string' || !scene.id || sceneIds.has(scene.id) || typeof scene.name !== 'string' || typeof scene.background !== 'string') throw Error('장면 ID, 이름, 배경을 확인하세요. 중복 ID는 허용되지 않습니다.');
    if (scene.backgroundFit !== undefined && !['cover', 'contain'].includes(scene.backgroundFit)) throw Error('배경 맞춤은 cover 또는 contain이어야 합니다.');
    if (scene.window && (!['x','y','width','height'].every(k => Number.isFinite(scene.window[k]) && scene.window[k] >= 0 && scene.window[k] <= 1) || scene.window.width <= 0 || scene.window.height <= 0 || scene.window.x + scene.window.width > 1 || scene.window.y + scene.window.height > 1)) throw Error('창문 영역은 이미지 내부 비율이어야 합니다.');
    if (scene.clock && (!['x','y','radiusX','radiusY'].every(k => Number.isFinite(scene.clock[k]) && scene.clock[k] > 0 && scene.clock[k] < 1) || !Array.isArray(scene.clock.anchors) || !scene.clock.anchors.length)) throw Error('시계 위치와 시간 기준점을 확인하세요.');
    sceneIds.add(scene.id);
    if (path.isAbsolute(scene.background) || /(^[a-z]+:|\\)/i.test(scene.background)) throw Error('배경은 data 폴더 내부 상대 경로여야 합니다.');
    const background = fs.realpathSync(path.resolve(root, scene.background));
    if (!background.startsWith(root + path.sep) || !fs.statSync(background).isFile() || !/\.(png|jpe?g|webp|svg)$/i.test(background)) throw Error('배경은 data 내부 PNG, JPG, WEBP, SVG 파일이어야 합니다.');
    scene.backgroundUrl = pathToFileURL(background).href;
  }
  const ids = new Set();
  for (const cue of data.cues) {
    if (!cue || !Number.isSafeInteger(cue.id) || cue.id < 1 || ids.has(cue.id) || !sceneIds.has(cue.scene)) throw Error('Cue 번호는 중복 없는 양의 정수이고 scene은 존재해야 합니다.');
    if (cue.blackout !== undefined && typeof cue.blackout !== 'boolean') throw Error('blackout은 true 또는 false여야 합니다.');
    if (cue.fontSizePercent !== undefined && (!Number.isInteger(cue.fontSizePercent) || cue.fontSizePercent < 50 || cue.fontSizePercent > 150)) throw Error('자막 크기는 50~150% 정수여야 합니다.');
    if (cue.effect !== undefined && (!['window-open', 'window-close', 'portal'].includes(cue.effect) || (cue.effect !== 'portal' && !data.scenes.find(s => s.id === cue.scene).window))) throw Error('창문 연출에는 window 영역이 있는 장면이 필요합니다.');
    if (cue.portalDestinationScene !== undefined && (cue.effect !== 'portal' || !sceneIds.has(cue.portalDestinationScene))) throw Error('창문 이동 대상은 존재하는 장면이어야 합니다.');
    if (cue.backgroundBrightness !== undefined && (!Number.isFinite(cue.backgroundBrightness) || cue.backgroundBrightness < 0 || cue.backgroundBrightness > 1)) throw Error('배경 밝기는 0~1 사이여야 합니다.');
    ids.add(cue.id);
    for (const key of ['actor', 'chinese', 'pronunciation', 'subtitle', 'action']) if (typeof cue[key] !== 'string') throw Error(`Cue ${cue.id}: ${key}는 문자열이어야 합니다.`);
  }
  for (const scene of data.scenes.filter(s => s.clock)) {
    let previousIndex = -1, previousMinutes = -1;
    for (const anchor of scene.clock.anchors) {
      const index = data.cues.findIndex(c => c.id === anchor.cueId && c.scene === scene.id && !c.blackout);
      if (index <= previousIndex || !Number.isFinite(anchor.minutes) || anchor.minutes < previousMinutes) throw Error('시계 기준점은 해당 장면의 송출 큐 순서와 시간 순서여야 합니다.');
      previousIndex = index; previousMinutes = anchor.minutes;
    }
  }
  return { data, fingerprint: createHash('sha256').update(raw).digest('hex') };
}
function initialState(data, saved, fingerprint) {
  const valid = id => data.cues.some(c => c.id === id);
  if (saved?.fingerprint === fingerprint && valid(saved.state?.selectedId) && (saved.state.liveId === null || valid(saved.state.liveId))) return { ...saved.state, hidden: !!saved.state.hidden };
  return { selectedId: data.cues[0].id, liveId: null, hidden: true };
}
function transition(data, state, command) {
  const next = { ...state };
  const index = data.cues.findIndex(c => c.id === state.selectedId);
  switch (command.type) {
    case 'navigate':
      if (![1, -1].includes(command.delta)) throw Error('잘못된 탐색 방향');
      next.selectedId = data.cues[Math.max(0, Math.min(data.cues.length - 1, index + command.delta))].id; break;
    case 'step': {
      if (![1, -1].includes(command.delta)) throw Error('잘못된 송출 방향');
      const liveIndex = data.cues.findIndex(c => c.id === state.liveId);
      const target = liveIndex < 0 ? index : Math.max(0, Math.min(data.cues.length - 1, liveIndex + command.delta));
      next.selectedId = data.cues[target].id;
      next.liveId = next.selectedId;
      next.hidden = false;
      break;
    }
    case 'select': case 'jump':
      if (!data.cues.some(c => c.id === command.id)) throw Error(`Cue ${command.id}가 없습니다.`);
      next.selectedId = command.id; break;
    case 'advance':
      if (state.selectedId === state.liveId && !state.hidden) next.selectedId = data.cues[Math.min(data.cues.length - 1, index + 1)].id;
      next.liveId = next.selectedId; next.hidden = false; break;
    case 'send': next.liveId = next.selectedId; next.hidden = false; break;
    case 'hide': next.hidden = state.liveId === null ? true : !state.hidden; break;
    default: throw Error('지원하지 않는 명령');
  }
  return next;
}
function saveState(file, fingerprint, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + '.tmp';
  fs.writeFileSync(temp, JSON.stringify({ fingerprint, state }, null, 2), { mode: 0o600 });
  fs.renameSync(temp, file);
}
function chooseDisplays(displays, primary) {
  const internal = displays.find(d => d.internal) || primary;
  return { internal, external: displays.find(d => d.id !== internal.id) || null };
}
module.exports = { loadShow, initialState, transition, saveState, chooseDisplays };
