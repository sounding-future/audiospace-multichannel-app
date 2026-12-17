// Builds the installer and uploads it to GitHub as a draft release. Testers get it only after
// the draft is published on GitHub. Needs the GitHub command line (gh), signed in.
// Copyright (C) 2026 Sounding Future. GPL-3.0-only, see LICENSE.
//
//   npm run release
//
// One step on purpose: electron-builder's own upload made two drafts for one version.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const tag = `v${version}`;
// npx is a script on Windows and needs the shell; gh gets its arguments untouched
const run = (command, args, shell = false) => execFileSync(command, args, { stdio: 'inherit', shell });

const existing = execFileSync('gh', ['release', 'list', '--json', 'tagName', '--jq', '.[].tagName'], { encoding: 'utf8' }).split(/\r?\n/);
if (existing.includes(tag)) {
	console.error(`There already is a release ${tag}. Raise "version" in package.json first.`);
	process.exit(1);
}

run('npx', ['electron-builder', '--win', '--x64', '--publish', 'never'], process.platform === 'win32');
run('gh', [
	'release', 'create', tag,
	'dist/SF-AudioSpace-multichannel-Setup.exe',
	'dist/SF-AudioSpace-multichannel-Setup.exe.blockmap',
	'dist/latest.yml',
	'--draft', '--title', version, '--notes', `Version ${version}`,
]);
console.log(`\nDraft ${tag} is on GitHub. Publish it there to send it to the testers.`);
