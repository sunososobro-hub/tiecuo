import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB, {GLBGeometry, GLBPart} from "~/app/objects/models/parseGLB";
import {CarLevel} from "~/app/world/street/carModels";

// The motorcycle of the library (#1335), in the pieces that move by themselves

const File = 'styles/modern/realistic/vehicles/sportbike';
const Endings = ['', '_mid', '_far'];

type Point = [number, number, number];
export type BikePiece = 'body' | 'handlebar' | 'wheel_front' | 'wheel_rear';
export const BikePieces: BikePiece[] = ['body', 'handlebar', 'wheel_front', 'wheel_rear'];

/** Its lamps are called otherwise than those of the cars */
const Lamps: Record<string, string> = {LampHead: 'Headlight', LampTail: 'Taillight'};

export interface MotorcycleModel {
	/** Each around its own origin; only `body`, with all of it, where nothing of it can be seen to move */
	pieces: Map<BikePiece, GLBGeometry>;
	/** Where those origins are */
	pivots: Map<BikePiece, Point>;
	/** The line the handlebar turns about: a point of it, and the way it goes, upwards */
	steering: {at: Point; axis: Point};
}

/** The corners of some parts alone, around another origin */
export function takeParts(model: GLBGeometry, parts: GLBPart[], [x, y, z]: Point): GLBGeometry {
	const places: Map<number, number> = new Map();
	const indices: number[] = [];
	const kept = parts.map(part => {
		const start = indices.length;

		for (let i = part.start; i < part.start + part.count; i++) {
			const corner = model.indices[i];

			if (!places.has(corner)) {
				places.set(corner, places.size);
			}

			indices.push(places.get(corner));
		}

		return {...part, start, material: {...part.material, name: Lamps[part.material.name] ?? part.material.name}};
	});
	const take = (from: Float32Array, size: number): Float32Array => {
		const out = new Float32Array(places.size * size);

		for (const [corner, to] of places) {
			for (let k = 0; k < size; k++) {
				out[to * size + k] = from[corner * size + k];
			}
		}

		return out;
	};
	const position = take(model.position, 3);

	for (let i = 0; i < position.length; i += 3) {
		position[i] -= x;
		position[i + 1] -= y;
		position[i + 2] -= z;
	}

	return {
		position, normal: take(model.normal, 3), uv: take(model.uv, 2), color: take(model.color, 3),
		indices: new Uint32Array(indices), tint: new Uint8Array(places.size), parts: kept
	};
}

export function takeApart(model: GLBGeometry, level: CarLevel): MotorcycleModel {
	const [top, bottom] = model.sockets.steer_axis as Point[];
	const size = Math.hypot(...top.map((value, k) => value - bottom[k]));
	const pivots: MotorcycleModel['pivots'] = new Map();
	const pieces: MotorcycleModel['pieces'] = new Map();

	for (const piece of BikePieces) {
		const own = model.parts.filter(({node}) => level === CarLevel.Far ? piece === 'body' :
			piece === 'body' ? !BikePieces.slice(1).includes(node as BikePiece) : node === piece);

		if (own.length > 0) {
			const pivot: Point = piece === 'body' ? [0, 0, 0] : own[0].pivot as Point;

			pivots.set(piece, pivot);
			pieces.set(piece, takeParts(model, own, pivot));
		}
	}

	return {pieces, pivots, steering: {at: top, axis: top.map((value, k) => (value - bottom[k]) / size) as Point}};
}

/** Only the far version has a copy in the game, for when the library cannot be reached, as the cars */
export default async function loadMotorcycle(level: CarLevel): Promise<MotorcycleModel> {
	return takeApart(parseGLB(await ModelLibrary.loadRemote(`${File}${Endings[level]}.glb`, level !== CarLevel.Far)), level);
}
