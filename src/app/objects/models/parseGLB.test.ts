import * as fs from 'fs';
import * as path from 'path';
import parseGLB from "~/app/objects/models/parseGLB";
import * as modelList from '~/resources/models.json';

describe('parseGLB', () => {
	for (const [name, model] of Object.entries(modelList.models)) {
		it(`should read bundled model ${name}`, () => {
			const file = fs.readFileSync(path.join(__dirname, '../../../resources', model.local));
			const {position, normal, color, indices} = parseGLB(new Uint8Array(file).buffer);
			const vertexCount = position.length / 3;

			expect(vertexCount).toBeGreaterThan(0);
			expect(normal.length).toBe(position.length);
			expect(color.length).toBe(position.length);
			expect(indices.length % 3).toBe(0);
			expect(indices.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(vertexCount);

			for (let axis = 0; axis < 3; axis++) {
				const values = position.filter((_, i) => i % 3 === axis);

				expect(Math.abs(values.reduce((a, b) => Math.min(a, b)) - model.min[axis])).toBeLessThan(0.05);
				expect(Math.abs(values.reduce((a, b) => Math.max(a, b)) - model.max[axis])).toBeLessThan(0.05);
			}
		});
	}

	it('should reject other files', () => {
		expect(() => parseGLB(new ArrayBuffer(64))).toThrow();
	});
});
