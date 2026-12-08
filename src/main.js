'use strict';
const { app, BrowserWindow, ipcMain, screen, dialog, session, powerSaveBlocker, Menu, protocol, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { loadShow, initialState, transition, saveState, chooseDisplays } = require('./core');
const { saveEditedShow } = require('./editing');
const { createLocalResources, origin, scheme } = require('./local-resources');
const { randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const smoke = process.argv.includes('--smoke-test');
const effectsSmoke = smoke && ['--clock-test', '--portal-test', '--window-test', '--bilingual-test']
  .some(flag => process.argv.includes(flag));
const resources = createLocalResources(path.join(__dirname, '..'));
protocol.registerSchemesAsPrivileged([{ scheme, privileges: { standard: true, secure: true } }]);
function exposeBackgrounds(show) {
  for (const scene of show.scenes) scene.backgroundUrl = resources.addBackground(scene.backgroundUrl);
}
async function serveLocalResource(request) {
  const file = resources.resolve(request);
  if (!file) return new Response(null, { status: 404 });
  const response = await net.fetch(pathToFileURL(file).href);
  if (path.extname(file).toLowerCase() !== '.svg') return response;
  const headers = new Headers(response.headers);
  headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
  return new Response(response.body, { status: response.status, headers });
}
if (smoke) app.setPath('userData', path.join(app.getPath('temp'), `stage-cue-smoke-${process.pid}`));
let controller, projector, data, state, fingerprint, stateFile, dataFile, output;
let outputRevision = 0;
let quitting = false;
const status = { projectorReady: false, projectorError: '', externalDisplay: false, saveError: '' };
const snapshot = () => ({ data, state, status: { ...status, projectorFullscreen: Boolean(projector && !projector.isDestroyed() && projectorIsFullscreen()) }, fingerprint, output });
function captureOutput() {
  const cue = data.cues.find(c => c.id === state.liveId);
  output = cue ? { revision: ++outputRevision, cue: { ...cue }, scene: { ...data.scenes.find(s => s.id === cue.scene) } } : null;
}
function broadcast() {
  for (const win of [controller, projector]) if (win && !win.isDestroyed()) win.webContents.send('stage:update', snapshot());
}
function persist() {
  try { saveState(stateFile, fingerprint, state); status.saveError = ''; }
  catch (error) { status.saveError = `진행 위치 저장 실패: ${error.message}`; }
}
function secureWindow(options) {
  const win = new BrowserWindow({ backgroundColor: '#080b10', show: false, ...options, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.on('will-attach-webview', event => event.preventDefault());
  return win;
}
function projectorIsFullscreen() {
  return projector && !projector.isDestroyed() && projector.isFullScreen();
}
function controllerIsFullscreen() {
  return controller && !controller.isDestroyed() && controller.isFullScreen();
}
const fullscreenQueues = new WeakMap();
function setWindowFullscreen(win, enabled, focus) {
  if (!win || win.isDestroyed()) return Promise.resolve();
  const pending = (fullscreenQueues.get(win) || Promise.resolve()).catch(() => {}).then(async () => {
    if (win.isDestroyed()) return;
    // Activate the window's Space before starting a native macOS transition.
    if (win.isFullScreen() !== enabled) {
      win.show(); win.focus();
      if (process.platform === 'darwin') await new Promise(resolve => setTimeout(resolve, 500));
      if (process.platform === 'darwin') {
        await new Promise((resolve, reject) => {
          const event = enabled ? 'enter-full-screen' : 'leave-full-screen';
          const cleanup = () => { clearTimeout(timer); win.removeListener(event, done); win.removeListener('closed', done); };
          const done = () => { cleanup(); resolve(); };
          const timer = setTimeout(() => { cleanup(); reject(Error('전체화면 전환을 완료하지 못했습니다. 다시 시도해주세요.')); }, 8000);
          win.once(event, done); win.once('closed', done);
          win.setFullScreen(enabled);
        });
      } else win.setFullScreen(enabled);
    }
    if (focus && !win.isDestroyed()) { win.show(); win.focus(); }
    broadcast();
  });
  fullscreenQueues.set(win, pending);
  return pending;
}
function setControllerFullscreen(enabled) {
  return setWindowFullscreen(controller, enabled, true);
}
function setProjectorFullscreen(enabled, focus = false) {
  return setWindowFullscreen(projector, enabled, focus && enabled);
}
async function placeProjector() {
  if (!projector || projector.isDestroyed()) return;
  const { internal, external } = chooseDisplays(screen.getAllDisplays(), screen.getPrimaryDisplay());
  status.externalDisplay = !!external;
  const wasFullscreen = projectorIsFullscreen();
  await setProjectorFullscreen(false);
  if (external) {
    projector.setBounds(external.bounds);
    await setProjectorFullscreen(true);
  } else {
    const area = internal.workArea;
    projector.setBounds({ x: area.x + 40, y: area.y + 40, width: Math.min(960, area.width - 80), height: Math.min(600, area.height - 80) });
  }
  if (!external && wasFullscreen) await setProjectorFullscreen(true);
  broadcast();
}
function openProjector() {
  if (projector && !projector.isDestroyed()) { projector.show(); return; }
  status.projectorReady = false; status.projectorPresented = false; status.projectorError = '';
  projector = secureWindow({ title: 'Stage Cue · 프로젝터', width: 960, height: 600, autoHideMenuBar: true, frame: true, maximizable: true, fullscreenable: true });
  projector.on('enter-full-screen', broadcast);
  projector.on('leave-full-screen', broadcast);
  projector.on('closed', () => { projector = null; status.projectorReady = false; if (!quitting) broadcast(); });
  projector.webContents.on('render-process-gone', () => { status.projectorReady = false; status.projectorError = '프로젝터 창을 닫고 다시 열어주세요.'; broadcast(); });
  projector.once('ready-to-show', async () => { await placeProjector(); projector.showInactive(); controller?.focus(); status.projectorPresented = true; broadcast(); });
  projector.loadURL(origin + '/src/renderer/projector.html');
  broadcast();
}
function authorized(event, win) { return win && !win.isDestroyed() && event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame; }
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { controller?.show(); controller?.focus(); });
  app.whenReady().then(async () => {
    try {
      dataFile = path.join(__dirname, '../data/cues.json');
      if (smoke) {
        const sourceData = path.dirname(dataFile);
        const tempData = path.join(app.getPath('userData'), 'show');
        const tempBackgrounds = path.join(tempData, 'backgrounds');
        fs.mkdirSync(tempBackgrounds, { recursive: true });
        for (const name of ['black.png', 'blue-stage.png']) {
          fs.copyFileSync(path.join(sourceData, 'backgrounds', name), path.join(tempBackgrounds, name));
        }
        fs.copyFileSync(path.join(sourceData, 'cues.example.json'), path.join(tempData, 'cues.example.json'));
        dataFile = path.join(tempData, 'cues.json');
        if (effectsSmoke) fs.writeFileSync(dataFile, JSON.stringify(require('../scripts/fixtures/effects-show')));
      }
      try {
        fs.copyFileSync(path.join(path.dirname(dataFile), 'cues.example.json'), dataFile, fs.constants.COPYFILE_EXCL);
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
      ({ data, fingerprint } = loadShow(dataFile));
      exposeBackgrounds(data);
      protocol.handle(scheme, serveLocalResource);
      stateFile = path.join(app.getPath('userData'), 'progress.json');
      let saved;
      try { saved = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') status.saveError = '저장된 진행 정보를 읽을 수 없어 처음부터 시작합니다.'; }
      state = initialState(data, saved, fingerprint);
      captureOutput();
      session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_details, callback) => callback({ cancel: true }));
      session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
      session.defaultSession.setPermissionCheckHandler(() => false);
      Menu.setApplicationMenu(null);
      const { internal } = chooseDisplays(screen.getAllDisplays(), screen.getPrimaryDisplay());
      const area = internal.workArea;
      controller = secureWindow({ title: 'Stage Cue · 운영자', x: area.x + 16, y: area.y + 16, width: Math.min(1400, area.width - 32), height: Math.min(920, area.height - 32), minWidth: 800, minHeight: 600, fullscreenable: true });
      controller.once('ready-to-show', () => controller.show());
      controller.on('closed', () => app.quit());
      ipcMain.handle('stage:snapshot', event => { if (!authorized(event, controller) && !authorized(event, projector)) throw Error('접근 거부'); return snapshot(); });
      ipcMain.handle('stage:preview', async event => {
        if (!authorized(event, controller)) throw Error('접근 거부');
        const target = projector;
        if (!target || target.isDestroyed() || !status.projectorReady) return null;
        const frame = await target.webContents.capturePage();
        if (target.isDestroyed() || frame.isEmpty()) return null;
        return frame.resize({ width: 640 }).toDataURL();
      });
      ipcMain.handle('stage:ready', (event, result) => {
        if (!authorized(event, projector)) throw Error('접근 거부');
        if (result?.revision !== fingerprint) return;
        const ready = result?.ok === true;
        const error = ready ? '' : String(result?.error || '배경 로딩 실패');
        if (status.projectorReady !== ready || status.projectorError !== error) {
          status.projectorReady = ready; status.projectorError = error; broadcast();
        }
      });
      ipcMain.handle('stage:command', async (event, command) => {
        if (!authorized(event, controller) && !(authorized(event, projector) && command?.type === 'fullscreen')) throw Error('접근 거부');
        if (command?.type === 'open-projector') openProjector();
        else if (command?.type === 'fullscreen') {
          await setProjectorFullscreen(typeof command.enabled === 'boolean' ? command.enabled : !projectorIsFullscreen(), true);
        }
        else if (command?.type === 'controller-fullscreen') {
          const enabled = typeof command.enabled === 'boolean' ? command.enabled : !controllerIsFullscreen();
          await setControllerFullscreen(enabled);
        }
        else if (command?.type === 'pick-background') {
          const result = await dialog.showOpenDialog(controller, {
            title: '장면 배경 선택', properties: ['openFile'],
            filters: [{ name: '배경 이미지', extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg'] }]
          });
          if (result.canceled || !result.filePaths.length) return null;
          const source = result.filePaths[0];
          const extension = path.extname(source).toLowerCase();
          if (!['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(extension)) throw Error('지원하지 않는 이미지 형식입니다.');
          const background = 'backgrounds/' + randomUUID() + extension;
          const dataRoot = fs.realpathSync(path.dirname(dataFile));
          const imageDirectory = path.join(dataRoot, 'backgrounds');
          if (fs.realpathSync(imageDirectory) !== imageDirectory) throw Error('배경 폴더는 공연 데이터 폴더 안에 있어야 합니다.');
          const target = path.join(dataRoot, background);
          fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
          return { background, backgroundUrl: resources.addBackground(pathToFileURL(target).href) };
        }
        else if (command?.type === 'edit-save') {
          const previousFingerprint = fingerprint;
          ({ data, fingerprint } = saveEditedShow(dataFile, command.baseFingerprint, command.data));
          exposeBackgrounds(data);
          // The renderer acknowledges each revision only once. An unchanged save
          // must preserve its existing readiness (and any genuine loading error).
          if (fingerprint !== previousFingerprint) {
            status.projectorReady = false; status.projectorError = '';
          }
          persist(); broadcast();
        }
        else {
          if (['advance', 'send', 'step'].includes(command?.type) && !status.projectorReady) throw Error('프로젝터 배경 로딩이 완료된 뒤 송출하세요.');
          state = transition(data, state, command || {});
          if (['advance', 'send', 'step'].includes(command?.type)) captureOutput();
          persist(); broadcast();
        }
        return snapshot();
      });
      await controller.loadURL(origin + '/src/renderer/controller.html');
      openProjector();
      for (const event of ['display-added', 'display-removed']) screen.on(event, placeProjector);
      screen.on('display-metrics-changed', (_event, _display, changed) => {
        if (changed.some(key => ['bounds', 'scaleFactor', 'rotation'].includes(key))) placeProjector();
      });
      powerSaveBlocker.start('prevent-display-sleep');
      if (smoke) require(process.argv.includes('--clock-test') ? '../scripts/clock-smoke' : process.argv.includes('--portal-test') ? '../scripts/portal-smoke' : process.argv.includes('--readiness-test') ? '../scripts/readiness-smoke' : process.argv.includes('--window-test') ? '../scripts/window-smoke' : process.argv.includes('--bilingual-test') ? '../scripts/bilingual-smoke' : process.argv.includes('--font-test') ? '../scripts/font-smoke' : process.argv.includes('--blackout-test') ? '../scripts/blackout-smoke' : '../scripts/smoke')( { app, getController: () => controller, getProjector: () => projector, snapshot, stateFile, dataFile });
    } catch (error) {
      if (smoke) { console.error(error); app.exit(1); }
      else { dialog.showErrorBox('Stage Cue 시작 실패', error.message); app.quit(); }
    }
  });
}
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => app.quit());
