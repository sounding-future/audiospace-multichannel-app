// Bass management in the output process: a Linkwitz-Riley crossover of 4th order. The speakers
// lose everything below the crossover, the subwoofer gets it, summed over all speakers. Both
// halves together give back the original, in level and in phase.

const SAMPLE_RATE = 48000;

/** A Butterworth biquad of 2nd order, after the Audio EQ Cookbook (R. Bristow-Johnson). */
export function biquad(type, hz) {
	const w = (2 * Math.PI * hz) / SAMPLE_RATE;
	const alpha = Math.sin(w) / (2 * Math.SQRT1_2);
	const cos = Math.cos(w);
	const a0 = 1 + alpha;
	const b1 = type === 'low' ? (1 - cos) / a0 : -(1 + cos) / a0;
	const b0 = type === 'low' ? b1 / 2 : -b1 / 2;
	const a1 = (-2 * cos) / a0;
	const a2 = (1 - alpha) / a0;
	let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
	return {
		run(x) {
			const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
			x2 = x1; x1 = x; y2 = y1; y1 = y;
			return y;
		},
		reset() { x1 = x2 = y1 = y2 = 0; },
	};
}

/** Two Butterworth filters in a row: Linkwitz-Riley of 4th order, 24 dB per octave. */
export function lr4(type, hz) {
	const first = biquad(type, hz);
	const second = biquad(type, hz);
	return { run: (x) => second.run(first.run(x)), reset: () => { first.reset(); second.reset(); } };
}

export function createBass(channels) {
	let setting = null; // { sub, mains, highs, low }
	return {
		/** { sub, mains, crossoverHz } with outputs counted from 1, or null to switch off. */
		set(config) {
			const sub = Number(config?.sub) - 1;
			const mains = (config?.mains ?? []).map((o) => Number(o) - 1).filter((o) => o >= 0 && o < channels && o !== sub);
			const hz = Number(config?.crossoverHz);
			if (!config || !(sub >= 0 && sub < channels) || !(hz >= 20 && hz <= 250) || mains.length === 0) {
				setting = null;
				return;
			}
			setting = { sub, mains, highs: mains.map(() => lr4('high', hz)), low: lr4('low', hz) };
		},
		reset() {
			if (!setting) return;
			setting.highs.forEach((f) => f.reset());
			setting.low.reset();
		},
		process(block) {
			if (!setting) return;
			const { sub, mains, highs, low } = setting;
			for (let frame = 0; frame < block.length; frame += channels) {
				let sum = 0;
				for (let m = 0; m < mains.length; m++) {
					const i = frame + mains[m];
					sum += block[i];
					block[i] = highs[m].run(block[i]);
				}
				// The subwoofer keeps the LFE channel the work gives it and adds the bass of the others
				block[frame + sub] += low.run(sum);
			}
		},
		get active() {
			return !!setting;
		},
	};
}
