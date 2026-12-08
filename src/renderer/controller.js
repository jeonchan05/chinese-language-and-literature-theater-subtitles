const editableSelector = 'input, textarea, select, [contenteditable="true"]';

const emptySnapshot = {
  data: { title: 'Stage Cue', scenes: [], cues: [] },
  state: { selectedId: null, liveId: null, hidden: false },
  status: { projectorReady: false, projectorError: null, externalDisplay: false, saveError: null },
};

const elements = {
  showTitle: document.getElementById('showTitle'),
  projectorStatus: document.getElementById('projectorStatus'),
  displayStatus: document.getElementById('displayStatus'),
  saveStatus: document.getElementById('saveStatus'),
  errorLine: document.getElementById('errorLine'),
  liveCueId: document.getElementById('liveCueId'),
  liveSubtitle: document.getElementById('liveSubtitle'),
  liveActor: document.getElementById('liveActor'),
  liveScene: document.getElementById('liveScene'),
  hideState: document.getElementById('hideState'),
  selectedCueId: document.getElementById('selectedCueId'),
  selectedSubtitle: document.getElementById('selectedSubtitle'),
  selectedActor: document.getElementById('selectedActor'),
  selectedAction: document.getElementById('selectedAction'),
  selectedActionRow: document.getElementById('selectedActionRow'),
  selectedChinese: document.getElementById('selectedChinese'),
  selectedPronunciation: document.getElementById('selectedPronunciation'),
  selectedScene: document.getElementById('selectedScene'),
  scenePreview: document.getElementById('scenePreview'),
  scenePreviewFallback: document.getElementById('scenePreviewFallback'),
  nextPronunciation: document.getElementById('nextPronunciation'),
  nextChinese: document.getElementById('nextChinese'),
  nextLanguageCueId: document.getElementById('nextLanguageCueId'),
  cueList: document.getElementById('cueList'),
  jumpInput: document.getElementById('jumpInput'),
  prevButton: document.getElementById('prevButton'),
  nextButton: document.getElementById('nextButton'),
  advanceButton: document.getElementById('advanceButton'),
  hideButton: document.getElementById('hideButton'),
  jumpButton: document.getElementById('jumpButton'),
  sendButton: document.getElementById('sendButton'),
  openProjectorButton: document.getElementById('openProjectorButton'),
  fullscreenButton: document.getElementById('fullscreenButton'),
  chapterJumps: document.getElementById('chapterButtons'),
};

for (const id of ['fontSizeControls', 'cueFontSize', 'cueFontSizeValue', 'resetFontSize', 'editButton', 'saveEditButton', 'cancelEditButton', 'controllerFullscreenButton', 'cueSceneSelect', 'sceneSelectLabel', 'backgroundButton', 'sceneEditHelp', 'editHelp', 'livePanelLabel', 'selectedPanelLabel', 'scenePanelLabel']) elements[id] = document.getElementById(id);
let latestSnapshot = emptySnapshot;
let draft = null;
let baseFingerprint = null;
let saving = false;
let editorError = '';
const bindings = new Map();
let chapterNavigationKey = '';
let renderedSelectionId = null;
let alignNavigationToTop = false;

function bindField(id, object, key, fallback = '-') {
  const el = elements[id];
  const enabled = Boolean(draft && object && !saving);
  const sameBinding = bindings.get(el)?.object === object && bindings.get(el)?.key === key;
  bindings.set(el, { object, key });
  el.contentEditable = enabled ? 'true' : 'false';
  el.classList.toggle('editable-field', enabled);
  if (enabled) el.setAttribute('role', 'textbox');
  else el.removeAttribute('role');
  if (!(sameBinding && enabled && document.activeElement === el)) {
    el.textContent = enabled ? String(object[key] ?? '') : text(object?.[key], fallback);
  }
}

function beginEdit() {
  draft = structuredClone(latestSnapshot.data);
  baseFingerprint = latestSnapshot.fingerprint;
  editorError = '';
  render(latestSnapshot);
}

