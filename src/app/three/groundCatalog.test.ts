jest.mock('../render/textures/lazyTextures', () => ({createLazyTexture2DArray: (): null => null}));

import {findByTerrain, findByTextureId, GroundMaterials, getTextureUses, TerrainKinds} from './groundCatalog';
import {ProjectedTextures} from '../../lib/tile-processing/tile3d/textures';
import * as fs from 'fs';
import * as path from 'path';

const resources = JSON.parse(fs.readFileSync(path.join(__dirname, '../../resources/resources.json'), 'utf8'));

describe('the materials of the ground for ?debug', () => {
	it('knows every texture of the ground, each once', () => {
		const missed = Object.entries(ProjectedTextures)
			.filter(([, id]) => GroundMaterials.filter(m => m.ids.includes(id)).length !== 1).map(([name]) => name);

		expect(missed).toEqual([]);
		expect(TerrainKinds.filter(kind => !findByTerrain(kind))).toEqual([]);
	});

	it('names only pictures that are there', () => {
		const names = GroundMaterials.flatMap(m => m.textures);

		expect(names.filter(name => !resources[name]?.url)).toEqual([]);
	});

	it('takes a fringe for its area, and Shore for water', () => {
		expect(findByTextureId(ProjectedTextures.Grass + 128).name).toBe('草地');
		expect(findByTextureId(ProjectedTextures.Shore).name).toBe('水');
	});

	it('tells who else reads a file', () => {
		const uses = getTextureUses(findByTextureId(ProjectedTextures.Concrete));

		expect(uses.find(u => u.texture === 'concreteDiffuse').others).toContain('陡坡岩壁');
	});
});
