import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import {renderGroup, texture, uniform, vec2, vec3} from 'three/tsl';
import Config from "~/app/Config";
import {isPhone} from "~/app/three/engineChoice";
import {getRainDamp, getRegionTone, getSeenLight, getShoreDamp, ToneFacts, ToneKind, ToneKinds, Tones, ToneSettings} from "~/lib/game/groundTones";
import MathUtils from "~/lib/math/MathUtils";
import {onMapmoor} from "~/lib/mapmoor";
import {readSeaCells} from "~/lib/scenery/sea";

/** Pixels along a side, and Mercator meters from one to the next: some 3.7 km across */
const Side = 64;
const Step = 64;
/** So many pixels away from the middle it is made anew around the camera. A place keeps its value: pixels lie at multiples of `Step` */
const MostAway = 8;
/** What a byte of 128 stands for is 1, exactly: where nothing is said no color changes */
const One = 128;
/** Of `warm`: how much red and blue change */
const Warmth = 0.15;
/** One step is some milliseconds on a phone */
const RowsPerStep = 2;
/** Milliseconds between two looks at new tiles */
const LookEvery = 1000;

interface SeaTile {
	position: {x: number; z: number};
	sea: Uint8Array | null;
}

export interface ToneNodes {
	/** Multiplies a color in sRGB */
	color: any;
	/** Multiplies how damp a wall is */
	damp: any;
	/** Multiplies the color of ground in a harbour that lies open to the sky */
	seen: any;
}

const toByte = (value: number): number => MathUtils.clamp(Math.round(value * One), 0, 255);

/** One picture of `Side` x `Side` for each kind, rows to the north: light, warm, damp, and how light the harbour there is seen from above */
export function* paintTones(
	settings: ToneSettings, facts: ToneFacts, corner: {x: number; z: number}, tiles: Iterable<SeaTile>, tileSize: number
): Generator<void, Uint8Array> {
	const data = new Uint8Array(Side * Side * 4 * ToneKinds.length);
	const shore = settings.shore.on ? getShoreDistances(corner, tiles, tileSize) : null;
	const toPlace = (row: number, column: number): {lat: number; lon: number} => MathUtils.meters2degrees(corner.x + row * Step, corner.z + column * Step);
	// rain changes over kilometers
	const ends = [0, Side - 1].map(row => [0, Side - 1].map(column => {
		const {lat, lon} = toPlace(row, column);

		return getRainDamp(settings, facts, lat, lon);
	}));

	for (let row = 0; row < Side; row++) {
		for (let column = 0; column < Side; column++) {
			const {lat, lon} = toPlace(row, column);
			const [u, v] = [row / (Side - 1), column / (Side - 1)];
			const rain = (ends[0][0] * (1 - v) + ends[0][1] * v) * (1 - u) + (ends[1][0] * (1 - v) + ends[1][1] * v) * u;
			const damp = rain * (shore ? getShoreDamp(settings, shore[row * Side + column] * Math.cos(lat * Math.PI / 180)) : 1);
			const seen = toByte(getSeenLight(settings, facts, lat, lon));

			ToneKinds.forEach((kind, layer) => {
				const tone = getRegionTone(settings.regions, kind, lat, lon);

				data.set([toByte(tone.light), toByte(1 + tone.warm), toByte(tone.damp * damp), seen], (layer * Side * Side + row * Side + column) * 4);
			});
		}

		if (row % RowsPerStep === RowsPerStep - 1) {
			yield;
		}
	}

	return data;
}

/** Mercator meters from every pixel to the nearest one in the sea; Infinity without any */
function getShoreDistances(corner: {x: number; z: number}, tiles: Iterable<SeaTile>, tileSize: number): Float32Array {
	const distances = new Float32Array(Side * Side).fill(Infinity);

	for (const {position, sea} of tiles) {
		if (!sea) {
			continue;
		}

		for (let row = Math.max(0, Math.ceil((position.x - corner.x) / Step)); row < Side && corner.x + row * Step < position.x + tileSize; row++) {
			for (let column = Math.max(0, Math.ceil((position.z - corner.z) / Step)); column < Side && corner.z + column * Step < position.z + tileSize; column++) {
				if (readSeaCells(sea, corner.x + row * Step - position.x, corner.z + column * Step - position.z, tileSize)) {
					distances[row * Side + column] = 0;
				}
			}
		}
	}

	// there and back
	for (const sign of [1, -1]) {
		for (let i = 0; i < Side * Side; i++) {
			const at = sign > 0 ? i : Side * Side - 1 - i;
			const [row, column] = [Math.floor(at / Side), at % Side];

			for (const [r, c, far] of [[0, -1, 1], [-1, 0, 1], [-1, -1, Math.SQRT2], [-1, 1, Math.SQRT2]]) {
				const [nearRow, nearColumn] = [row + r * sign, column + c * sign];

				if (nearRow >= 0 && nearRow < Side && nearColumn >= 0 && nearColumn < Side) {
					distances[at] = Math.min(distances[at], distances[nearRow * Side + nearColumn] + far * Step);
				}
			}
		}
	}

	return distances;
}

