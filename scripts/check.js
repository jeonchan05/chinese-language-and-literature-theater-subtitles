'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
function check(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) check(file);
    else if (file.endsWith('.js')) execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
  }
}
for (const dir of ['src', 'scripts', 'test']) check(path.join(__dirname, '..', dir));
const { loadShow } = require('../src/core');
const dataDirectory = path.join(__dirname, '../data');
loadShow(path.join(dataDirectory, 'cues.example.json'));
const localShow = path.join(dataDirectory, 'cues.json');
if (fs.existsSync(localShow)) loadShow(localShow);
console.log('JavaScript syntax and show data validation passed.');
