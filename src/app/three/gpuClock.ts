import * as THREE from 'three/webgpu';
import timing from "~/app/three/timing";

/** Milliseconds between two measured frames: often enough for a mean, too seldom to be felt */
const Every = 500;

/** Now and then, how long the graphics card takes for a frame. Many browsers do not tell: then it stops asking */
export default class GpuClock {
	private readonly timer: {begin(): void; end(): Promise<{delta: number} | null>};
	private askedAt: number = 0;
	private isWaiting: boolean = false;
	private isOff: boolean = false;

	public constructor(renderer: any) {
		this.timer = new THREE.GPUTimer(renderer);
	}

	public around(now: number, draw: () => void): void {
		if (this.isOff || this.isWaiting || now - this.askedAt < Every) {
			draw();

			return;
		}

		this.askedAt = now;

		try {
			this.timer.begin();
		} catch (e) {
			this.isOff = true;
			draw();

			return;
		}

		try {
			draw();
		} finally {
			this.isWaiting = true;
			this.end();
		}
	}

	private async end(): Promise<void> {
		try {
			const result = await this.timer.end();

			if (!result) {
				this.isOff = true;
			} else if (result.delta > 0) {
				timing.gpu(result.delta);
			}
		} catch (e) {
			this.isOff = true;
		}

		this.isWaiting = false;
	}
}
