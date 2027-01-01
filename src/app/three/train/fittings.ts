import * as THREE from 'three/webgpu';
import ModelLibrary from "~/app/world/ModelLibrary";
import openPicture from "~/app/world/openPicture";
import parseGLB, {GLBGeometry, GLBPart} from "~/app/objects/models/parseGLB";
import {device, Limits} from "~/app/device";
import {getStationFrames, slideGates, Stand, standFittings, StationFrame} from "~/lib/scenery/trainStations";
import type {LineData, TrainSettings} from "~/lib/scenery/train";
import type TrainLine from "~/app/world/train/TrainLine";

// What stands in the stations of the scenery train (#1328): gates, benches, boards, beams and windows, models of meshmoor. Where
// they stand is in lib/scenery/trainStations.ts. All of a station is a few meshes, whichever models it has: the painted parts
// with their colors in the vertices, the glass, the wood, and the words on the boards

/** Of each thing its model for the station one is in, and for those one sees from afar */
const Models: Record<Stand['what'], [near: string, far: string]> = {
	gate: ['styles/modern/realistic/fittings/platform_gate_mid.glb', 'styles/modern/realistic/fittings/platform_gate_far.glb'],
	bench: ['styles/modern/realistic/furniture/leisure/platform_bench_mid.glb', 'styles/modern/realistic/furniture/leisure/platform_bench_far.glb'],
	board: ['styles/modern/realistic/fittings/info_board_frame_mid.glb', 'styles/modern/realistic/fittings/info_board_frame_far.glb'],
	beam: ['styles/modern/realistic/interiors/structure/station_beam_red_mid.glb', 'styles/modern/realistic/interiors/structure/station_beam_red_far.glb'],
	window: ['styles/modern/realistic/fittings/window_octagon_mid.glb', 'styles/modern/realistic/fittings/window_octagon_far.glb']
};
/** Meters from the middle of a station: models are fetched, the finer ones drawn, and anything drawn at all */
const Fetch = 700;
const Fine = 140;
const Seen = 500;
/** Meters from its mark and m/s at which a train stands there */
const Mark = 0.5;
const Still = 0.05;

/** What a part is drawn with */
type Look = 'paint' | 'glass' | 'wood' | 'words';
/** Which way a wing slides */
type Wing = 'still' | 'left' | 'right';

const getLook = ({name, image}: GLBPart): Look => image ? 'wood' : name === 'Glass' ? 'glass' : name === 'InfoFace' ? 'words' : 'paint';

interface Batch {position: number[]; normal: number[]; color: number[]; uv: number[]; index: number[]}

/** Puts one part of a model where it stands, counted from the middle of the station */
function addPart(batch: Batch, {position, normal, color, uv, indices}: GLBGeometry, {start, count}: GLBPart, stand: Stand, frame: StationFrame): void {
	const {north, east, stretch} = stand;
	const made = new Map<number, number>();

	for (let i = start; i < start + count; i++) {
		const from = indices[i];

		if (!made.has(from)) {
			made.set(from, batch.position.length / 3);
			const [x, y, z] = [position[from * 3] * stretch, position[from * 3 + 1], position[from * 3 + 2]];
			const [nx, ny, nz] = [normal[from * 3] / stretch, normal[from * 3 + 1], normal[from * 3 + 2]];
			const long = Math.hypot(nx, ny, nz) || 1;

			// x of the model along its way, z to the right of it
			batch.position.push(stand.x - frame.x + north * x - east * z, stand.y + y, stand.z - frame.z + east * x + north * z);
			batch.normal.push((north * nx - east * nz) / long, ny / long, (east * nx + north * nz) / long);
			batch.color.push(color[from * 3], color[from * 3 + 1], color[from * 3 + 2]);
			batch.uv.push(uv[from * 2] ?? 0, uv[from * 2 + 1] ?? 0);
		}

		batch.index.push(made.get(from));
	}
}

function createMesh({position, normal, color, uv, index}: Batch, material: any): any {
	const geometry = new THREE.BufferGeometry();

	for (const [name, array, size] of [['position', position, 3], ['normal', normal, 3], ['color', color, 3], ['uv', uv, 2]] as const) {
		geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(array), size));
	}

	geometry.setIndex(index);

	return new THREE.Mesh(geometry, material);
}

/** The name of the station and of those beside it, as letters only */
function writeBoard(name: string, before: string | undefined, after: string | undefined, ends: string[]): any {
	const canvas = document.createElement('canvas');
	[canvas.width, canvas.height] = [512, 534];
	const pen = canvas.getContext('2d');
	const write = (words: string, size: number, x: number, y: number, align: CanvasTextAlign, color: string = '#22282d'): void => {
		pen.font = `600 ${size}px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif`;
		pen.textAlign = align;
		pen.fillStyle = color;
		pen.fillText(words, x, y, 460);
	};

	pen.fillStyle = '#e9ebe8';
	pen.fillRect(0, 0, canvas.width, canvas.height);
	write(name, 104, 256, 190, 'center');
	pen.fillStyle = '#8a9196';
	pen.fillRect(40, 250, 432, 4);

	if (after) {
		write(`往 ${ends[1]}`, 30, 40, 312, 'left', '#5b6268');
		write(`下一站　${after}`, 44, 40, 364, 'left');
	}

	if (before) {
		write(`往 ${ends[0]}`, 30, 40, 436, 'left', '#5b6268');
		write(`下一站　${before}`, 44, 40, 488, 'left');
	}

	const map = new THREE.CanvasTexture(canvas);
	map.flipY = false;
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 4;

	return new THREE.MeshStandardNodeMaterial({map, roughness: 0.5});
}