async function saveEdit() {
  if (!draft || saving) return;
  saving = true;
  editorError = '';
  render(latestSnapshot);
  try {
    const result = await window.stage.command({ type: 'edit-save', baseFingerprint, data: draft });
    draft = null;
    if (result?.data) latestSnapshot = normalizeSnapshot(result);
  } catch (error) {
    editorError = error?.message ?? String(error);
  } finally {
    saving = false;
    render(latestSnapshot);
  }
}

async function pickBackground() {
  if (!draft || saving) return;
  const selected = findCue({ data: draft }, latestSnapshot.state.selectedId) ?? draft.cues[0];
  const scene = findScene({ data: draft }, selected);
  if (!scene) return;
  saving = true;
  render(latestSnapshot);
  try {
    const result = await window.stage.command({ type: 'pick-background' });
    if (result) Object.assign(scene, result);
  } catch (error) { editorError = error?.message ?? String(error); }
  finally { saving = false; render(latestSnapshot); }
}

function text(value, fallback = '-') {
  return value === undefined || value === null || value === '' ? fallback : String(value);
}

function cueLabel(cue) {
  return cue ? `#${cue.id}${cue.blackout ? " · 암전" : cue.effect === "window-open" ? " · 창문 열기" : cue.effect === "window-close" ? " · 창문 닫기" : ""}` : '-';
}

function normalizeSnapshot(snapshot) {
  return {
    fingerprint: snapshot?.fingerprint,
    output: snapshot?.output,
    data: { ...emptySnapshot.data, ...(snapshot?.data ?? {}) },
    state: { ...emptySnapshot.state, ...(snapshot?.state ?? {}) },
    status: { ...emptySnapshot.status, ...(snapshot?.status ?? {}) },
  };
}

function findCue(snapshot, id) {
  return snapshot.data.cues.find((cue) => String(cue.id) === String(id)) ?? null;
}

function findScene(snapshot, cue) {
  if (!cue) return null;
  return snapshot.data.scenes.find((scene) => String(scene.id) === String(cue.scene)) ?? null;
}

function chapterLabel(scene) {
  const fromName = String(scene.name ?? '').match(/(\d+(?:-\d+)?)\s*장/);
  const fromId = String(scene.id).match(/^scene-(\d+(?:-\d+)?)$/);
  const number = fromName?.[1] ?? fromId?.[1];
  return number ? `${number}장` : (scene.name || scene.id);
}

function renderChapterJumps(data) {
  const firstCueByScene = new Map();
  for (const cue of data.cues) {
    const key = String(cue.scene);
    if (!firstCueByScene.has(key)) firstCueByScene.set(key, cue);
  }
  const entries = data.scenes.flatMap((scene) => {
    const firstCue = firstCueByScene.get(String(scene.id));
    return firstCue ? [{ scene, firstCue, label: chapterLabel(scene) }] : [];
  });
  const key = JSON.stringify(entries.map(({ scene, firstCue, label }) => [scene.id, label, firstCue.id]));
  if (key === chapterNavigationKey) return;
  chapterNavigationKey = key;
  elements.chapterJumps.replaceChildren(...entries.map(({ scene, firstCue, label }) => {
    const button = document.createElement('button');
    button.className = 'chapter-button';
    button.type = 'button';
    button.dataset.sceneId = scene.id;
    button.textContent = label;
    button.setAttribute('aria-label', `${label} 첫 큐 ${firstCue.id}번으로 이동`);
    return button;
  }));
}

function findNextCue(snapshot, cue) {
  const cues = snapshot.data.cues;
  const index = cues.findIndex((item) => cue && String(item.id) === String(cue.id));
  return index >= 0 ? (cues[index + 1] ?? null) : (cues[0] ?? null);
}

function setStatus(el, label, ok, muted = false) {
  el.textContent = label;
  el.classList.toggle('warn', !ok && !muted);
  el.classList.toggle('muted', muted);
}

function setError(message) {
  const hasMessage = Boolean(message);
  elements.errorLine.hidden = !hasMessage;
  elements.errorLine.textContent = hasMessage ? message : '';
}

