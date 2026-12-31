import {chooseGround, getGroundChoices, getGroundSource, getOwnMaterial, getOwnGround, getTaggedGround, setGroundChoices} from "./groundMaterials";
import {PavementSize, ProjectedTextures} from "./textures";
import {OSMReferenceType} from "~/lib/tile-processing/vector/features/OSMReference";

const way = (id: number): {type: OSMReferenceType; id: number} => ({type: OSMReferenceType.Way, id});

afterEach(() => setGroundChoices());

it('leaves untagged ground and other surfaces alone', () => {
	for (const surface of [undefined, 'dirt', 'tartan', 'toString']) {
		expect(getTaggedGround(surface, 1)).toBeNull();
	}
});

it('gives a tagged surface its material', () => {
	expect(getTaggedGround('concrete', 1).textureId).toBe(ProjectedTextures.Concrete);
	expect(getTaggedGround('asphalt', 1).textureId).toBe(ProjectedTextures.Asphalt);
	expect(getTaggedGround('paving_stones', 2)).toEqual({textureId: ProjectedTextures.Pavement, uvScale: PavementSize * 2});
});

it('gives one object its own material and no other', () => {
	setGroundChoices({'way/12': 'grass', 'relation/13': 'marble', 'node/1': 'sand', 'way/14': 'toString'});

	expect(getOwnGround(way(12), 1).textureId).toBe(ProjectedTextures.Grass);
	expect(getOwnGround(way(13), 1)).toBeNull();
	expect(getOwnGround(way(14), 1)).toBeNull();
	expect(getOwnGround({type: OSMReferenceType.Relation, id: 12}, 1)).toBeNull();
	expect(getOwnGround({type: OSMReferenceType.Relation, id: 13}, 1)).toBeNull();
	expect(getOwnGround(null, 1)).toBeNull();
});

it('tells which object and which of the three', () => {
	setGroundChoices({'way/12': 'grass'});

	expect(getGroundSource(way(12), 'concrete', true)).toEqual({object: 'way/12', choice: 'object'});
	expect(getGroundSource(way(13), 'concrete', true)).toEqual({object: 'way/13', choice: 'surface'});
	expect(getGroundSource(way(13), 'concrete', false).choice).toBe('default');
	expect(getGroundSource(way(13), 'dirt', true).choice).toBe('default');
	expect(getGroundSource(null, undefined, true)).toEqual({object: null, choice: 'default'});
});

it('takes the place of the usual picture only where the material changes', () => {
	const texture = (kind: Parameters<typeof chooseGround>[1]['kind'], surface: string): number =>
		chooseGround(way(1), {kind, surface, pathMaterial: kind === 'roadway' ? 'asphalt' : undefined}, 1).chosen?.textureId;

	expect(texture('footway', 'asphalt')).toBe(ProjectedTextures.Asphalt);
	expect(texture('roadway', 'paving_stones')).toBe(ProjectedTextures.Pavement);
	// the road keeps its lanes
	expect(texture('roadway', 'asphalt')).toBeUndefined();
	expect(texture('cycleway', 'concrete')).toBeUndefined();
	expect(texture('grass', 'concrete')).toBeUndefined();
	// #1018
	expect(texture('quay', 'asphalt')).toBe(ProjectedTextures.Asphalt);
	expect(texture('quay', 'gravel')).toBeUndefined();
});

it('keeps water and rails as they are, and still tells that the list names them', () => {
	setGroundChoices({'way/12': 'grass'});

	for (const kind of <const>['water', 'railway', 'tramway']) {
		expect(chooseGround(way(12), {kind}, 1)).toEqual({chosen: null, source: {object: 'way/12', choice: 'object'}});
	}

	expect(chooseGround(way(12), {kind: 'runway'}, 1).chosen.textureId).toBe(ProjectedTextures.Grass);
});

it('hands the workers only what is valid', () => {
	setGroundChoices({'way/12': 'grass', 'relation/13': 'marble', 'node/1': 'sand', 'way/14': 'toString', 'way/15': 'water'});

	expect(getGroundChoices()).toEqual({'way/12': 'grass'});
	expect([way(12), way(13), null].map(getOwnMaterial)).toEqual(['grass', null, null]);
	setGroundChoices(undefined);
	expect(getGroundChoices()).toEqual({});
});
