import {describe, expect, it} from "@jest/globals";
import openBuilding from "./openBuilding";
import {getPartHouseLook} from "./partHouse";
import {getRoomColors} from "./roomLook";
import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";

/** A box house 8 x 6 m whose outside has one window every 4 m along and every 3.5 m up, as the map builds it */
function house(): {buffers: any; size: number} {
	const corners = [[100, 100], [100, 106], [108, 106], [108, 100]];
	const position: number[] = [], normal: number[] = [], uv: number[] = [], texture: number[] = [];
	const triangle = (points: number[][], n: number[], uvs: number[][], id: number): void => {
		points.forEach((p, i) => {
			position.push(...p);
			normal.push(...n);
			uv.push(...uvs[i]);
			texture.push(id);
		});
	};

	corners.forEach(([ax, az], i) => {
		const [bx, bz] = corners[(i + 1) % 4];
		const length = Math.hypot(bx - ax, bz - az);
		const n = [-(bz - az) / length, 0, (bx - ax) / length];
		const id = ExtrudedTextures.FacadePlasterWindow;
		const [u, v] = [Math.round(length / 4), 2];

		triangle([[ax, 0, az], [bx, 0, bz], [bx, 7, bz]], n, [[0, 0], [u, 0], [u, v]], id);
		triangle([[ax, 0, az], [bx, 7, bz], [ax, 7, az]], n, [[0, 0], [u, v], [0, v]], id);
	});

	const [a, b, c, d] = corners.map(([x, z]) => [x, 7, z]);
	triangle([a, b, c], [0, 1, 0], [[0, 0], [0, 0], [0, 0]], 0);
	triangle([a, c, d], [0, 1, 0], [[0, 0], [0, 0], [0, 0]], 0);

	const size = position.length / 3;

	return {size, buffers: {
		positionBuffer: new Float32Array(position), normalBuffer: new Float32Array(normal),
		uvBuffer: new Float32Array(uv), colorBuffer: new Uint8Array(size * 3),
		textureIdBuffer: new Uint8Array(texture), localIdBuffer: new Uint32Array(size)
	}};
}

describe('the inside of a house', () => {
	const {buffers, size} = house();
	const opened = openBuilding(buffers, 0, size, () => 0, 7);
	const glass = opened.drawn.filter(v => v.textureId === ExtrudedTextures.InteriorGlass);

	it('has windows where the outside has them', () => {
		expect(glass.length).toBeGreaterThan(0);

		for (const {position: [x, y, z]} of glass) {
			// the pictures of 3.5 m high levels have their window in the middle half
			expect(y).toBeGreaterThanOrEqual(0.9 - 0.01);
			expect(y).toBeLessThanOrEqual(2.6);

			// inside the wall, and along it where the picture has the window: 1.04 to 2.96 m of every 4
			const along = x > 100.3 && x < 107.7 ? x - 100 : z - 100;
			const cell = Math.abs(z - 100) < 0.3 || Math.abs(z - 106) < 0.3 ? 4 : 6 / Math.round(6 / 4);
			const inCell = (along % cell) / cell;

			expect(inCell).toBeGreaterThan(0.25);
			expect(inCell).toBeLessThan(0.75);
		}
	});

	it('leaves what stops people as it was: the drawn room is apart from it', () => {
		expect(opened.vertices.some(v => v.textureId >= ExtrudedTextures.InteriorPaint)).toBe(false);
		expect(opened.drawn.length % 3).toBe(0);
	});

	it('gives a house the same colors every time, and houses differ', () => {
		expect(getRoomColors(1234567)).toEqual(getRoomColors(1234567));
		expect(new Set(Array.from({length: 40}, (_, i) => JSON.stringify(getRoomColors(i + 1)))).size).toBeGreaterThan(10);
	});

	it('lines a townhouse with its back window and leaves the doorway open', () => {
		const look = getPartHouseLook(0, 0, 0, 1, 0, 3);
		const back = look.filter(v => v.textureId === ExtrudedTextures.InteriorGlass);

		expect(back.every(v => Math.abs(v.position[2] + 11.856) < 0.05 && v.position[0] > 0.5 && v.position[0] < 1.7)).toBe(true);
		expect(back.length).toBeGreaterThan(0);

		// no paint in the middle of the doorway, seen at the height of a person
		for (let i = 0; i < look.length; i += 3) {
			const triangle = look.slice(i, i + 3);

			if (triangle.every(v => Math.abs(v.position[2] + 3.412) < 0.001)) {
				const xs = triangle.map(v => v.position[0]), ys = triangle.map(v => v.position[1]);

				expect(Math.min(...xs) < -1.15 && Math.max(...xs) > -1.15 && Math.min(...ys) < 1 && Math.max(...ys) > 1).toBe(false);
			}
		}
	});
});