function updatePreview(scene) {
  const oldImage = elements.scenePreview.querySelector('img');
  if (oldImage) oldImage.remove();
  elements.scenePreview.hidden = !draft;
  document.getElementById('livePreview').hidden = Boolean(draft);
  elements.scenePreview.classList.toggle('blank', !scene?.backgroundUrl);
  elements.scenePreviewFallback.hidden = Boolean(scene?.backgroundUrl);
  if (!scene?.backgroundUrl) return;

  const image = document.createElement('img');
  image.alt = '';
  image.src = scene.backgroundUrl;
  image.loading = 'eager';
  image.style.objectFit = scene.backgroundFit || 'cover';
  elements.scenePreview.prepend(image);
}

function render(snapshot) {
  latestSnapshot = normalizeSnapshot(snapshot);
  const view = { ...latestSnapshot, data: draft ?? latestSnapshot.data };
  const selectedCue = findCue(view, view.state.selectedId) ?? view.data.cues[0] ?? null;
  const liveCue = draft ? findCue(view, view.state.liveId) : latestSnapshot.output?.cue;
  const selectedScene = findScene(view, selectedCue);
  const liveScene = draft ? findScene(view, liveCue) : latestSnapshot.output?.scene;
  const nextCue = findNextCue(view, selectedCue);
  const previewScene = draft ? selectedScene : liveScene;
  renderChapterJumps(latestSnapshot.data);
  setStatus(elements.projectorStatus, latestSnapshot.status.projectorReady ? '프로젝터 연결됨' : '프로젝터 대기', latestSnapshot.status.projectorReady && !latestSnapshot.status.projectorError);
  setStatus(elements.displayStatus, latestSnapshot.status.externalDisplay ? 'HDMI 연결됨' : '외부 화면 없음', true, !latestSnapshot.status.externalDisplay);
  setStatus(elements.saveStatus, saving ? '저장 중' : draft ? '편집 중' : latestSnapshot.status.saveError ? '저장 오류' : '저장됨', !latestSnapshot.status.saveError);
  setError(editorError || latestSnapshot.status.projectorError || latestSnapshot.status.saveError || '');
  bindField('showTitle', view.data, 'title', 'Stage Cue');
  elements.liveCueId.textContent = cueLabel(liveCue);
  bindField('liveSubtitle', liveCue, 'subtitle', '대기 중');
  bindField('liveActor', liveCue, 'actor');
  elements.liveScene.textContent = text(liveScene?.name ?? liveScene?.id);
  elements.hideState.textContent = liveCue?.blackout ? '암전 · 자막과 배경 꺼짐' : latestSnapshot.state.hidden ? '숨김' : '표시';
  elements.selectedCueId.textContent = cueLabel(selectedCue);
  for (const [id, key] of [['selectedSubtitle','chinese'], ['selectedActor','actor'], ['selectedChinese','subtitle'], ['selectedPronunciation','pronunciation']]) bindField(id, selectedCue, key);
  bindField('selectedAction', selectedCue, 'action', '');
  elements.selectedActionRow.hidden = !selectedCue?.action && !draft;
  bindField('selectedScene', previewScene, 'name');
  elements.nextLanguageCueId.textContent = cueLabel(nextCue);
  bindField('nextChinese', nextCue, 'chinese');
  bindField('nextPronunciation', nextCue, 'pronunciation');
  elements.liveSubtitle.classList.toggle('empty', !liveCue?.subtitle);
  elements.liveSubtitle.hidden = !liveCue || String(selectedCue?.id) === String(liveCue.id);
  elements.selectedSubtitle.classList.toggle('empty', !selectedCue?.chinese);
  updatePreview((draft ? selectedCue : liveCue)?.blackout ? null : previewScene);
  elements.scenePreviewFallback.textContent = (draft ? selectedCue : liveCue)?.blackout ? '암전 · 검은 화면' : 'NO IMAGE';
  elements.editButton.hidden = Boolean(draft);
  for (const id of ['saveEditButton','cancelEditButton','sceneSelectLabel','backgroundButton','sceneEditHelp']) elements[id].hidden = !draft;
  for (const id of ['saveEditButton','cancelEditButton','cueSceneSelect','backgroundButton','prevButton','nextButton','jumpInput','jumpButton']) elements[id].disabled = saving;
  for (const id of ['advanceButton','sendButton','hideButton']) elements[id].disabled = Boolean(draft);
  elements.livePanelLabel.textContent = draft ? '송출 Cue의 편집본 (실제 화면 유지)' : '송출';
  elements.selectedPanelLabel.textContent = draft ? '대본 · 편집본' : '대본 · 선택';
  elements.scenePanelLabel.textContent = draft ? '선택 장면 · 이름 편집' : '실제 송출 화면';
  elements.editHelp.textContent = draft ? '각 영역을 클릭해 수정하세요. 저장 후 다음 송출부터 반영됩니다. 편집 중 송출은 잠깐 잠깁니다.' : '편집을 누르면 대본 영역을 클릭해 수정할 수 있습니다. 저장한 변경은 다음 송출부터 반영됩니다.';
  elements.scenePreview.hidden = !draft;
  document.getElementById('livePreview').hidden = Boolean(draft);
  elements.scenePreview.classList.toggle('editable-image', Boolean(draft));
  if (draft) {
    elements.cueSceneSelect.replaceChildren(...draft.scenes.map(scene => {
      const option = document.createElement('option');
      option.value = scene.id;
      option.textContent = scene.name || scene.id;
      option.selected = String(scene.id) === String(selectedCue?.scene);
      return option;
    }));
  }
  elements.fontSizeControls.hidden = !draft;
  elements.cueFontSize.disabled = saving || Boolean(selectedCue?.blackout);
  elements.resetFontSize.disabled = saving || Boolean(selectedCue?.blackout);
  const percent = selectedCue?.fontSizePercent ?? 100;
  elements.cueFontSize.value = percent;
  elements.cueFontSizeValue.textContent = percent + '%';
  elements.selectedSubtitle.style.fontSize = `${36 * percent / 100}px`;
  elements.liveSubtitle.style.fontSize = `${30 * (liveCue?.fontSizePercent ?? 100) / 100}px`;
  renderCueList(view, selectedCue, liveCue);
}

