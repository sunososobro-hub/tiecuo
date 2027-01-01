/** @jest-environment node */
import type {GLBGeometry} from "~/app/objects/models/parseGLB";

jest.mock("three/webgpu", () => ({}), {virtual: true});
jest.mock("three/tsl", () => ({}), {virtual: true});

import {joinPlain} from "./sceneryModels";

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
