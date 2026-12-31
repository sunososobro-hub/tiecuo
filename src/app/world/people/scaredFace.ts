import '../../../../partmoor/wear.js';

type Mesh = PartmoorPerson['mesh'];
type Body = Pick<PartmoorPerson, 'mesh' | 'bones'>;

/** Metres of the face above the bone of the head, and its size on the body at rest */
const Face = {up: 0.09, long: 0.15, around: 0.17, lift: 0.004};
const Rows = 8;
/** Metres: more than what partmoor's `wearOn` lets a ray miss a triangle by */
const Slack = 1e-3;

/** By the points of the body: those who differ only in the colours of their clothes have the same face */
const faces: WeakMap<Float32Array, Mesh> = new WeakMap();

/**
 * The triangles that the rays of `wearOn` can meet at all. It looks outwards from the axis of the neck, square to it, once for each row of
 * the sheet, and tries every triangle of the head for every ray: most lie between two rows. Without them the sheet is the same, number for
 * number, in a fraction of the time (#598).
 * 自己寫 挑三角形：該放進 partmoor 的 wear（任何肢體都能用），這次排程沒有它的權限
 */
export function trimToFace({position, indices}: Pick<Mesh, 'position' | 'indices'>, chest: number[], head: number[]): Uint32Array {
	const axis = head.map((value, i) => value - chest[i]);
	const span = Math.hypot(...axis);
	const [dx, dy, dz] = axis.map(value => value / span);
	const step = Face.long / Rows;
	const first = (1 + Face.up / axis[1]) * span - Face.long / 2;
	const slack = Slack / step;
	/** Along the axis, in rows from the first one */
	const along = new Float32Array(position.length / 3);
	const kept: number[] = [];

	for (let i = 0; i < along.length; i++) {
		const far = (position[i * 3] - chest[0]) * dx + (position[i * 3 + 1] - chest[1]) * dy + (position[i * 3 + 2] - chest[2]) * dz;

		along[i] = (far - first) / step;
	}

	for (let c = 0; c < indices.length; c += 3) {
		const a = along[indices[c]];
		const b = along[indices[c + 1]];
		const d = along[indices[c + 2]];
		const row = Math.max(0, Math.ceil(Math.min(a, b, d) - slack));

		if (row <= Rows && row <= Math.max(a, b, d) + slack) {
			kept.push(indices[c], indices[c + 1], indices[c + 2]);
		}
	}

	return new Uint32Array(kept);
}

/** Where eyes and mouth wide open lie over the face of this body (#773). Each body once, however many look like it */
export default function fitScaredFace({mesh, bones}: Body): Mesh {
	let face = faces.get(mesh.position);

	if (!face) {
		const at = (name: string): number[] => (bones.find(bone => bone.name === name) as unknown as {at: number[]}).at;
		const [chest, head] = [at('Chest'), at('Head')];

		face = Partmoor.wearOn({bones, mesh: {...mesh, indices: trimToFace(mesh, chest, head)}}, {
			from: 'Chest', to: 'Head', at: 1 + Face.up / (head[1] - chest[1]), rows: Rows,
			long: Face.long, around: Face.around, facing: [0, 0, 1], lift: Face.lift, picture: [0, 1, 1, 0]
		});
		faces.set(mesh.position, face);
	}

	return face;
}

/** Lays the face on a body somewhere else, such as in a worker (`faceMaker.ts`) */
export type FitFace = (body: Body) => Promise<Mesh>;

/** Has the face of this body worked out by `fit` and keeps it, so that nothing is left for a frame but to bend it (#1052) */
export async function fitFaceAway({mesh, bones, face}: Body & {face?: {asMade: Mesh}}, fit: FitFace): Promise<void> {
	const made = face ? face.asMade : mesh;

	if (!faces.has(made.position)) {
		faces.set(made.position, await fit({mesh: made, bones}));
	}
}

/** The same for one of the neighbours: with a face of its own (#1019) the sheet is bent the way the head was */
export function scaredFaceOf({mesh, bones, face}: Body & {face?: {asMade: Mesh; bend: (sheet: Mesh) => Mesh}}): Mesh {
	return face ? face.bend(fitScaredFace({mesh: face.asMade, bones})) : fitScaredFace({mesh, bones});
}
