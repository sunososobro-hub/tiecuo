// The picture of a piece of ground. Which material it is made of is decided in mapmoor (#1042), in this order:
// 1. its own, by OSM object ("way/123"), from "ground" in src/resources/config.json
// 2. what its surface tag says: paving_stones, concrete or asphalt
// 3. none of these: the shared usual material of its kind
// Here is only which picture a material has, all of them pictures the map already has, and the game's list of objects
import {PavementSize, ProjectedTextures, SlabSize} from "./textures";
import OSMReference, {OSMReferenceType} from "~/lib/tile-processing/vector/features/OSMReference";
import {VectorAreaDescriptor, VectorPolylineDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";
import getMapmoor from "~/lib/mapmoor";
import type {ChoiceName} from "../../../../mapmoor/mapmoor.js";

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
} satisfies Record<ChoiceName, object>;

export type GroundName = keyof typeof Materials;
export type GroundChoices = Record<string, GroundName>;

const Types: Partial<Record<OSMReferenceType, string>> = {
	[OSMReferenceType.Way]: 'way',
	[OSMReferenceType.Relation]: 'relation'
};

let rawChoices: unknown;
let choices: GroundChoices = null;

const hasPicture = (name: string): name is GroundName => Object.prototype.hasOwnProperty.call(Materials, name);

/** Anything that is not "way/123": "concrete" (a name above) is left out */
export function setGroundChoices(raw?: unknown): void {
	rawChoices = raw;
	choices = null;
}

/** Read when first asked for: the config comes before the map code does */
export function getGroundChoices(): GroundChoices {
	return choices ??= Object.fromEntries(
		Object.entries(getMapmoor().parseGroundChoices(rawChoices)).filter(([, name]) => hasPicture(name)));
}

function toMaterial(name: string, mercatorScale: number): GroundMaterial | null {
	// a later mapmoor may know materials that have no picture here
	if (!hasPicture(name)) {
		return null;
	}

	const material: {textureId: number; meters?: number; units?: number} = Materials[name];

	return {textureId: material.textureId, uvScale: material.units ?? material.meters * mercatorScale};
}

/** Which object a piece of ground comes from and which of the three picked its material, for ?debug (#458) */
export interface GroundSource {
	/** "way/123"; null for none that can be named */
	object: string | null;
	choice: 'object' | 'surface' | 'default';
}

const getObject = (reference: OSMReference | null): string | null =>
	reference && Types[reference.type] ? `${Types[reference.type]}/${reference.id}` : null;

/** What a line or an area is and says, as its descriptor has it */
export interface Ground {
	kind: VectorAreaDescriptor['type'] | VectorPolylineDescriptor['pathType'];
	surface?: string;
	pathMaterial?: VectorPolylineDescriptor['pathMaterial'];
	/** What its neighbours say it is made of (mapmoor#43): counts where neither the list nor a tag says */
	judged?: string;
	intersectionMaterial?: VectorAreaDescriptor['intersectionMaterial'];
}

/** `chosen` takes the place of the usual picture of this ground; null leaves it as it is */
export function chooseGround(
	reference: OSMReference | null, {kind, surface, pathMaterial, judged, intersectionMaterial}: Ground, mercatorScale: number
): {chosen: GroundMaterial | null; source: GroundSource} {
	const object = getObject(reference);
	const {material: own, basis} = getMapmoor().classifyGround({
		// a sea barrier is no ground and never comes here: it is kept apart from the lines and areas (#1081)
		kind: <Exclude<Ground['kind'], 'seaBarrier'>>kind, tags: {surface}, object, choices: getGroundChoices(), pathMaterial: pathMaterial ?? null, intersectionMaterial
	});
	const isJudged = basis === 'default' && judged !== undefined;
	const material = isJudged ? judged : own;
	// A road of asphalt or concrete has its own picture already, with the lanes
	const isChosen = isJudged || basis === 'object' || basis === 'surface' && (kind !== 'roadway' || material === 'paving_stones');

	return {
		chosen: isChosen ? toMaterial(material, mercatorScale) : null,
		// water and rails take no material of their own, but ?debug tells when the list has one for them
		source: {object, choice: getGroundChoices()[object] ? 'object' : basis}
	};
}

/** The material the list gives this very object, or null */
export function getOwnMaterial(reference: OSMReference | null): GroundName | null {
	return getGroundChoices()[getObject(reference)] ?? null;
}

// What was here before mapmoor (#1042), with the same answers. Nothing in the game calls these any more; they go with #1045

/** The material given to this very object, or null */
export function getOwnGround(reference: OSMReference | null, mercatorScale: number): GroundMaterial | null {
	return toMaterial(getOwnMaterial(reference), mercatorScale);
}

/** The material the surface tag asks for, or null */
export function getTaggedGround(surface: string | undefined, mercatorScale: number): GroundMaterial | null {
	const {material, basis} = getMapmoor().classifyGround({kind: 'pavement', tags: {surface}});

	return basis === 'surface' ? toMaterial(material, mercatorScale) : null;
}

/** isTagHonored: this kind of ground takes its material from the surface tag */
export function getGroundSource(reference: OSMReference | null, surface: string | undefined, isTagHonored: boolean): GroundSource {
	return chooseGround(reference, {kind: isTagHonored ? 'pavement' : 'grass', surface}, 1).source;
}
