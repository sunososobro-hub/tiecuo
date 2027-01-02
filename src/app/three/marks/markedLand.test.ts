import type Tile from "~/app/objects/Tile";
import type {GroundPiece} from "~/app/three/grassLand";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import MarkedLand from "./markedLand";

/** A strip across the tile, from x to x */
function createPiece(texture: number, from: number, to: number): GroundPiece {
	const corners = [[from, 0], [to, 0], [to, 600], [from, 0], [to, 600], [from, 600]];

	return {
		position: new Float32Array(corners.flatMap(([x, z]) => [x, 0, z])), uv: new Float32Array(12),
		normalId: new Uint8Array(corners.flatMap(() => [0, 0, 0, texture]))
	};
}

const tile = {position: {x: 0, z: 0}, localId: 1} as unknown as Tile;

function create(pieces: GroundPiece[], snow: (x: number, z: number) => number = (): number => 0): {land: MarkedLand; jobs: (() => unknown)[]} {
	const jobs: (() => unknown)[] = [];
	const land = new MarkedLand({getAmount: snow}, {add: (job): void => void jobs.push(job)}, (x, z) => [x, z]);

	land.add(tile, pieces);

	return {land, jobs};
}

const run = (jobs: (() => unknown)[]): void => jobs.splice(0).forEach(job => [...job() as Generator<void>]);

test('sand takes marks, a road over it and the land beside it do not', () => {
	const {land, jobs} = create([createPiece(ProjectedTextures.Sand, 100, 200), createPiece(ProjectedTextures.AsphaltRoad, 140, 150)]);

	// nobody knows yet, and the work is asked for once
	expect(land.getKind(120, 300)).toBeNull();
	expect(land.getKind(120, 300)).toBeNull();
	expect(jobs).toHaveLength(1);
	run(jobs);

	expect([120, 145, 250].map(x => land.getKind(x, 300))).toEqual(['sand', null, null]);
	expect(land.isNear(215, 300, 24)).toBe(true);
	expect(land.isNear(260, 300, 24)).toBe(false);
});

test('snow takes marks on open land and on fields, not on the road through it, and lies over sand', () => {
	const {land, jobs} = create([
		createPiece(ProjectedTextures.Sand, 100, 200), createPiece(ProjectedTextures.Grass, 200, 300), createPiece(ProjectedTextures.AsphaltRoad, 300, 310)
	], x => x > 150 ? 0.9 : 0.1);

	land.getKind(400, 300);
	run(jobs);

	expect([120, 170, 250, 305, 400].map(x => land.getKind(x, 300))).toEqual(['sand', 'snow', 'snow', null, 'snow']);
});

test('a town without sand and snow costs nothing: the map is not even looked through', () => {
	const {land, jobs} = create([createPiece(ProjectedTextures.Pavement, 0, 600)]);

	expect(land.isNear(300, 300, 24)).toBe(false);
	expect(jobs).toEqual([]);

	land.remove(tile);
	expect(land.getKind(300, 300)).toBeNull();
});