function renderCueList(snapshot, selectedCue, liveCue) {
  const fragment = document.createDocumentFragment();
  snapshot.data.cues.forEach((cue) => {
    const scene = findScene(snapshot, cue);
    const item = document.createElement('li');
    item.className = 'cue-item';
    item.tabIndex = 0;
    item.dataset.cueId = cue.id;
    item.classList.toggle('selected', Boolean(selectedCue && String(cue.id) === String(selectedCue.id)));
    item.classList.toggle('live', Boolean(liveCue && String(cue.id) === String(liveCue.id)));
    item.innerHTML = `
      <span class="cue-id"></span>
      <span class="cue-scene"></span>
      <span class="cue-actor"></span>
      <div class="cue-dialogue">
        <span class="cue-chinese" lang="zh"></span>
        <span class="cue-pronunciation" lang="zh-Latn"></span>
      </div>
    `;
    item.querySelector('.cue-id').textContent = cueLabel(cue);
    item.querySelector('.cue-scene').textContent = text(scene?.name ?? scene?.id);
    item.querySelector('.cue-actor').textContent = text(cue.actor);
    for (const [className, key] of [['cue-chinese', 'chinese'], ['cue-pronunciation', 'pronunciation']]) {
      const line = item.querySelector(`.${className}`);
      line.textContent = text(cue[key], '');
      line.hidden = !cue[key];
    }
    fragment.appendChild(item);
  });
  const scrollContainer = elements.cueList.closest('.cue-list');
  const previousScrollTop = scrollContainer.scrollTop;
  elements.cueList.replaceChildren(fragment);
  const lastItem = elements.cueList.lastElementChild;
  elements.cueList.style.paddingBottom = `${Math.max(0, scrollContainer.clientHeight - (lastItem?.offsetHeight ?? 0))}px`;
  scrollContainer.scrollTop = previousScrollTop;
  const selectedId = selectedCue ? String(selectedCue.id) : null;
  if (selectedId !== renderedSelectionId) {
    keepSelectedCueVisible(alignNavigationToTop);
    alignNavigationToTop = false;
  }
  renderedSelectionId = selectedId;
}

