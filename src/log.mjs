// The log of the app: one text file testers can send when something goes wrong.
// Copyright (C) 2026 Sounding Future. GPL-3.0-only, see LICENSE.
//
// %APPDATA%\<app name>\logs\app.log, with the one before it as app.old.log. Holds starts, updates
// and what the audio process reports; nothing about what was listened to.

import { app } from 'electron';
import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MAX_BYTES = 1024 * 1024;

let file = null;

function target() {
	if (file) return file;
	const folder = join(app.getPath('userData'), 'logs');
	mkdirSync(folder, { recursive: true });
	file = join(folder, 'app.log');
	try {
		if (statSync(file).size > MAX_BYTES) renameSync(file, join(folder, 'app.old.log'));
	} catch {
		// no log yet
	}
	return file;
}

const text = (part) => (part instanceof Error ? (part.stack ?? part.message) : typeof part === 'string' ? part : JSON.stringify(part));

function write(level, parts) {
	const line = `${new Date().toISOString()} ${level} ${parts.map(text).join(' ')}\n`;
	try {
		appendFileSync(target(), line);
	} catch {
		// a log that cannot be written must not stop the app
	}
	if (!app.isPackaged) process.stdout.write(line);
}

export const log = {
	info: (...parts) => write('info', parts),
	warn: (...parts) => write('warn', parts),
	error: (...parts) => write('error', parts),
	path: () => target(),
};
