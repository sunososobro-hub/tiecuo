import * as THREE from 'three/webgpu';
import timing from "~/app/three/timing";

/** Milliseconds between two measured frames: often enough for a mean, too seldom to be felt */
const Every = 500;

const PassNames: [RegExp, string][] = [[/Outdoor/, '街景'], [/Shadow/, '影子'], [/GTAO/, '暗角'], [/Bloom/, '光暈']];

function getPassName({renderTarget}: any): string {
	if (!renderTarget) {
		return '合成到螢幕';
	}

	// Without effects (phones, the lowest quality) the town is drawn into the nameless picture of three.js itself, the hands after it (#598)
	if (renderTarget.isPostProcessingRenderTarget) {
		return '街景（直接畫）、手、車內';
	}

	const name = renderTarget.texture?.name || renderTarget.depthTexture?.name || '';

	return PassNames.find(([pattern]) => pattern.test(name))?.[1] ?? '光束、反彈光和其他';
}

/** Now and then, how long the graphics card takes for a frame. Many browsers do not tell: then it stops asking */
export default class GpuClock {
	private readonly timer: {begin(): void; end(): Promise<{delta: number} | null>};
	private askedAt: number = 0;
	private isWaiting: boolean = false;
	private isOff: boolean = false;
	/** During a measured frame */
	private isTiming: boolean = false;

	public constructor(renderer: any) {
		this.timer = new THREE.GPUTimer(renderer);
		this.splitPasses(renderer.backend);
	}

	/**
	 * Each pass of a measured frame also gets a clock of its own: is it the shadows, the town or an effect?
	 * three.js asks for the time stamps of a pass in this one place; when that changes there is only the whole frame, as before
	 */
	private splitPasses(backend: any): void {
		if (!backend.isWebGPUBackend || typeof backend.initTimestampQuery !== 'function') {
			return;
		}

		const init = backend.initTimestampQuery;

		backend.initTimestampQuery = (context: any, descriptor: any): void => {
			const pass = this.isTiming ? backend.beginTimer() : null;

			init.call(backend, context, descriptor);

			if (pass) {
				backend.endTimer(pass).then((result: {delta: number} | null) => {
					if (result?.delta > 0) {
						timing.gpuPart(getPassName(context), result.delta);
					}
				}).catch(() => { /* the whole frame is still measured */ });
			}
		};
	}

	public around(now: number, draw: () => void): void {
		if (this.isOff || this.isWaiting || now - this.askedAt < Every) {
			draw();

			return;
		}

		this.askedAt = now;

		try {
			this.timer.begin();
			this.isTiming = true;
		} catch (e) {
			this.isOff = true;
			draw();

			return;
		}

		try {
			draw();
		} finally {
			this.isTiming = false;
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
