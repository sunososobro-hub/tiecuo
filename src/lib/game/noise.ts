// What can be heard: every blow makes a noise which the dead walk towards (#37). Pure numbers, places in map units.

/** How long a noise still draws them, seconds. 估 */
export const NoiseSeconds = 8;

export interface Noise {
	x: number;
	z: number;
	/** Metres */
	reach: number;
	left: number;
}

export default class Noises {
	private list: Noise[] = [];

	public make(x: number, z: number, reach: number): void {
		this.list.push({x, z, reach, left: NoiseSeconds});
	}

	public update(deltaTime: number): void {
		for (const noise of this.list) {
			noise.left -= deltaTime;
		}

		this.list = this.list.filter(({left}) => left > 0);
	}

	/**
	 * The one a listener here walks towards: the loudest to its ears, a newer one before an older one.
	 * null when all is quiet. @param scale map units per metre
	 */
	public heard(x: number, z: number, scale: number): Noise | null {
		let best: Noise = null;
		let most = 0;

		for (const noise of this.list) {
			const loudness = 1 - Math.hypot(noise.x - x, noise.z - z) / scale / noise.reach;

			if (loudness > 0 && loudness >= most) {
				best = noise;
				most = loudness;
			}
		}

		return best;
	}
}
