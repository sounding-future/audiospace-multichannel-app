// What the page gets from the app: the audio output and the app version, nothing else.
// Copyright (C) 2026 Sounding Future. GPL-3.0-only, see LICENSE.
const { contextBridge, ipcRenderer } = require('electron');

const argument = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
const version = argument('sf-app-version');

// Only pages of AudioSpace itself get the bridge; the sign-in and any other page get nothing
if (location.origin === argument('sf-site-origin')) contextBridge.exposeInMainWorld('sfAudio', {
	/** Version of this app, e.g. "0.1.0". The lab shell has none. */
	version,
	/** Starts the output process. Its answers arrive through onEvent. */
	start: () => ipcRenderer.send('audio:start'),
	/** Float32Array, interleaved over all outputs of the device. */
	write: (samples) =>
		ipcRenderer.send('audio:message', {
			type: 'pcm',
			data: new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength),
		}),
	flush: () => ipcRenderer.send('audio:message', { type: 'flush' }),
	end: () => ipcRenderer.send('audio:message', { type: 'end' }),
	setGain: (value) => ipcRenderer.send('audio:message', { type: 'gain', value }),
	/** Delay per output of the device in samples, from the distances of the speakers. */
	setDelays: (samples) => ipcRenderer.send('audio:message', { type: 'delays', samples }),
	/** Bass management: { sub, mains, crossoverHz } with outputs from 1, or null for off. */
	setBass: (config) => ipcRenderer.send('audio:message', { type: 'bass', ...(config ?? {}) }),
	/** Measures the sample rate of the interface again, in silence: answered by { type: 'rate' }. */
	measure: () => ipcRenderer.send('audio:message', { type: 'measure' }),
	onEvent: (listener) => ipcRenderer.on('audio:event', (_event, message) => listener(message)),
});
