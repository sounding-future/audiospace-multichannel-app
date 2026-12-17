// Updates of the installed app, from the releases of its GitHub repository.
// Copyright (C) 2026 Sounding Future. GPL-3.0-only, see LICENSE.
//
// The app looks for a newer version when it starts and every few hours, downloads it in the
// background and installs it when the app is closed. It never restarts on its own: a small
// window offers "Restart now", and only while no music plays.

import { app, dialog } from 'electron';
import updater from 'electron-updater';

const { autoUpdater } = updater;

const FIRST_CHECK_MS = 10_000;
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;
// Music counts as playing until this long after the last audio the page sent
const QUIET_MS = 15_000;

/**
 * @param {object} options
 * @param {{ info: Function, warn: Function, error: Function }} options.log
 * @param {() => import('electron').BrowserWindow | null} options.window
 * @param {() => number} options.lastAudio  time (ms) the page last sent audio, 0 for never
 * @param {() => void} options.stopOutput   ends the audio process, which would lock the app's files
 */
export function startUpdates({ log, window, lastAudio, stopOutput }) {
	// Only the installed app updates itself
	if (!app.isPackaged) return;

	autoUpdater.logger = { ...log, debug: () => {} };
	autoUpdater.autoDownload = true;
	autoUpdater.autoInstallOnAppQuit = true;
	autoUpdater.allowDowngrade = false;

	let offered = false;
	autoUpdater.on('update-downloaded', (info) => {
		if (offered) return;
		offered = true;
		const offer = async () => {
			if (Date.now() - lastAudio() < QUIET_MS) return setTimeout(offer, QUIET_MS);
			const owner = window();
			const options = {
				type: 'info',
				title: 'Update ready',
				message: `Version ${info.version} is ready to install.`,
				detail: 'Restart now, or go on: it installs by itself the next time you close the app.',
				buttons: ['Restart now', 'Later'],
				defaultId: 0,
				cancelId: 1,
				noLink: true,
			};
			const { response } = owner ? await dialog.showMessageBox(owner, options) : await dialog.showMessageBox(options);
			if (response !== 0) return;
			log.info('update: restart to install', info.version);
			stopOutput();
			// Silent installer, and the app starts again afterwards
			autoUpdater.quitAndInstall(true, true);
		};
		offer();
	});

	const check = () => autoUpdater.checkForUpdates().catch((error) => log.warn('update: check failed', error?.message ?? error));
	setTimeout(check, FIRST_CHECK_MS);
	setInterval(check, CHECK_EVERY_MS);
}
