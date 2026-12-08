'use strict';
const fs = require('node:fs');
const { loadShow } = require('./core');
function saveEditedShow(file, expectedFingerprint, proposed) {
  const current = loadShow(file);
  if (current.fingerprint !== expectedFingerprint) throw Error('대본 파일이 다른 곳에서 변경되었습니다. 편집을 취소하고 앱을 다시 열어 최신 내용을 확인하세요.');
  if (!proposed || !Array.isArray(proposed.cues) || !Array.isArray(proposed.scenes)) throw Error('저장할 대본 형식이 올바르지 않습니다.');
  if (JSON.stringify(proposed.cues.map(c => c.id)) !== JSON.stringify(current.data.cues.map(c => c.id)) || JSON.stringify(proposed.scenes.map(s => s.id)) !== JSON.stringify(current.data.scenes.map(s => s.id))) throw Error('편집 모드에서는 Cue 번호와 장면 ID, 순서를 변경할 수 없습니다.');
  const clean = { ...proposed, scenes: proposed.scenes.map(({ backgroundUrl, ...scene }) => scene) };
  const temp = file + '.editing.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify(clean, null, 2) + '\n');
    const validated = loadShow(temp);
    fs.copyFileSync(file, file + '.backup');
    fs.renameSync(temp, file);
    return validated;
  } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
}
module.exports = { saveEditedShow };