function keepSelectedCueVisible(alignToTop = false) {
  const selectedItem = elements.cueList.querySelector('.cue-item.selected');
  if (!selectedItem) return;
  const scrollContainer = elements.cueList.closest('.cue-list');
  if (!scrollContainer) return;
  const listRect = scrollContainer.getBoundingClientRect();
  const itemRect = selectedItem.getBoundingClientRect();

  if (alignToTop) {
    scrollContainer.scrollTop += itemRect.top - listRect.top - scrollContainer.clientTop;
  } else if (itemRect.top < listRect.top) {
    scrollContainer.scrollTop -= listRect.top - itemRect.top;
  } else if (itemRect.bottom > listRect.bottom) {
    scrollContainer.scrollTop += itemRect.bottom - listRect.bottom;
  }
}

async function command(payload) {
  if (!window.stage?.command || saving) return;
  if (draft && ['advance', 'send', 'step', 'hide'].includes(payload.type)) return;
  const isNavigation = ['navigate', 'step'].includes(payload.type);
  if (isNavigation) alignNavigationToTop = true;
  try {
    await window.stage.command(payload);
    if (isNavigation) {
      keepSelectedCueVisible(true);
      alignNavigationToTop = false;
    }
  } catch (error) {
    if (isNavigation) alignNavigationToTop = false;
    console.error('Stage command failed', error);
    setStatus(elements.saveStatus, 'CMD ERR', false, false);
    elements.saveStatus.title = error?.message ?? String(error);
    setError(error?.message ?? String(error));
  }
}

function jumpFromInput() {
  const value = elements.jumpInput.value.trim();
  if (!value) return;
  command({ type: 'jump', id: Number(value) });
  elements.jumpInput.value = '';
}

function isEditableTarget(target) {
  return target instanceof Element && Boolean(target.closest(editableSelector));
}

function onKeyDown(event) {
  if (event.repeat || isEditableTarget(event.target)) return;
  if (event.target instanceof Element && event.target.closest('.cue-item') && event.key === 'Enter') return;

  if (/^\d$/.test(event.key)) {
    elements.jumpInput.value += event.key;
    event.preventDefault();
    return;
  }

  switch (event.key) {
    case ' ':
    case 'Spacebar':
      event.preventDefault();
      command({ type: 'advance' });
      break;
    case 'ArrowLeft':
      event.preventDefault();
      command({ type: 'step', delta: -1 });
      break;
    case 'ArrowUp':
      event.preventDefault();
      command({ type: 'navigate', delta: -1 });
      break;
    case 'ArrowRight':
      event.preventDefault();
      command({ type: 'step', delta: 1 });
      break;
    case 'ArrowDown':
      event.preventDefault();
      command({ type: 'navigate', delta: 1 });
      break;
    case 'b':
    case 'B':
      event.preventDefault();
      command({ type: 'hide' });
      break;
    case 'Enter':
      event.preventDefault();
      if (elements.jumpInput.value.trim()) {
        jumpFromInput();
      } else {
        command({ type: 'send' });
      }
      break;
    case 'Backspace':
      if (elements.jumpInput.value) {
        event.preventDefault();
        elements.jumpInput.value = elements.jumpInput.value.slice(0, -1);
      }
      break;
    case 'Escape':
      event.preventDefault();
      elements.jumpInput.value = '';
      if (!draft) command({ type: 'controller-fullscreen', enabled: false });
      break;
    default:
      break;
  }
}

