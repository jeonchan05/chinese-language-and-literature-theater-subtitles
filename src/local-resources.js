'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { fileURLToPath } = require('node:url');

const scheme = 'stage';
const origin = `${scheme}://app`;
function createLocalResources(appDirectory) {
  const root = fs.realpathSync(appDirectory);
  const files = new Map();
  const rendererFiles = [
    'controller.html', 'controller.js', 'projector.html', 'projector.js',
    'stage.css', 'atmosphere.js', 'clock.js', 'beach.js', 'portal.js'
  ];
  for (const name of rendererFiles) {
    const relative = `src/renderer/${name}`;
    files.set(`/${relative}`, path.join(root, relative));
  }
  for (const name of ['window-sash.png', 'portal-frame.png']) {
    const relative = `assets/effects/${name}`;
    files.set(`/${relative}`, path.join(root, relative));
  }
  return {
    addBackground(fileUrl) {
      // Only call this for a background already checked by loadShow or the file picker.
      const file = fileURLToPath(fileUrl);
      const id = createHash('sha256').update(file).digest('hex');
      const route = `/media/${id}${path.extname(file).toLowerCase()}`;
      files.set(route, file);
      return origin + route;
    },
    resolve(request) {
      const url = new URL(request.url);
      if (request.method !== 'GET' || url.protocol !== scheme + ':' || url.host !== 'app'
          || url.username || url.password || url.search || url.hash) return null;
      const file = files.get(url.pathname);
      if (!file) return null;
      try {
        return fs.realpathSync(file) === file && fs.statSync(file).isFile() ? file : null;
      } catch {
        return null;
      }
    }
  };
}

module.exports = { createLocalResources, origin, scheme };
