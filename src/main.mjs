// Sounding Future 3D Audio Space | multichannel
// Copyright (C) 2026 Sounding Future. GPL-3.0-only, see LICENSE.
//
// A window on the AudioSpace website (https://audiospace.soundingfuture.com) that gives the site
// one thing a browser cannot: every output of the audio interface, for multichannel works.
// The website does all the rest (catalogue, sign-in, player, speaker setup); this app holds no
// AudioSpace code. The audio output runs as a process of its own (src/audio/output-process.mjs).
//
// Development only (npm start, not in the installed app):
//   npm start -- --site=http://localhost:3001       another AudioSpace, e.g. the local one;
//                                                   a full address opens that page
//   npm start -- --login=http://localhost:3002      another sign-in service
//   npm start -- --cookie=name=value                sets a cookie on the site (local test sign-in)

import { app, BrowserWindow, Menu, ipcMain, nativeTheme, session, shell } from 'electron';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { log } from './log.mjs';
import { startUpdates } from './updates.mjs';

// Title bar of the window, with the version. The installed name (package.json, productName) stays
// as it is: a new one would install into a new folder, without the testers' sign-in and setup.
const TITLE = `Sounding Future AudioSpace | multichannel ${app.getVersion()}`;
const SITE = 'https://audiospace.soundingfuture.com';
// The central sign-in of Sounding Future; it and the pages it leads to (Google, …) stay in the window
const SIGN_IN = 'https://auth.soundingfuture.com';

// Switches exist only while developing; the installed app always opens AudioSpace
const argument = (name) => {
	if (app.isPackaged) return undefined;
	const found = process.argv.find((arg) => arg.startsWith(`--${name}=`));
	return found ? found.slice(name.length + 3) : undefined;
};
const start = argument('site') ?? SITE;
const ORIGIN = new URL(start).origin;
const LOGIN = new URL(argument('login') ?? SIGN_IN).origin;
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
// Native parts cannot run from inside the app archive: the installer unpacks them next to it
const unpacked = (path) => here(path).replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');

// Development keeps its own storage (sign-in, speaker setup), apart from the installed app;
// set first, so a running installed app does not count as a second start
if (!app.isPackaged) app.setPath('userData', join(app.getPath('userData'), 'dev'));
// The audio interface can be opened by one program only: a second start shows the open window
if (!app.requestSingleInstanceLock()) app.quit();

let output = null;
let window = null;
// The output process says "ready" once; a page loaded again later still needs to hear it
let ready = null;
// When the page last sent audio: an update is not offered into the music
let lastAudio = 0;

function startOutput() {
	// The app's own binary, run as plain Node: a real second process, nothing else to install
	output = spawn(process.execPath, [unpacked('./audio/output-process.mjs')], {
		env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
		stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
		serialization: 'advanced',
		windowsHide: true,
	});
	// What the audio process prints ends up in the log
	for (const stream of [output.stdout, output.stderr]) {
		stream?.setEncoding('utf8').on('data', (chunk) => log.info('audio:', chunk.trim()));
	}
	output.on('message', (message) => {
		if (message.type === 'ready') ready = message;
		toSite(message);
		logOutput(message);
	});
	output.on('exit', (code) => {
		output = null;
		ready = null;
		log.info('audio: process ended', code);
		toSite({ type: 'exit', code });
	});
}

/** Messages of the audio output go to pages of AudioSpace only, not to the sign-in or other pages. */
function toSite(message) {
	if (!window || window.isDestroyed()) return;
	try {
		if (new URL(window.webContents.getURL()).origin !== ORIGIN) return;
	} catch {
		return;
	}
	window.webContents.send('audio:event', message);
}

function logOutput(message) {
	if (message.type === 'ready') log.info('audio: ready', message);
	if (message.type === 'error') log.warn('audio: error', message.message);
}

/** Ends the output process: the ASIO driver would otherwise keep it, and its files, open. */
function stopOutput() {
	output?.kill();
	output = null;
	ready = null;
}

// Only pages of AudioSpace itself reach the audio output
const fromSite = (event) => {
	try {
		return new URL(event.senderFrame.url).origin === ORIGIN;
	} catch {
		return false;
	}
};

app.on('second-instance', () => {
	if (!window) return;
	if (window.isMinimized()) window.restore();
	window.focus();
});