/**
 * The tone of the ground around the camera, for the shaders (#1395): a small picture that is the same for every region, so that no region has a shader
 * of its own and nothing ends at a line. Made anew when the camera has gone on, or when more of the sea is known
 */
export default class GroundTones {
	private readonly picture: any;
	/** South-west pixel from the pivot */
	private readonly corner: any = uniform(new THREE.Vector2()).setGroup(renderGroup);
	private readonly tiles: Set<SeaTile> = new Set();
	/** What the picture shows now: Mercator meters */
	private readonly shown = {x: 0, z: 0};
	private middle: {x: number; z: number} = null;
	private facts: ToneFacts = null;
	private isNew: boolean = false;
	private lastLook: number = -Infinity;

	public constructor(private readonly work: PartmoorBudget, public readonly settings: ToneSettings = Tones) {
		if (!settings.on) {
			return;
		}

		this.picture = new THREE.DataArrayTexture(new Uint8Array(Side * Side * 4 * ToneKinds.length).fill(One), Side, Side, ToneKinds.length);
		this.picture.format = THREE.RGBAFormat;
		this.picture.minFilter = this.picture.magFilter = THREE.LinearFilter;
		this.picture.needsUpdate = true;
		onMapmoor(api => this.facts = api);
	}

	public add(tile: SeaTile): void {
		if (tile.sea) {
			this.tiles.add(tile);
			this.isNew = true;
		}
	}

	public remove(tile: SeaTile): void {
		this.tiles.delete(tile);
	}

	/** Mercator meters */
	public update(camera: {x: number; z: number}, pivot: {x: number; y: number}, now: number): void {
		if (!this.settings.on) {
			return;
		}

		this.corner.value.set(this.shown.x - pivot.x, this.shown.z - pivot.y);

		const isFar = !this.middle || Math.max(Math.abs(camera.x - this.middle.x), Math.abs(camera.z - this.middle.z)) > MostAway * Step;

		if (!this.facts || !(isFar || (this.isNew && now - this.lastLook > LookEvery))) {
			return;
		}

		this.lastLook = now;
		this.isNew = false;
		this.middle = {x: camera.x, z: camera.z};

		const corner = {x: (Math.round(camera.x / Step) - Side / 2) * Step, z: (Math.round(camera.z / Step) - Side / 2) * Step};
		const {settings, facts, tiles, work} = this;
		const show = (data: Uint8Array): void => {
			Object.assign(this.shown, corner);
			this.picture.image.data.set(data);
			this.picture.needsUpdate = true;
		};

		work.add(function* () {
			show(yield* paintTones(settings, facts, corner, tiles, Config.TileSize));
		}, {order: 0, key: 'tones'});
	}

	/** TSL, inside `Fn`. Null when it is switched off. place: x, z from the pivot */
	public read(kind: ToneKind, place: any): ToneNodes | null {
		if (!this.settings.on) {
			return null;
		}

		// columns to the east, rows to the north
		const at = vec2(place.y.sub(this.corner.y), place.x.sub(this.corner.x)).div(Step).add(0.5).div(Side);
		const pixel = texture(this.picture, at).depth(ToneKinds.indexOf(kind)).level(0).mul(255 / One).toVar();
		const warm = pixel.y.sub(1).mul(Warmth);

		return {color: vec3(warm.add(1), 1, warm.oneMinus()).mul(pixel.x), damp: pixel.z, seen: pixel.w};
	}

	/** What partmoor's `concreteWall` is told of how damp a wall is; nothing when that is off. `pick`: of a wall against the sea or of a quay, by a node */
	public getDamp(tone: ToneNodes | null, pick: (name: 'damp' | 'strength' | 'light') => any, facing: any): {place: object; look: object; light: any} {
		return tone && this.settings.walls.on ? {
			place: {damp: tone.damp.mul(pick('damp')).clamp(0, 1), facing}, look: {patina: pick('strength'), sunSide: this.settings.walls.sunSide},
			light: pick('light')
		} : {place: {}, look: {}, light: 1};
	}

	/**
	 * Concrete that is drawn elsewhere: what its color is multiplied with. Null where there is nothing to do.
	 * @param at meters along the wall and up, pixel: meters, facing: out of the wall, below: meters down from its upper edge, where that is known
	 */
	public ageWall(kind: 'retaining' | 'ditch', place: any, {at, pixel, facing, below}: {at: any; pixel: any; facing: any; below?: any}): any {
		const wall = this.settings.walls[kind];
		const tone = this.settings.walls.on && wall.strength > 0 ? this.read('concrete', place) : null;

		if (!tone) {
			return null;
		}

		const damp = this.getDamp(tone, name => wall[name], facing);
		const {color} = Partmoor.concreteNodes(TSL, Partmoor.groundNodes(TSL)).concreteWall({at, pixel, below, ...damp.place}, {
			quality: isPhone() ? 'low' : 'high', tone: 0, streak: 0, moss: 0, form: 0, ...damp.look
		});

		return color.mul(tone.color).mul(damp.light);
	}
}
