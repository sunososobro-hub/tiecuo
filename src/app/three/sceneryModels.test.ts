/** @jest-environment node */
import type {GLBGeometry} from "~/app/objects/models/parseGLB";

jest.mock("three/webgpu", () => ({}), {virtual: true});
jest.mock("three/tsl", () => ({uniform: (value: number): any => ({value, setGroup(): any { return this; }})}), {virtual: true});

import {joinPlain, mergePlaced} from "./sceneryModels";

const material = (roughness: number): any => ({roughness, metalness: 0, color: [1, 1, 1, 1], isBlended: false, name: ''});
const glb = {
	indices: new Uint32Array([0, 1, 2, 3, 4, 5, 6, 7, 8]),
	parts: [
		{start: 0, count: 3, material: material(1)},
		{start: 3, count: 3, material: material(0.5), image: {bytes: new Uint8Array(1), type: 'image/webp'}},
		{start: 6, count: 3, material: material(0.5)}
	]
} as unknown as GLBGeometry;

test('parts without a picture are drawn at once, those with one stay', () => {
	const {parts, indices} = joinPlain(glb);

	expect(parts).toHaveLength(2);
	expect(parts[0].image).toBeDefined();
	expect(Array.from(indices.subarray(parts[1].start, parts[1].start + parts[1].count))).toEqual([0, 1, 2, 6, 7, 8]);
	expect(parts[1].material.roughness).toBeCloseTo(0.75);
});

test('a model of one part is left alone', () => {
	const one = {...glb, parts: glb.parts.slice(0, 1)};

	expect(joinPlain(one)).toBe(one);
});

test('things which stand still become one model: one part for each picture, each thing moved to its place', () => {
	const picture = (): any => ({bytes: new Uint8Array([7]), type: 'image/webp'});
	const one = (image: any): GLBGeometry => ({
		position: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), normal: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
		color: new Float32Array(9).fill(1), uv: new Float32Array(6), indices: new Uint32Array([0, 1, 2]),
		tint: new Uint8Array(3), parts: [{start: 0, count: 3, material: material(1), image}]
	});
	// the same picture in two files, and one thing turned a quarter to the left at twice the size
	const merged = mergePlaced([
		{glb: one(picture()), places: [[10, 0, 0, 0, 1]]},
		{glb: one(picture()), places: [[0, 5, 0, Math.PI / 2, 2]]}
	]);

	expect(merged.parts).toHaveLength(1);
	expect(merged.parts[0].count).toBe(6);
	expect(Array.from(merged.position.slice(0, 3))).toEqual([11, 0, 0]);
	expect(merged.position[9]).toBeCloseTo(0);
	expect(merged.position[10]).toBeCloseTo(5);
	expect(merged.position[11]).toBeCloseTo(-2);
	expect(merged.normal[9]).toBeCloseTo(1);
});
