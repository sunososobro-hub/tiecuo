// Which material a piece of ground gets (#460), in this order:
// 1. its own, by OSM object ("way/123"), from "ground" in meshmoor games/tiecuo/config.json: live, no deploy
// 2. what its surface tag says: paving_stones, concrete or asphalt
// 3. none of these: the shared usual material of its kind
// All are pictures the map already has
import {PavementSize, ProjectedTextures, SlabSize} from "./textures";
import OSMReference, {OSMReferenceType} from "~/lib/tile-processing/vector/features/OSMReference";

export interface GroundMaterial {
	textureId: number;
	/** Of one repeat of the picture, for `addPolygon` and `addPath` */
	uvScale: number;
}

const Materials = {
	paving_stones: {textureId: ProjectedTextures.Pavement, meters: PavementSize},
	concrete: {textureId: ProjectedTextures.Concrete, meters: SlabSize},
	// these repeat in map units, as the areas that have them always did
	asphalt: {textureId: ProjectedTextures.Asphalt, units: 20},
	cobblestone: {textureId: ProjectedTextures.Cobblestone, units: 6},
	grass: {textureId: ProjectedTextures.Grass, units: 25},
	soil: {textureId: ProjectedTextures.Soil, units: 25},
	sand: {textureId: ProjectedTextures.Sand, units: 12},
	rock: {textureId: ProjectedTextures.Rock, units: 32}
};

export type GroundName = keyof typeof Materials;
export type GroundChoices = Record<string, GroundName>;

const TaggedSurfaces: string[] = ['paving_stones', 'concrete', 'asphalt'] satisfies GroundName[];
const Types: Partial<Record<OSMReferenceType, string>> = {
	[OSMReferenceType.Way]: 'way',
	[OSMReferenceType.Relation]: 'relation'
};

let choices: GroundChoices = {};

/** Anything that is not "way/123": "concrete" (a name above) is left out */
export function setGroundChoices(raw?: unknown): void {
	choices = Object.fromEntries(Object.entries(raw ?? {}).filter(([key, name]) =>
		/^(way|relation)\/\d+$/.test(key) && typeof name === 'string' && Object.prototype.hasOwnProperty.call(Materials, name)
	)) as GroundChoices;
}

export function getGroundChoices(): GroundChoices {
	return choices;
}

function toMaterial(name: GroundName, mercatorScale: number): GroundMaterial {
	const material: {textureId: number; meters?: number; units?: number} = Materials[name];

	return {textureId: material.textureId, uvScale: material.units ?? material.meters * mercatorScale};
}

/** The material given to this very object, or null */
export function getOwnGround(reference: OSMReference | null, mercatorScale: number): GroundMaterial | null {
	const name = reference && choices[`${Types[reference.type]}/${reference.id}`];

	return name ? toMaterial(name, mercatorScale) : null;
}

/** The material the surface tag asks for, or null */
export function getTaggedGround(surface: string | undefined, mercatorScale: number): GroundMaterial | null {
	return TaggedSurfaces.includes(surface) ? toMaterial(surface as GroundName, mercatorScale) : null;
}

/** Which object a piece of ground comes from and which of the three picked its material, for ?debug (#458) */
export interface GroundSource {
	/** "way/123"; null for none that can be named */
	object: string | null;
	choice: 'object' | 'surface' | 'default';
}

/** isTagHonored: this kind of ground takes its material from the surface tag */
export function getGroundSource(reference: OSMReference | null, surface: string | undefined, isTagHonored: boolean): GroundSource {
	const object = reference && Types[reference.type] ? `${Types[reference.type]}/${reference.id}` : null;
	const choice = choices[object] ? 'object' : isTagHonored && TaggedSurfaces.includes(surface) ? 'surface' : 'default';

	return {object, choice};
}
