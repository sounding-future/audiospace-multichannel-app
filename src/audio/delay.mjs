// A delay per output, for speakers at different distances: the near ones wait for the farthest.
// Works on interleaved Float32 blocks, in place, and keeps what it holds from block to block.

export const MAX_DELAY_SAMPLES = 4800; // 100 ms at 48 kHz, about 34 metres

export function createDelay(channels) {
	let lines = Array.from({ length: channels }, () => null); // per channel: { buffer, position } or null
	return {
		/** Delay per channel in samples. Changing it empties the lines: a short gap, no old sound. */
		set(samples) {
			lines = Array.from({ length: channels }, (_, c) => {
				const n = Math.max(0, Math.min(MAX_DELAY_SAMPLES, Math.round(Number(samples?.[c]) || 0)));
				return n > 0 ? { buffer: new Float32Array(n), position: 0 } : null;
			});
		},
		/** Forget what is still waiting, after a seek or stop. */
		reset() {
			for (const line of lines) {
				if (line) {
					line.buffer.fill(0);
					line.position = 0;
				}
			}
		},
		process(block) {
			for (let c = 0; c < channels; c++) {
				const line = lines[c];
				if (!line) continue;
				const { buffer } = line;
				let position = line.position;
				for (let i = c; i < block.length; i += channels) {
					const delayed = buffer[position];
					buffer[position] = block[i];
					block[i] = delayed;
					if (++position === buffer.length) position = 0;
				}
				line.position = position;
			}
		},
		get samples() {
			return lines.map((line) => (line ? line.buffer.length : 0));
		},
	};
}
