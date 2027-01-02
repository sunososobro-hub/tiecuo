// The people who ride the moving scooters: neighbours from the same factory as the ones on foot, sat down and with a helmet on (#260)
import '../../../../partmoor/actions/stills.js';
import {closeHands, getMotorcyclePose, getRidingPose, Motorcycle, RidingPose} from "./riderPose";
import {loadPeopleFiles} from "../people/PeopleLoader";
import {GLBGeometry} from "~/app/objects/models/parseGLB";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import {linearToSRGB} from "~/app/objects/models/ModelPalette";
import simplify, {PlainMesh} from "~/app/objects/models/simplify";
import ModelLibrary from "~/app/world/ModelLibrary";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";

type Vec = [number, number, number];

/** Seeds of the people factory, and the paint of each one's helmet, linear RGB. The walkers are 0 to 15 */
export const Riders: {seed: number; helmet: Vec}[] = [
	{seed: 20, helmet: [0.75, 0.75, 0.72]}, {seed: 21, helmet: [0.03, 0.03, 0.035]},
	{seed: 41, helmet: [0.55, 0.04, 0.03]}, {seed: 23, helmet: [0.02, 0.11, 0.35]},
	{seed: 24, helmet: [0.75, 0.35, 0.42]}, {seed: 25, helmet: [0.27, 0.29, 0.31]},
	{seed: 26, helmet: [0.72, 0.45, 0.03]}, {seed: 57, helmet: [0.05, 0.25, 0.14]}
];

/** On the people's picture: plain cloth, nearly white. Everything of one color points here */
const White: [number, number] = [1856 / 2048, 640 / 1024];
const WhiteBrightness = 0.9;
/** Where the picture has strands of hair */
const isHair = (u: number, v: number): boolean => u > 0.75 && v < 0.5;

/** The rim is this far under the top of the head, and the helmet leans back: the eyes stay free */
const Helmet = {rim: 0.099, back: 0, tilt: -0.16, size: 0.96, inside: 0.112, height: 0.13};
/** The size of what the far copy leaves out, metres */
const FarCell = 0.075;
const Bounds = new AABB3D(new Vec3(-1, 0, -1), new Vec3(1, 2, 1));

interface HelmetPlace {
	to: (point: Vec) => Vec;
	from: (point: Vec) => Vec;
	turn: (direction: Vec) => Vec;
}

/** The helmet's place on a resting head */
function getHelmetPlace({mesh, bones}: PartmoorPerson): HelmetPlace {
	const head = bones.findIndex(bone => bone.name === 'Head');
	let top = -Infinity;
	let back = Infinity;

	for (let v = 0; v < mesh.position.length / 3; v++) {
		if (mesh.joints[v * 4] === head && mesh.weights[v * 4] > 200 && !isHair(mesh.uv[v * 2], mesh.uv[v * 2 + 1])) {
			top = Math.max(top, mesh.position[v * 3 + 1]);
			back = Math.min(back, mesh.position[v * 3 + 2]);
		}
	}

	const [y, z] = [top - Helmet.rim, back - Helmet.back + 0.12 * Helmet.size];
	const [cos, sin] = [Math.cos(Helmet.tilt), Math.sin(Helmet.tilt)];
	const turn = ([nx, ny, nz]: Vec): Vec => [nx, ny * cos - nz * sin, ny * sin + nz * cos];

	return {
		turn,
		to: (p): Vec => {
			const [px, py, pz] = turn(<Vec>p.map(x => x * Helmet.size));

			return [px, py + y, pz + z];
		},
		from: ([px, py, pz]): Vec => <Vec>[
			px, (py - y) * cos + (pz - z) * sin, -(py - y) * sin + (pz - z) * cos
		].map(x => x / Helmet.size)
	};
}

/** Nothing of the head comes through the helmet: what is above the rim is pressed in, and hair nobody can see is left out */
function pressHead(person: PartmoorPerson, position: Float32Array, from: (p: Vec) => Vec, to: (p: Vec) => Vec): Uint32Array {
	const {uv, indices, joints, weights} = person.mesh;
	const head = person.bones.findIndex(bone => bone.name === 'Head');
	const under = new Uint8Array(uv.length / 2);

	for (let v = 0; v < under.length; v++) {
		const hair = isHair(uv[v * 2], uv[v * 2 + 1]);

		if (!hair && !(joints[v * 4] === head && weights[v * 4] > 200)) {
			continue;
		}

		const [x, y, z] = from(<Vec><unknown>position.subarray(v * 3, v * 3 + 3));

		if (y < (hair ? -0.005 : 0.01)) {
			continue;
		}

		const room = Helmet.inside * Math.sqrt(Math.max(0, 1 - (y / Helmet.height) ** 2));
		const k = Math.min(1, room / (Math.hypot(x, z) || 1));
		position.set(to([x * k, Math.min(y, Helmet.height), z * k]), v * 3);
		under[v] = hair && y > 0.02 ? 1 : 0;
	}

	return indices.filter((_, i) => {
		const first = i - i % 3;

		return !(under[indices[first]] && under[indices[first + 1]] && under[indices[first + 2]]);
	});
}

