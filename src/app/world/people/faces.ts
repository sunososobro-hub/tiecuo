import '../../../../partmoor/people.js';
import {Person} from "./readPerson";

type Mesh = PartmoorPerson['mesh'];

/** The pieces of the models that are on the head; the collar and all under it stay as they are */
const OnHead = ['head', 'eye', 'lash', 'hair'];
const Skin = ['head', 'arm', 'hand'];

export interface OwnFace {
	/** Near, middle, far */
	levels: Mesh[];
	mask?: Mesh;
	/** A sheet that was fitted to the head as made (the scared face) goes along with this one */
	bend(sheet: Mesh): Mesh;
}

/**
 * The same model with another face (#1019, partmoor `faceOf`): the same number is always the same face, 0 is the head as it was made
 */
export default function giveFace({levels, parts, bones, extras}: Person, number: number): OwnFace | null {
	if (!number) {
		return null;
	}

	const face = Partmoor.faceOf(number);
	const neck = (bones.find(bone => bone.name === 'Head') as unknown as {at: number[]}).at[1];
	// one crown for all, so that every level and every piece is bent alike
	let top = neck;

	for (const name of OnHead) {
		const [from, to] = parts[0][name] ?? [0, 0];

		for (let i = from; i < to; i++) {
			top = Math.max(top, levels[0].position[i * 3 + 1]);
		}
	}

	const all = (mesh: Mesh): [number, number][] => [[0, mesh.position.length / 3]];
	const bend = (mesh: Mesh): Mesh => Partmoor.reface(mesh, face, {neck, top, head: all(mesh)});
	const pick = (names: string[], level: number): [number, number][] => names.map(name => parts[level][name]).filter(Boolean);

	return {
		levels: levels.map((mesh, i) => Partmoor.reface(mesh, face, {
			neck, top, head: pick(OnHead, i), skin: pick(Skin, i), hair: pick(['hair'], i)
		})),
		mask: extras.mask && bend(extras.mask),
		bend
	};
}
