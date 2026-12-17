// Lab, phase 1, question C: the audio output as a process of its own.
//
// Started by the Electron shell (lab/electron/main.mjs) with an IPC channel. It opens every
// output of the audio interface and plays what the page sends.
//
// Messages in:  { type: 'pcm', data }   Float32 samples, interleaved over all device outputs
//               { type: 'flush' }        drop everything not yet played (seek, stop)
//               { type: 'end' }          no more audio follows: an empty buffer is no dropout
//               { type: 'gain', value }  master gain, linear, 0 to 1
//               { type: 'delays', samples }  delay per device output in samples (speaker distances)
//               { type: 'bass', sub, mains, crossoverHz }  bass management, or { type: 'bass' } for off
//               { type: 'measure' }      measure the sample rate again, in silence (answer: rate)
// Messages out: { type: 'ready', ..., rate } once, { type: 'status', ..., rate } five times a second,
//               { type: 'rate', hz }, { type: 'error', message }
//
// rate: how many samples per second the interface really takes, measured, or null. The stream
// asks for 48 kHz, but a driver may stay at another rate (an external clock) or be switched by
// another program while we play; what the driver reports is not reliable. The page decides what
// a wrong rate means (lib/multichannel-player/sample-rate.ts).

import audify from 'audify';
import { createBass } from './bass.mjs';
import { createDelay } from './delay.mjs';

const { RtAudio, RtAudioApi, RtAudioFormat } = audify;

const SAMPLE_RATE = 48000;
const AHEAD = 4; // blocks handed to the driver in advance: the master gain reacts within that time
const send = (message) => process.send?.(message);

const api = process.platform === 'darwin' ? RtAudioApi.MACOSX_CORE : RtAudioApi.WINDOWS_ASIO;
const apiLabel = process.platform === 'darwin' ? 'CoreAudio' : 'ASIO';

let rt, channels, frameSize, blockSamples;
const queue = []; // whole blocks waiting, as Float32Array
let rest = new Float32Array(0); // samples that do not fill a block yet
let inDriver = 0;
let playedBlocks = 0;
let dropouts = 0;
let expecting = false; // audio should be flowing: an empty buffer now counts as a dropout
let gain = 0;
let delay = null; // created when the device is open
let bass = null;
const driverMessages = [];

// Sample rate: times of the blocks the interface took. While measuring in silence (at the start
// and on request) the blocks are silence; while playing the times of the real blocks count.
const MEASURE_MS = 1500;
const LIVE_MS = 4000; // window of the measurement while playing
let measuring = null; // { times } while a silent measurement runs
let silence = null;
let liveTimes = [];

/** Samples per second from the times of consecutive blocks, or null with too little to go on. */
function rateOf(times) {
	if (times.length < 20) return null;
	const seconds = (times[times.length - 1] - times[0]) / 1000;
	if (seconds < 1) return null;
	return Math.round(((times.length - 1) * frameSize) / seconds);
}

function measureRate() {
	return new Promise((resolve) => {
		measuring = { times: [] };
		for (let i = 0; i < AHEAD; i++) rt.write(silence);
		setTimeout(() => {
			// The first blocks may come in a burst while the driver fills up
			const rate = rateOf(measuring.times.slice(3));
			measuring = null;
			rt.clearOutputQueue();
			inDriver = 0;
			playedBlocks = 0;
			feed();
			resolve(rate);
		}, MEASURE_MS);
	});
}

function feed() {
	if (measuring) return;
	while (inDriver < AHEAD && queue.length > 0) {
		const block = queue.shift();
		bass.process(block);
		delay.process(block);
		for (let i = 0; i < block.length; i++) {
			const v = block[i] * gain;
			block[i] = v > 1 ? 1 : v < -1 ? -1 : v; // never beyond full scale
		}
		rt.write(Buffer.from(block.buffer, block.byteOffset, block.byteLength));
		inDriver++;
	}
}

