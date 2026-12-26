import parseGLB from "~/app/objects/models/parseGLB";

/**
 * A person made as a model: a skinned GLB with one picture inside, read into the same shape as partmoor's people, so it is
 * posed by the same code and the same motions. 自己寫 skinned GLB：partmoor 的 people 只生人，不讀模型
 */
export interface Character {
	mesh: PartmoorPerson['mesh'];
	bones: PartmoorPerson['bones'];
	picture: {bytes: Uint8Array; type: string};
}

const Influences = 4;

export default function readCharacter(buffer: ArrayBuffer): Character {
	const geometry = parseGLB(buffer);
	const view = new DataView(buffer);
	const jsonLength = view.getUint32(12, true);
	const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
	const binary = 20 + jsonLength + 8;
	const read = (index: number): number[] => {
		const accessor = gltf.accessors[index];
		const bufferView = gltf.bufferViews[accessor.bufferView];
		const size = accessor.type === 'MAT4' ? 16 : 4;
		const [bytes, max, get]: [number, number, (o: number) => number] = accessor.componentType === 5126 ?
			[4, 1, (o): number => view.getFloat32(o, true)] : accessor.componentType === 5123 ?
				[2, 65535, (o): number => view.getUint16(o, true)] : [1, 255, (o): number => view.getUint8(o)];
		const start = binary + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
		const stride = bufferView.byteStride ?? bytes * size;
		const divider = accessor.normalized ? max : 1;

		return Array.from({length: accessor.count * size}, (_, i) => get(start + Math.floor(i / size) * stride + i % size * bytes) / divider);
	};

	const skin = gltf.skins?.[0];
	const meshes = (gltf.meshes ?? []) as any[];
	const picture = geometry.parts[0]?.image;

	// one mesh in one piece: the joints and weights then line up with the points parseGLB gives
	if (!skin || meshes.length !== 1 || meshes[0].primitives.length !== 1 || !picture) {
		throw new Error('A character is one skinned mesh with its picture inside');
	}

	const nodes: number[] = skin.joints;
	const parentNode = (node: number): number => gltf.nodes.findIndex((n: any) => n.children?.includes(node));
	const inverse = read(skin.inverseBindMatrices);
	const bones = nodes.map((node, i) => {
		const {name, translation = [0, 0, 0], rotation} = gltf.nodes[node];
		const parent = nodes.indexOf(parentNode(node));

		if (parent >= i || (rotation && Math.abs(rotation[3]) < 0.9999)) {
			throw new Error(`Bone ${name}: parents come first and nothing is turned at rest`);
		}

		return {name: name as string, parent, position: translation as number[], at: [0, 1, 2].map(k => -inverse[i * 16 + 12 + k])};
	});

	const attributes = meshes[0].primitives[0].attributes;
	const weights = read(attributes.WEIGHTS_0);
	const joints = read(attributes.JOINTS_0);

	if (weights.length !== geometry.position.length / 3 * Influences) {
		throw new Error('Weights do not match the points');
	}

	return {
		mesh: {
			position: geometry.position,
			normal: geometry.normal,
			uv: geometry.uv,
			color: geometry.color,
			indices: geometry.indices,
			joints: new Uint8Array(joints),
			weights: new Uint8Array(weights.map(w => Math.round(w * 255)))
		},
		bones,
		picture
	};
}
