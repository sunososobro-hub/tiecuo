// How the furniture one hides in opens (#815): which parts of the model move and where to, and where the one inside is.
// The moves and the cloth are those of 壞生蠔 (zero-passenger, `LIDS` and `fold`), whose furniture models these are.
// Pure numbers on arrays: metres of the model, x right, y up, +z its front
// 自己寫 lids：partmoor 沒有掀布開門的零件；壞生蠔是逐格轉 three.js 的物件，這裡是成批畫的家具、先烤好每一格
import type {SpotKind} from "./hiding";

/** A cloth hanging `R` from the middle and `H` high is turned up, along the angles `window` wide */
export interface Cloth {
	H: number;
	R: number;
	window: [number, number];
	/** Hangs all round, not along one side */
	round?: boolean;
	/** Only the side nearer to whoever searches, and only up to the edge of a bed */
	isLow?: boolean;
	isSided?: boolean;
	middle?: number;
}

export interface Move {
	/** Turns round the pivot of its node: round the upright axis, or round the one along x; radians */
	swing?: number;
	tip?: number;
	slide?: [number, number, number];
	/** Pushed together towards this x, to so much of its width */
	squeeze?: [number, number];
	cloth?: Cloth;
}

export interface Lid {
	/** A second model standing in the same place, that only hides the one inside */
	extra?: string;
	/** By the name of the node of the model */
	moves: Record<string, Move>;
	/** Where the one inside is, and how */
	man: [number, number, number];
	pose: 'hide' | 'kneel' | 'press' | 'lie';
	size?: number;
	/** So much lower while it is still shut */
	rise?: number;
	/** So far towards the side that is turned up, where one can be seen */
	aside?: number;
}

const cloth = (H: number, R: number, more: Partial<Cloth> = {}): Move => ({cloth: {H, R, window: [0.62, 0.95], ...more}});
const bedSheet = cloth(0.35, 0.742, {isSided: true, isLow: true, window: [0.42, 0.92], middle: 0.24});

export const Lids: Record<SpotKind, Lid> = {
	// only the feet stick out until the sheet is up
	bed: {extra: 'bed_skirt', moves: {cloth_L: bedSheet, cloth_R: bedSheet}, man: [0, 0, 1.45], pose: 'lie', aside: 0.45},
	wardrobe: {moves: {door_L: {swing: -1.95}, door_R: {swing: 1.95}}, man: [0, 0.17, -0.04], pose: 'hide'},
	table: {moves: {cloth: cloth(0.766, 0.72, {round: true, window: [0.5, 1.02]})}, man: [0, 0, -0.1], pose: 'kneel'},
	buffet: {moves: {cloth: cloth(0.885, 0.5)}, man: [0, 0, -0.12], pose: 'kneel'},
	shower: {moves: {curtain: {squeeze: [0.56, 0.22]}}, man: [-0.12, 0.11, -0.12], pose: 'press'},
	cupboard: {moves: {door_0: {slide: [0.64, 0, 0]}}, man: [-0.33, 0.16, -0.12], pose: 'kneel', size: 0.84},
	locker: {moves: {door_1: {swing: 1.95}}, man: [0, 0.15, -0.03], pose: 'press', size: 0.93},
	cage: {
		moves: {gate: {swing: -1.9}, sheets: {slide: [0, 0.62, -0.3], tip: -0.9}},
		man: [0.26, 0.45, 0.02], pose: 'hide', size: 0.84, rise: -0.25
	},
	cart: {moves: {sheets: {slide: [0, 0.35, -0.5], tip: -1.15}}, man: [0, 0.48, -0.08], pose: 'hide', rise: -0.4},
	trunk: {moves: {lid: {tip: -1.75}}, man: [0, 0.34, -0.08], pose: 'hide', size: 0.86, rise: -0.42},
	rack: {moves: {costumes: {squeeze: [-0.64, 0.34]}}, man: [0.22, 0, -0.08], pose: 'press'}
};

/** Seconds the opening takes before one knows */
export const OpenTime = 0.65;

/** How far open after so many seconds, 0 to 1 */
export function openness(seconds: number): number {
	const t = Math.max(0, Math.min(1, (seconds - 0.08) / 0.48));

	return t * t * (3 - 2 * t);
}

