import * as fs from 'fs';
import {HarbourPatternSize, toHarbourPattern} from "./harbourPattern";
import {getJointDistance} from "./grassLand";
import {applyMaterials} from "~/lib/game/tuning";

const config = JSON.parse(fs.readFileSync('src/resources/config.json', 'utf8'));

describe('the concrete of harbours', () => {
	it('keeps its pattern close enough to 0 for stones of a millimeter (#1375)', () => {
		// the pattern of the ground goes on for 39 km
		for (let meters = -1000; meters < 41000; meters += 173.3) {
			const at = toHarbourPattern(meters);

			expect(Math.abs(at)).toBeLessThanOrEqual(3960);
			expect(Math.abs((meters - at) / HarbourPatternSize % 1)).toBeCloseTo(0, 6);
			expect(Math.abs(Math.fround(at) - at)).toBeLessThan(0.0003);
		}
	});

	it('starts again at a joint', () => {
		const {seamX, seamZ} = config.materials.quay;

		expect(HarbourPatternSize / 2 % seamX).toBe(0);
		expect(HarbourPatternSize / 2 % seamZ).toBe(0);
	});

	it('has its weeds in the joints that are drawn', () => {
		applyMaterials(config.materials);

		expect(getJointDistance(HarbourPatternSize * 3 + 6, 4)).toBeCloseTo(0, 6);
		expect(getJointDistance(HarbourPatternSize * 3 + 3, HarbourPatternSize + 3.75)).toBeCloseTo(3, 6);
	});

	it('brings the licence of GroundsJS to the players', () => {
		expect(fs.readFileSync('partmoor/look/NOTICE', 'utf8')).toContain('Copyright 2026 Max Liebscher');
		expect(fs.readFileSync('partmoor/look/groundsjs.LICENSE', 'utf8')).toContain('Apache License');
		expect(fs.readFileSync('src/licenses.html', 'utf8')).toMatch(/GroundsJS.*Apache License 2\.0.*Copyright 2026 Max Liebscher.*licenses\/groundsjs\.txt/);
		expect(fs.readFileSync('docs/licenses.md', 'utf8')).toMatch(/GroundsJS.*8313d356eb0eb00d8fe7a4a8529641349895d24f.*Copyright 2026 Max Liebscher/);
		expect(fs.readFileSync('webpack.config.js', 'utf8')).toContain('partmoor/look/groundsjs.LICENSE');
	});
});
