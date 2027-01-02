import {getLand, Land} from "~/app/three/landCover";
import {getPictureMaterial} from "~/app/three/pictureMaterials";
import {getOwnGround, setGroundChoices} from "~/lib/tile-processing/tile3d/groundMaterials";
import {OSMReferenceType} from "~/lib/tile-processing/vector/features/OSMReference";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";

/**
 * What `getLand` answered when it still went by the numbers of the pictures (before #1043). But 40 and 41, covers of drains and manholes,
 * are the road they are let into and no ground of their own (mapmoor#102), and the paint had 42 and 43 until the concrete of harbours came (#1334).
 * 47 is yellow paint, new with mapmoor#175
 */
function before(id: number): Land {
	if ((id >= 128 && id !== 255) || [40, 41, 45, 46, 47].includes(id)) {
		return null;
	}

	if ([2, 15, 16, 17, 18, 19, 20, 34, 35].includes(id)) {
		return Land.Road;
	}

	return id === 24 || id === 25 ? Land.Open : Land.Taken;
}

describe('the material of each picture of the ground', () => {
	test('every number sorts the land as before', () => {
		for (let id = 0; id < 256; id++) {
			expect([id, getLand(id)]).toEqual([id, before(id)]);
		}
	});

	test('every picture is listed', () => {
		for (const id of Object.values(ProjectedTextures)) {
			expect(getPictureMaterial(id)).toBeDefined();
		}
	});

	test('agrees with the table that picks a picture for a material', () => {
		const names = ['paving_stones', 'concrete', 'asphalt', 'cobblestone', 'grass', 'soil', 'sand', 'rock'];

		setGroundChoices(Object.fromEntries(names.map((name, i) => [`way/${i + 1}`, name])));

		names.forEach((name, i) => {
			const {textureId} = getOwnGround({type: OSMReferenceType.Way, id: i + 1}, 1);

			expect(getPictureMaterial(textureId).material).toBe(name);
		});

		setGroundChoices();
	});
});
