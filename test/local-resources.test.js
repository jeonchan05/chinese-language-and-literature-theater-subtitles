'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createLocalResources, origin } = require('../src/local-resources');

test('local origin only serves bundled renderer files and registered backgrounds', t => {
  const repo = path.resolve(__dirname, '..');
  const resources = createLocalResources(repo);
  const resolve = (pathname, method = 'GET') => resources.resolve({ url: origin + pathname, method });
  assert.equal(resolve('/src/renderer/controller.html'), path.join(repo, 'src/renderer/controller.html'));
  assert.equal(resolve('/src/renderer/controller.html', 'POST'), null);
  assert.equal(resolve('/src/main.js'), null);
  assert.equal(resolve('/data/cues.example.json'), null);
  const image = path.join(repo, 'data/backgrounds/blue-stage.png');
  const url = resources.addBackground(pathToFileURL(image));
  assert.equal(resources.resolve({ url, method: 'GET' }), image);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-resource-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const symlink = path.join(fs.realpathSync(dir), 'background.png');
  try {
    fs.symlinkSync(image, symlink);
  } catch (error) {
    if (process.platform !== 'win32' || !['EPERM', 'EACCES'].includes(error.code)) throw error;
    t.diagnostic('Windows user cannot create symlinks; skipped symlink-specific assertion.');
    return;
  }
  const linkedUrl = resources.addBackground(pathToFileURL(symlink));
  assert.equal(resources.resolve({ url: linkedUrl, method: 'GET' }), null);
});