/** One rider in the place of the scooter's own axes: draw it where the scooter is drawn. Another `pose` and `rest` for another vehicle */
export function buildRider(
	person: PartmoorPerson, helmet: GLBGeometry, paint: Vec, pose: RidingPose = getRidingPose(person), rest: Float32Array = closeHands(person)
): ModelSourceBuffers {
	const place = getHelmetPlace(person);
	const kept = pressHead(person, rest, place.from, place.to);
	const body = Partmoor.bakePose({...person, mesh: {...person.mesh, position: rest}}, pose.tracks);
	const position = Array.from(body.position, x => x * person.tall);
	const normal = Array.from(body.normal);
	const uv = Array.from(person.mesh.uv);
	const color = Array.from(person.mesh.color);
	const indices = Array.from(kept);
	const first = position.length / 3;

	for (let i = 0; i < helmet.position.length; i += 3) {
		const [r, g, b] = helmet.color.subarray(i, i + 3);
		const isShell = b > r * 2;
		// the shell is blue: its shading stays, the paint is replaced
		const shade = b / 0.352;

		position.push(...pose.head(place.to(<Vec><unknown>helmet.position.subarray(i, i + 3))));
		normal.push(...pose.headTurn(place.turn(<Vec><unknown>helmet.normal.subarray(i, i + 3))));
		uv.push(...White);
		color.push(...(isShell ? paint.map(x => x * shade) : [r, g, b])
			.map(x => linearToSRGB(Math.min(1, x)) / WhiteBrightness));
	}

	for (const index of helmet.indices) {
		indices.push(first + index);
	}

	return {
		position: new Float32Array(position),
		normal: new Float32Array(normal),
		uv: new Float32Array(uv),
		color: new Float32Array(color),
		indices: new Uint32Array(indices),
		boundingBox: Bounds
	};
}

/** What the picture shows at a point of it, 0 to 1 */
export type PictureReader = (u: number, v: number) => number[];

export function buildFarRider(rider: ModelSourceBuffers, read: PictureReader): ModelSourceBuffers {
	const {position, normal, uv, color, indices} = rider;
	const plain = color.slice();

	for (let v = 0; v < uv.length / 2; v++) {
		// strands are mostly holes: their own color is in the points
		const seen = isHair(uv[v * 2], uv[v * 2 + 1]) ? [0.6, 0.6, 0.6] : read(uv[v * 2], uv[v * 2 + 1]);
		seen.forEach((x, k) => plain[v * 3 + k] *= x / WhiteBrightness);
	}

	const far: PlainMesh = simplify({position, normal, color: plain, indices}, FarCell);
	const white = new Float32Array(far.position.length / 3 * 2);
	white.forEach((_, i) => white[i] = White[i % 2]);

	return {...far, uv: white, boundingBox: Bounds};
}

function createReader(picture: ImageBitmap): PictureReader {
	const canvas = document.createElement('canvas');
	// small enough that a pixel is the average of what is around it
	[canvas.width, canvas.height] = [256, 128];
	const context = canvas.getContext('2d');
	context.drawImage(picture, 0, 0, canvas.width, canvas.height);
	const {data} = context.getImageData(0, 0, canvas.width, canvas.height);

	return (u, v) => {
		const [x, y] = [Math.min(255, Math.floor(u * 256)), Math.min(127, Math.floor(v * 128))];

		return Array.from(data.subarray((y * 256 + x) * 4, (y * 256 + x) * 4 + 3), value => value / 255);
	};
}

export interface RiderModels {
	near: ModelSourceBuffers[];
	far: ModelSourceBuffers[];
	picture: ImageBitmap;
}

/** Who rides the motorcycles (#1335), of the list above: fewer, they are seldom seen. The first is the player seen from behind */
const Motorcyclists = [1, 5, 2];
export const MotorcyclistCount = Motorcyclists.length;

export interface MotorcyclistModels {
	near: ModelSourceBuffers[];
	far: ModelSourceBuffers[];
	/** Where the corners of the first one are in the steepest bend to the right and to the left */
	right: Float32Array;
	left: Float32Array;
	picture: ImageBitmap;
}

/** Made when the first motorcycle with somebody on it is near */
export async function loadMotorcyclists(): Promise<MotorcyclistModels> {
	const [{maker, picture}, helmet] = await Promise.all([loadPeopleFiles(), ModelLibrary.loadModel('helmet')]);
	const read = createReader(picture);
	const build = (seed: number, level: number, paint: Vec, share: number): ModelSourceBuffers => {
		const person = maker.make(seed, {level});

		return buildRider(person, helmet, paint, getMotorcyclePose(person, share), closeHands(person, Motorcycle));
	};
	const pause = (): Promise<void> => new Promise(resolve => setTimeout(resolve));
	const models: MotorcyclistModels = {near: [], far: [], right: null, left: null, picture};

	for (const {seed, helmet: paint} of Motorcyclists.map(i => Riders[i])) {
		models.near.push(build(seed, 1, paint, 0));
		await pause();

		if (!models.right) {
			models.right = build(seed, 1, paint, 1).position;
			await pause();
			models.left = build(seed, 1, paint, -1).position;
			await pause();
		}

		models.far.push(buildFarRider(build(seed, 2, paint, 0), read));
		await pause();
	}

	return models;
}

/** Like all people they come only from the model library */
export default async function loadRiders(): Promise<RiderModels> {
	const [{maker, picture}, helmet] = await Promise.all([loadPeopleFiles(), ModelLibrary.loadModel('helmet')]);
	const read = createReader(picture);
	const riders: RiderModels = {near: [], far: [], picture};

	for (const {seed, helmet: paint} of Riders) {
		riders.near.push(buildRider(maker.make(seed, {level: 1}), helmet, paint));
		riders.far.push(buildFarRider(buildRider(maker.make(seed, {level: 2}), helmet, paint), read));
		// one person per turn, so the picture keeps moving
		await new Promise(resolve => setTimeout(resolve));
	}

	return riders;
}
