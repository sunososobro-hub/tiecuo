import {Lid, Lids, openPart} from "~/lib/game/lids";
import {Places, SpotKind} from "~/lib/game/hiding";
import type {FurniturePart} from "./loadFurniture";

// The furniture one hides in is drawn in two: what stands still, and what opens, baked into a few steps of opening (#815).
// Instances can only be moved and turned as a whole, so a door half open is a model of its own

/** Steps from shut to open */
export const Frames = 8;

/** By model: the furniture itself and the second one hung under it */
const ByModel: Map<string, Lid> = new Map();

for (const kind of Object.keys(Lids) as SpotKind[]) {
	ByModel.set(Lids[kind].extra ?? Places[kind].model, Lids[kind]);
}

export const extraOf: Map<string, string> = new Map(
	(Object.keys(Lids) as SpotKind[]).filter(kind => Lids[kind].extra).map(kind => [Places[kind].model, Lids[kind].extra])
);

/** A bed is turned up on one side or the other */
const sidesOf = (lid: Lid): number[] => Object.values(lid.moves).some(move => move.cloth?.isSided) ? [-1, 1] : [1];

export const hasLid = (model: string): boolean => ByModel.has(model);

/** What the opening parts of a model are listed as */
export const frameName = (model: string, frame: number, side: number): string => (
	`${model}@${frame}${sidesOf(ByModel.get(model)).includes(side) ? side : 1}`
);

/** Only the vertices that the part uses */
function cut({buffers, picture, node, pivot}: FurniturePart): FurniturePart {
	const places: Map<number, number> = new Map();
	const indices = buffers.indices.map(i => places.get(i) ?? places.set(i, places.size).get(i));
	const pick = (source: Float32Array, size: number): Float32Array => {
		const out = new Float32Array(places.size * size);
		places.forEach((to, from) => out.set(source.subarray(from * size, from * size + size), to * size));

		return out;
	};

	return {
		picture, node, pivot, buffers: {
			...buffers, indices, position: pick(buffers.position, 3), normal: pick(buffers.normal, 3),
			uv: pick(buffers.uv, 2), color: pick(buffers.color, 3)
		}
	};
}

/** The parts of a loaded model by the name they are listed as: the model's own, and one for every step of what opens */
export function splitByLid(model: string, parts: FurniturePart[]): Map<string, FurniturePart[]> {
	const lid = ByModel.get(model);
	const moving = parts.filter(part => lid?.moves[part.node]);
	const out: Map<string, FurniturePart[]> = new Map([[model, parts.filter(part => !moving.includes(part))]]);

	if (!lid) {
		return out;
	}

	const cuts = moving.map(cut);

	for (const side of sidesOf(lid)) {
		for (let frame = 0; frame <= Frames; frame++) {
			out.set(frameName(model, frame, side), cuts.map(part => ({
				...part, buffers: {
					...part.buffers,
					...openPart(part.node, lid.moves[part.node], frame / Frames, part.buffers.position, part.buffers.normal, part.pivot, side)
				}
			})));
		}
	}

	return out;
}