app.whenReady().then(async () => {
	appChrome();

	window = new BrowserWindow({
		width: 1680,
		height: 960,
		title: TITLE,
		// Dark from the first frame, no white flash
		backgroundColor: '#0a0a0a',
		show: false,
		icon: here('./icon.png'),
		webPreferences: {
			preload: here('./preload.cjs'),
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: true,
			additionalArguments: [`--sf-app-version=${app.getVersion()}`, `--sf-site-origin=${ORIGIN}`],
		},
	});

	// The window stays AudioSpace: from its pages only AudioSpace and the sign-in open in the window,
	// other links (All sites, Support us, …) in the normal browser. During the sign-in (its pages,
	// Google, …) the window follows it. Redirects of the server (sign-in, /switch) are not affected.
	window.webContents.on('will-navigate', (event, url) => {
		const target = new URL(url);
		// The installed app follows encrypted addresses only
		if (target.protocol !== 'https:' && !(target.protocol === 'http:' && !app.isPackaged)) return event.preventDefault();
		if (target.origin === ORIGIN || target.origin === LOGIN) return;
		const from = new URL(window.webContents.getURL() || ORIGIN).origin;
		if (from === ORIGIN) {
			event.preventDefault();
			shell.openExternal(url);
		}
	});
	// Links that open a new window go to the normal browser; the app never opens a second window
	window.webContents.setWindowOpenHandler(({ url }) => {
		if (/^https?:/.test(url)) shell.openExternal(url);
		return { action: 'deny' };
	});
	// No camera, microphone, location, notifications …: the site gets the audio output only
	session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
	siteWindow();

	ipcMain.on('audio:start', (event) => {
		if (!fromSite(event)) return;
		if (!output) startOutput();
		else if (ready) toSite(ready);
	});
	ipcMain.on('audio:message', (event, message) => {
		if (!fromSite(event) || typeof message !== 'object' || !message) return;
		if (message.type === 'pcm') {
			message.data = Buffer.from(message.data);
			lastAudio = Date.now();
		}
		if (output?.connected) output.send(message);
	});

	const cookie = argument('cookie');
	if (cookie) {
		const cut = cookie.indexOf('=');
		await session.defaultSession.cookies.set({ url: ORIGIN, name: cookie.slice(0, cut), value: cookie.slice(cut + 1), httpOnly: true });
	}
	log.info('start', app.getVersion(), process.platform, process.getSystemVersion());
	startUpdates({ log, window: () => window, lastAudio: () => lastAudio, stopOutput });
	await window.loadURL(start);
});

/**
 * Window of the website as an app: dark title bar, no menu on Windows (on the Mac a small one,
 * without which copy and paste do not work), and the browser keys the missing address bar had.
 */
function appChrome() {
	nativeTheme.themeSource = 'dark';
	if (process.platform === 'darwin') {
		Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]));
	} else {
		Menu.setApplicationMenu(null);
	}
}

function siteWindow() {
	const contents = window.webContents;
	window.once('ready-to-show', () => window.show());
	// Always the app and its version, whatever page is shown
	window.on('page-title-updated', (event, title) => {
		event.preventDefault();
		window.setTitle(TITLE);
	});
	const history = contents.navigationHistory;
	const back = () => history.canGoBack() && history.goBack();
	const forward = () => history.canGoForward() && history.goForward();
	// Mouse buttons 4 and 5 (Windows)
	window.on('app-command', (_event, command) => {
		if (command === 'browser-backward') back();
		if (command === 'browser-forward') forward();
	});
	contents.on('before-input-event', (event, input) => {
		if (input.type !== 'keyDown') return;
		const mod = input.control || input.meta;
		const key = input.key.toLowerCase();
		const act = (fn) => { event.preventDefault(); fn(); };
		if (input.alt && key === 'arrowleft') act(back);
		else if (input.alt && key === 'arrowright') act(forward);
		else if (key === 'f5' || (mod && key === 'r')) act(() => contents.reload());
		else if (mod && (key === '+' || key === '=')) act(() => contents.setZoomLevel(contents.getZoomLevel() + 0.5));
		else if (mod && key === '-') act(() => contents.setZoomLevel(contents.getZoomLevel() - 0.5));
		else if (mod && key === '0') act(() => contents.setZoomLevel(0));
		// Developer tools: for the test phase also in the installed app, to read errors with testers
		else if (key === 'f12' || (mod && input.shift && key === 'i')) act(() => contents.toggleDevTools());
	});
}

app.on('window-all-closed', () => app.quit());
// Before an update installs on closing, the audio process must be gone: it would lock the files
app.on('before-quit', stopOutput);
app.on('quit', stopOutput);