const ease = (a: number, b: number, x: number): number => {
	const t = Math.max(0, Math.min(1, (x - a) / (b - a)));

	return t * t * (3 - 2 * t);
};

/** Every point of the cloth goes along an arc up and out, as far as it hangs below the top */
function fold(position: Float32Array, normal: Float32Array, k: number, c: Cloth, side: number): void {
	const {H, R, window, round, isSided, isLow, middle = 0} = c;

	for (let i = 0; i < position.length; i += 3) {
		const x = position[i], y = position[i + 1], z = position[i + 2], s = H - y;
		let ux = isSided ? side : 0, uz = isSided ? 0 : 1, off: number, w: number;

		if (round) {
			const r = Math.hypot(x, z) || 1;
			ux = x / r;
			uz = z / r;
			off = r - R;
			w = 1 - ease(window[0], window[1], Math.abs(Math.atan2(x, z)));
		} else {
			off = x * ux + z * uz - R;
			w = 1 - ease(window[0], window[1], Math.abs((isSided ? z : x) - middle));
		}

		const g = k * w;

		if (s <= 0 || !g) {
			continue;
		}

		const angle = (t: number): number => g * (isLow ? 1.6 * ease(0, 0.05, t) + 0.85 * ease(0.1, 0.2, t) : 3.35 * ease(0, 0.24, t));
		let o = 0, h = 0;
		const steps = 10, d = s / steps;

		for (let j = 0; j < steps; j++) {
			const t = angle((j + 0.5) * d);
			o += Math.sin(t) * d;
			h -= Math.cos(t) * d;
		}

		if (!isLow) {
			o *= 1 - 2.6 * w * (1 - w);
		}

		const t = angle(s), cs = Math.cos(t), sn = Math.sin(t), out = R + o + off * cs;
		const [nx, ny, nz] = [normal[i], normal[i + 1], normal[i + 2]];
		const nr = nx * ux + nz * uz, tx = nx - nr * ux, tz = nz - nr * uz, nn = nr * cs - ny * sn;
		position[i] = ux * out + (uz && !round ? x : 0);
		position[i + 1] = H + h + off * sn;
		position[i + 2] = uz * out + (ux && !round ? z : 0);
		normal[i] = ux * nn + tx;
		normal[i + 1] = nr * sn + ny * cs;
		normal[i + 2] = uz * nn + tz;
	}
}

/**
 * One moving part `k` of the way open: new positions and normals.
 * @param pivot where its node sits in the model
 * @param side -1 or 1: which side of a bed is turned up, by the sign of x
 */
export function openPart(
	node: string, move: Move, k: number, position: Float32Array, normal: Float32Array, pivot: number[], side: number = 1
): {position: Float32Array; normal: Float32Array} {
	const p = position.slice(), n = normal.slice();

	if (k <= 0) {
		return {position: p, normal: n};
	}

	const {swing, tip, slide, squeeze, cloth: hanging} = move;

	if (hanging) {
		// cloth_L hangs on the side of -x
		if (!hanging.isSided || (node === 'cloth_L' ? -1 : 1) === side) {
			fold(p, n, k, hanging, side);
		}

		return {position: p, normal: n};
	}

	// a point, or with no pivot a direction
	const turn = (a: Float32Array, i: number, [px, py, pz]: number[]): void => {
		const x = a[i] - px, y = a[i + 1] - py, z = a[i + 2] - pz;

		if (swing) {
			const c = Math.cos(swing * k), s = Math.sin(swing * k);
			a[i] = px + x * c + z * s;
			a[i + 2] = pz - x * s + z * c;
		} else if (tip) {
			const c = Math.cos(tip * k), s = Math.sin(tip * k);
			a[i + 1] = py + y * c - z * s;
			a[i + 2] = pz + y * s + z * c;
		}
	};

	for (let i = 0; i < p.length; i += 3) {
		turn(p, i, pivot);
		turn(n, i, [0, 0, 0]);

		if (slide) {
			p[i] += slide[0] * k;
			p[i + 1] += slide[1] * k;
			p[i + 2] += slide[2] * k;
		}

		if (squeeze) {
			p[i] = squeeze[0] + (p[i] - squeeze[0]) * (1 - (1 - squeeze[1]) * k);
		}
	}

	return {position: p, normal: n};
}
