/**
 * An outfit made once (meshmoor tools/people/outfit.py), worn by anybody with the same 15 bones: every point goes along with its bones to
 * where the wearer has them, and what it covers of the body is not drawn. 自己寫 outfit：partmoor 沒有
 */
type Mesh = PartmoorPerson['mesh'];
type Bones = PartmoorPerson['bones'];

const Head = 2;
const Hands = [8, 14];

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

/** Only hands, neck and face stay: the rest is under the coat, in the boots or in the helmet */
export function coverBody(mesh: Mesh, bones: Bones): Mesh {
	const [, neck, front] = bones[Head].at;
	const tall = neck / 1.515;
	const shown = (v: number): boolean => {
		let head = 0;
		let hand = 0;

		for (let k = v * 4; k < v * 4 + 4; k++) {
			head += mesh.joints[k] === Head ? mesh.weights[k] : 0;
			hand += Hands.includes(mesh.joints[k]) ? mesh.weights[k] : 0;
		}

		const y = mesh.position[v * 3 + 1];
		const z = mesh.position[v * 3 + 2];

		return hand > 127 || head > 127 && (y < neck + 0.04 * tall || y < neck + 0.165 * tall && z > front - 0.01);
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
