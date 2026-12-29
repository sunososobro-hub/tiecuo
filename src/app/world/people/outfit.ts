/**
 * An outfit made once (meshmoor tools/people/outfit.py), worn by anybody with the same 15 bones: every point goes along with its bones to
 * where the wearer has them, and what it covers of the body is not drawn. 自己寫 outfit：partmoor 沒有
 */
import {Gear, GearColors, GearPart} from "../../../lib/game/who";

type Mesh = PartmoorPerson['mesh'];
type Bones = PartmoorPerson['bones'];

const Head = 2;

export function fitOutfit(mesh: Mesh, from: Bones, to: Bones, weight: number): Mesh {
	const tall = to[Head].at[1] / from[Head].at[1];
	const girth = tall * (1 + 0.12 * Math.max(-0.5, weight));
	const position = new Float32Array(mesh.position.length);

	for (let v = 0; v < position.length / 3; v++) {
		for (let k = 0; k < 4; k++) {
			const bone = mesh.joints[v * 4 + k];
			const share = mesh.weights[v * 4 + k] / 255;

			for (let i = 0; i < 3; i++) {
				// a heavier body is no heavier in the head
				const scale = i === 1 || bone === Head ? tall : girth;

				position[v * 3 + i] += share * (to[bone].at[i] + (mesh.position[v * 3 + i] - from[bone].at[i]) * scale);
			}
		}
	}

	return {...mesh, position};
}

/** Only neck and face stay: the rest is under the coat, in the gloves, the boots or the helmet */
export function coverBody(mesh: Mesh, bones: Bones): Mesh {
	const [, neck, front] = bones[Head].at;
	const tall = neck / 1.515;
	const shown = (v: number): boolean => {
		let head = 0;

		for (let k = v * 4; k < v * 4 + 4; k++) {
			head += mesh.joints[k] === Head ? mesh.weights[k] : 0;
		}

		const y = mesh.position[v * 3 + 1];
		const z = mesh.position[v * 3 + 2];

		return head > 127 && (y < neck + 0.04 * tall || y < neck + 0.165 * tall && z > front - 0.01);
	};
	const indices: number[] = [];

	for (let i = 0; i < mesh.indices.length; i += 3) {
		const corners = [mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2]];

		if (corners.every(shown)) {
			indices.push(...corners);
		}
	}

	return {...mesh, indices: new Uint32Array(indices)};
}

/**
 * Where each thing is in the outfit and what colour it has there (meshmoor tools/people/outfit.py): its column of the
 * roughness picture, and the colour that is replaced. Trim, soles, stripe, gloves and mask keep their own
 */
const Dyed: Record<GearPart, {column: number; from: string}> = {
	coat: {column: 0, from: '#1c2748'},
	boots: {column: 1, from: '#e8b30c'},
	helmet: {column: 2, from: '#d9d5c8'}
};
/** The yellow of the chest and the strip down the front, and what takes its place on a yellow coat */
const Stripe = '#e8b30c';
const OnYellow = '#1c2748';

const toLinear = (hex: string): number[] => [1, 3, 5].map(i => {
	const c = parseInt(hex.slice(i, i + 2), 16) / 255;

	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** The outfit with helmet, coat and boots in the rolled colours (#499) */
export function colorOutfit(mesh: Mesh, gear: Gear): Mesh {
	const color = mesh.color.slice();
	const swaps = (Object.keys(Dyed) as GearPart[]).map(part => ({
		column: Dyed[part].column, from: toLinear(Dyed[part].from), to: toLinear(GearColors[part][gear[part]][1])
	}));

	if (GearColors.coat[gear.coat][1] === '#d9a50c') {
		swaps.push({column: Dyed.coat.column, from: toLinear(Stripe), to: toLinear(OnYellow)});
	}

	for (let v = 0; v < color.length / 3; v++) {
		const column = Math.floor(mesh.uv[v * 2] * 4);
		// the file keeps colours rounded
		const swap = swaps.find(one => one.column === column && one.from.every((x, i) => Math.abs(color[v * 3 + i] - x) < 0.012));

		if (swap) {
			color.set(swap.to, v * 3);
		}
	}

	return {...mesh, color};
}
