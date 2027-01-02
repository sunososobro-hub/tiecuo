import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import evaluateParts from "~/app/partmoorEvaluate";
import {fetchPart} from "~/app/partmoorRelease";
import type {ThreeContext} from "~/app/three/parts";
import {getStruckFaces, HardFace, HardKind} from "~/lib/scenery/hardShore";
import {SeaConfig} from "~/lib/scenery/seaState";

// Water that flies up where the waves of surf.ts strike a quay, tetrapods, rock or a wall against the sea (#1400): partmoor's `seaspray`, loaded with the
// first of them. Where they are: lib/scenery/hardShore.ts. Here it only gets them, the wind and the light

/** How near a strike lies to the face it is told of, map units */
const Near = 3;
/** So much the way of the waves changes before it is looked at anew what they strike: a cosine */
const SameWay = 0.95;

const getMean = (color: number[]): number => color.reduce((sum, v) => sum + v, 0) / color.length;

export interface ShoreSpray {
	/** What is there now, map units */
	place(faces: HardFace[]): void;
	/** `way`: where the waves go, x and z, one long */
	follow(way: readonly number[]): void;
	light(sun: number[], sunColor: number[], skyColor: number[]): void;
	/** As a weather report has it */
	blow(wind: PartmoorSeaState): void;
	setOrigin(x: number, z: number): void;
	/** After the surf */
	update(seconds: number, isSeen: boolean): void;
	/** Since the last time, map units from the pivot */
	takeHits(): {x: number; z: number; loud: number; on: HardKind}[];
	/** Whether a place, map units from the pivot, lies at something that is struck: it is told by `takeHits` then, and not by the surf */
	isAt(x: number, z: number): boolean;
}

export default function createShoreSpray(context: ThreeContext, surf: PartmoorSurf, order: number): ShoreSpray {
	const {camera, pivot, renderer} = context;
	const {look, kinds} = SeaConfig.spray;
	let spray: PartmoorSeaSpray = null;
	let faces: HardFace[] = [];
	let origin: [number, number] = [pivot.x, pivot.y];
	let isLoading = false;
	let isPlaced = false;
	let way: readonly number[] = [0, 0];

	const getFace = (x: number, z: number, reach: number): HardFace | null => {
		let [nearest, least]: [HardFace, number] = [null, reach];

		for (const face of faces) {
			const away = Math.hypot((face.ax + face.bx) / 2 - x - pivot.x, (face.az + face.bz) / 2 - z - pivot.y);

			if (away < least) {
				[nearest, least] = [face, away];
			}
		}

		return nearest;
	};

	const load = async (): Promise<void> => {
		isLoading = true;

		try {
			const {partmoorSource} = globalThis as {partmoorSource?: string};
			const {createSeaSpray} = await fetchPart('seaspray', partmoorSource, fetch.bind(globalThis), evaluateParts) as unknown as Pick<typeof Partmoor, 'createSeaSpray'>;

			spray = createSeaSpray(THREE, TSL, {renderer, surf, north: [1, 0], ...look});
			spray.object.traverse((part: any) => {
				// after the water
				part.renderOrder = order + 1;

				if (part.material) {
					part.material.blending = THREE.CustomBlending;
				}
			});
			context.scene.add(spray.object);
		} catch (e) {
			// the waves come ashore without it, and it is not asked again
			console.warn('No water flies up at the shore', e);
		}
	};

	return {
		place(next): void {
			faces = next;
			isPlaced = false;

			if (faces.length > 0 && !isLoading) {
				load();
			}
		},

		follow(next): void {
			if (next[0] * way[0] + next[1] * way[1] < SameWay) {
				way = [...next];
				isPlaced = false;
			}
		},

		light(sun, sunColor, skyColor): void {
			spray?.set({sun, sunColor: sunColor.map(v => (v + (getMean(sunColor) - v) * kinds.white) * kinds.sun), skyColor: skyColor.map(v => v * kinds.sky)});
		},

		blow({windSpeed, windFrom}): void {
			spray?.set({windSpeed, windFrom});
		},

		setOrigin(x, z): void {
			origin = [x, z];
			spray?.setOrigin(x, z);
		},

		update(seconds, isSeen): void {
			if (!spray) {
				return;
			}

			spray.object.visible = isSeen;

			if (!isSeen) {
				return;
			}

			if (!isPlaced) {
				isPlaced = true;
				spray.setOrigin(...origin);
				spray.place({
					walls: getStruckFaces(faces, way).map(({ax, az, bx, bz, kind, top}) => ({
						line: [[ax - origin[0], az - origin[1]], [bx - origin[0], bz - origin[1]]], top, ...kinds[kind]
					}))
				});
			}

			// its alpha as that of the water, see surf.ts
			spray.object.traverse(({material}: any) => {
				if (material) {
					material.blendSrcAlpha = context.hasFinish ? THREE.ZeroFactor : THREE.OneFactor;
				}
			});
			spray.update(seconds, camera);
		},

		takeHits: () => (spray?.takeHits() ?? []).map(({x, z, loud}) => ({x, z, loud, on: getFace(x, z, Infinity)?.kind ?? 'wall'})),
		isAt: (x, z) => spray !== null && getFace(x, z, Near) !== null
	};
}