interface Built {
	/** One for each level: fine, far */
	levels: any[];
	wings: {mesh: any; way: number}[];
	frame: StationFrame;
	stands: Stand[];
	share: number;
}

export interface Fittings {
	/** `here` is the camera in meters of the line, `isDrawn` whether the walls round d meters along it are */
	update(here: {x: number; z: number}, isDrawn: (d: number) => boolean, seconds: number): void;
}

export default function createFittings(
	world: any, line: LineData, settings: TrainSettings, train: TrainLine, toMap: (x: number, z: number) => {x: number; z: number}, scale: number
): Fittings {
	const frames = getStationFrames(line);
	const ends = [frames[0].name, frames[frames.length - 1].name];
	const models = new Map<string, Promise<GLBGeometry>>();
	const stations = new Map<StationFrame, Built | null>();

	const paint = new THREE.MeshStandardNodeMaterial({vertexColors: true, roughness: 0.42});
	const glass = new THREE.MeshStandardNodeMaterial({
		vertexColors: true, roughness: 0.06, transparent: true, opacity: 0.36, depthWrite: false, side: THREE.DoubleSide
	});
	const wood = new THREE.MeshStandardNodeMaterial({vertexColors: true, roughness: 0.62});

	const load = (file: string): Promise<GLBGeometry> => {
		if (!models.has(file)) {
			models.set(file, ModelLibrary.loadRemote(file).then(parseGLB));
		}

		return models.get(file);
	};

	const build = async (frame: StationFrame): Promise<Built> => {
		const stands = standFittings(line.fittings, frame, settings.gates);
		const kinds = Array.from(new Set(stands.map(({what}) => what)));
		const loaded = await Promise.all(kinds.map(what => Promise.all(Models[what].map(load))));
		const at = toMap(frame.x, frame.z);
		const i = frames.indexOf(frame);
		const words = writeBoard(frame.name, frames[i - 1]?.name, frames[i + 1]?.name, ends);
		const looks = {paint, glass, wood, words};
		const wings: Built['wings'] = [];

		const planks = loaded.flatMap(pair => pair.flatMap(({parts}) => parts)).find(({image}) => image)?.image;

		if (planks && !wood.map) {
			const map = new THREE.Texture(await openPicture(
				new Blob([planks.bytes as BlobPart], {type: planks.type}), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'}, Limits[device].modelPicture
			));
			map.colorSpace = THREE.SRGBColorSpace;
			map.flipY = false;
			map.wrapS = map.wrapT = THREE.RepeatWrapping;
			map.needsUpdate = true;
			wood.map = map;
			wood.needsUpdate = true;
		}

		const levels = [0, 1].map(level => {
			const group = new THREE.Group();
			const batches = new Map<string, Batch>();

			for (const stand of stands) {
				const model = loaded[kinds.indexOf(stand.what)][level];

				for (const part of model.parts) {
					const wing: Wing = level === 0 && stand.isDoor ? part.node === 'gate_L' ? 'left' : part.node === 'gate_R' ? 'right' : 'still' : 'still';
					const key = `${getLook(part)} ${wing}`;

					if (!batches.has(key)) {
						batches.set(key, {position: [], normal: [], color: [], uv: [], index: []});
					}

					addPart(batches.get(key), model, part, stand, frame);
				}
			}

			for (const [key, batch] of batches) {
				const [look, wing] = key.split(' ') as [Look, Wing];
				const mesh = createMesh(batch, looks[look]);

				if (wing !== 'still') {
					wings.push({mesh, way: wing === 'left' ? -1 : 1});
				}

				group.add(mesh);
			}

			group.scale.setScalar(scale);
			group.position.set(at.x, 0, at.z);
			group.visible = false;
			world.add(group);

			return group;
		});

		return {levels, wings, frame, stands, share: 0};
	};

	return {
		update(here, isDrawn, seconds): void {
			for (const frame of frames) {
				const away = Math.hypot(frame.x - here.x, frame.z - here.z);

				if (away < Fetch && !stations.has(frame)) {
					stations.set(frame, null);
					build(frame).then(built => stations.set(frame, built)).catch(error => console.error('train station:', error));
				}

				const built = stations.get(frame);

				if (!built) {
					continue;
				}

				const isSeen = away < Seen && isDrawn(frame.distance);

				built.levels.forEach((group, level) => {
					group.visible = isSeen && (away < Fine) === (level === 0);
					// the line is level all along a station
					group.position.y = train.base(frame.distance) * scale;
				});

				if (built.wings.length) {
					// with the doors of the train, which shut before it goes (#1327)
					const isStanding = Math.abs(train.state.speed) < Still && Math.abs(train.middle - frame.distance) < Mark &&
						(train as {mayOpen?: boolean}).mayOpen !== false;
					const door = built.stands.find(({isDoor}) => isDoor);

					built.share = slideGates(built.share, isStanding, seconds, settings.gates);
					const off = built.share * built.share * (3 - 2 * built.share) * settings.gates.slide;

					for (const {mesh, way} of built.wings) {
						mesh.position.set(door.north * off * way, 0, door.east * off * way);
					}
				}
			}
		}
	};
}