function wireEvents() {
  function updateFontSize(percent) {
    if (!draft || saving) return;
    const cue = findCue({ data: draft }, latestSnapshot.state.selectedId);
    if (!cue || cue.blackout) return;
    cue.fontSizePercent = percent;
    elements.cueFontSize.value = percent;
    elements.cueFontSizeValue.textContent = percent + '%';
    elements.selectedSubtitle.style.fontSize = `${36 * percent / 100}px`;
  }
  elements.cueFontSize.addEventListener('input', () => updateFontSize(Number(elements.cueFontSize.value)));
  elements.resetFontSize.addEventListener('click', () => updateFontSize(100));
  elements.editButton.addEventListener('click', beginEdit);
  elements.saveEditButton.addEventListener('click', saveEdit);
  elements.cancelEditButton.addEventListener('click', () => { draft = null; editorError = ''; render(latestSnapshot); });
  elements.controllerFullscreenButton.addEventListener('click', () => command({ type: 'controller-fullscreen' }));
  elements.backgroundButton.addEventListener('click', pickBackground);
  elements.scenePreview.addEventListener('click', pickBackground);
  elements.cueSceneSelect.addEventListener('change', () => {
    if (!draft || saving) return;
    const cue = findCue({ data: draft }, latestSnapshot.state.selectedId) ?? draft.cues[0];
    const scene = draft.scenes.find(item => String(item.id) === elements.cueSceneSelect.value);
    if (cue && scene) cue.scene = scene.id;
    render(latestSnapshot);
  });
  document.addEventListener('input', event => {
    const binding = bindings.get(event.target);
    if (!draft || saving || !binding?.object) return;
    binding.object[binding.key] = event.target.innerText.replace(/\r/g, '');
  });
  document.addEventListener('paste', event => {
    if (!draft || !bindings.has(event.target)) return;
    event.preventDefault();
    document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
  });
  document.addEventListener('focusout', event => {
    if (draft && bindings.has(event.target)) render(latestSnapshot);
  });
  document.addEventListener('keydown', onKeyDown);
  elements.prevButton.addEventListener('click', () => command({ type: 'navigate', delta: -1 }));
  elements.nextButton.addEventListener('click', () => command({ type: 'navigate', delta: 1 }));
  elements.advanceButton.addEventListener('click', () => command({ type: 'advance' }));
  elements.hideButton.addEventListener('click', () => command({ type: 'hide' }));
  elements.jumpButton.addEventListener('click', jumpFromInput);
  elements.sendButton.addEventListener('click', () => command({ type: 'send' }));
  elements.openProjectorButton.addEventListener('click', () => command({ type: 'open-projector' }));
  elements.fullscreenButton.addEventListener('click', () => command({ type: 'fullscreen' }));
  elements.chapterJumps.addEventListener('click', (event) => {
    const button = event.target.closest('.chapter-button');
    if (!button || !elements.chapterJumps.contains(button)) return;
    const firstCue = latestSnapshot.data.cues.find(cue => String(cue.scene) === String(button.dataset.sceneId));
    if (firstCue) command({ type: 'jump', id: firstCue.id });
  });
  elements.jumpInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      jumpFromInput();
    }
  });
  elements.cueList.addEventListener('click', (event) => {
    const item = event.target.closest('.cue-item');
    if (item) command({ type: 'select', id: Number(item.dataset.cueId) });
  });
  elements.cueList.addEventListener('keydown', (event) => {
    const item = event.target.closest('.cue-item');
    if (!item || event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    command({ type: 'select', id: Number(item.dataset.cueId) });
  });
}

async function boot() {
  wireEvents();
  if (window.stage?.onSnapshot) {
    window.stage.onSnapshot(render);
  }
  if (window.stage?.getSnapshot) {
    render(await window.stage.getSnapshot());
  } else {
    render(emptySnapshot);
  }
}

boot();

// One capture at a time; no preview work while editing or the controller is hidden.
async function refreshLivePreview() {
  const image = document.getElementById('livePreviewImage');
  const message = document.getElementById('livePreviewMessage');
  try {
    if (!draft && !document.hidden && window.stage?.getPreview) {
      const frame = await window.stage.getPreview();
      if (frame) {
        image.src = frame;
        image.hidden = false;
        message.hidden = true;
      } else {
        image.hidden = true;
        image.removeAttribute('src');
        message.textContent = '프로젝터 연결 대기';
        message.hidden = false;
      }
    }
  } catch (error) {
    image.hidden = true;
    message.textContent = '송출 미리보기 연결 대기';
    message.hidden = false;
  } finally { setTimeout(refreshLivePreview, 350); }
}
refreshLivePreview();