function onBlockPlayed() {
	const now = performance.now();
	if (measuring) {
		measuring.times.push(now);
		rt.write(silence);
		return;
	}
	if (inDriver > 0) inDriver--; // after a flush one last block may still report in
	playedBlocks++;
	if (inDriver === 0 && queue.length === 0 && expecting) {
		dropouts++;
		liveTimes = []; // a gap is no measure of the rate
	} else if (expecting) {
		liveTimes.push(now);
		while (liveTimes.length && liveTimes[0] < now - LIVE_MS) liveTimes.shift();
	}
	feed();
}

async function open() {
	rt = new RtAudio(api);
	const devices = rt.getDevices().filter((d) => d.outputChannels > 0);
	const device = devices.find((d) => d.isDefaultOutput) ?? devices[0];
	if (!device) throw new Error(`No ${apiLabel} output device found.`);
	if (!device.sampleRates.includes(SAMPLE_RATE)) {
		throw new Error(`${device.name} cannot run at 48 kHz, which multichannel needs.`);
	}
	channels = device.outputChannels;
	frameSize = rt.openStream(
		{ deviceId: device.id, nChannels: channels, firstChannel: 0 },
		null,
		RtAudioFormat.RTAUDIO_FLOAT32,
		SAMPLE_RATE,
		api === RtAudioApi.WINDOWS_ASIO ? 0 : 1024,
		'multichannel-lab',
		null,
		onBlockPlayed,
		0,
		(type, message) => driverMessages.push(`${type}: ${message}`)
	);
	blockSamples = frameSize * channels;
	silence = Buffer.alloc(blockSamples * 4);
	delay = createDelay(channels);
	bass = createBass(channels);
	rt.start();
	const rate = await measureRate();
	send({ type: 'ready', api: apiLabel, device: device.name, channels, frameSize, sampleRate: SAMPLE_RATE, rate });
}

function onPcm(data) {
	// The bytes arrive at any offset of a shared buffer: copy them to an aligned one
	const incoming = new Float32Array(data.byteLength / 4);
	new Uint8Array(incoming.buffer).set(data);
	const all = new Float32Array(rest.length + incoming.length);
	all.set(rest);
	all.set(incoming, rest.length);
	let offset = 0;
	for (; offset + blockSamples <= all.length; offset += blockSamples) {
		queue.push(all.slice(offset, offset + blockSamples));
	}
	rest = all.slice(offset);
	expecting = true;
	feed();
}

process.on('message', (message) => {
	if (message.type === 'pcm') onPcm(message.data);
	else if (message.type === 'gain') gain = Math.max(0, Math.min(1, Number(message.value) || 0));
	else if (message.type === 'delays') delay.set(message.samples);
	else if (message.type === 'bass') bass.set(message.sub ? message : null);
	else if (message.type === 'end') expecting = false;
	else if (message.type === 'measure') {
		if (!measuring) measureRate().then((hz) => send({ type: 'rate', hz }));
	}
	else if (message.type === 'flush') {
		expecting = false;
		queue.length = 0;
		rest = new Float32Array(0);
		delay.reset();
		bass.reset();
		liveTimes = [];
		if (measuring) return; // the measurement clears the driver itself when it ends
		rt.clearOutputQueue();
		inDriver = 0;
		playedBlocks = 0;
	}
});

// The ASIO driver keeps the process alive, so leave actively when the shell goes away
process.on('disconnect', () => process.exit(0));

open().catch((error) => {
	send({
		type: 'error',
		message: `Could not open the audio interface (${String(error.message).replace(/\.$/, '')}). Is another program, such as a DAW, using it?`,
	});
	process.exit(1);
});

setInterval(() => {
	send({
		type: 'status',
		playedSeconds: (playedBlocks * frameSize) / SAMPLE_RATE,
		bufferedSeconds: ((queue.length + inDriver) * frameSize) / SAMPLE_RATE,
		dropouts,
		driverMessages: driverMessages.length,
		rate: expecting ? rateOf(liveTimes) : null,
	});
}, 200);
