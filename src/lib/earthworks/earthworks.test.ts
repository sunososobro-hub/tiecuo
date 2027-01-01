import Earthworks from "./Earthworks";
import {CellSize, TileCells} from "./grid";
import getRoadStrips, {RoadLine} from "./roadStrips";
import {Corner, CutGeometry, cutInCell, isCellChanged, useEarthworks} from "~/lib/tile-processing/tile3d/builders/earthworksCutter";

// The land itself is tested in mapmoor (test/earthworks.test.ts there), the cutting of what lies on it is still done here

type Height = (x: number, z: number) => number;

const TileSize = CellSize * TileCells;
const hillside: Height = (x, z) => x * 0.6 + z * 0.05;
const build = (roads: RoadLine[], land: Height): Earthworks => new Earthworks(getRoadStrips(roads, TileSize, land), land);

test('what lies on the ground is cut without losing any of it, plants end where the ground is made', () => {
	const works = build([{points: [[300, 0], [300, 611]], halfWidth: 3}], hillside);
	const [cellX, cellZ] = [Math.floor(300 / CellSize), 5];
	const [x, z] = [cellX * CellSize, cellZ * CellSize];
	const triangle: Corner[] = [[x + 1, z + 2, 0, 0], [x + 7, z + CellSize - 1, 0, 1], [x + CellSize - 2, z + 5, 1, 0]];
	const getArea = ({position}: CutGeometry): number => {
		let area = 0;

		for (let i = 0; i < position.length; i += 9) {
			const [ax, , az, bx, , bz, cx, , cz] = position.slice(i, i + 9);
			const part = ((bz - az) * (cx - ax) - (bx - ax) * (cz - az)) / 2;

			// all of them look up
			expect(part).toBeGreaterThan(0);
			area += part;
		}

		return area;
	};
	const cut = (isSoft: boolean): CutGeometry => useEarthworks(works, () => {
		const out: CutGeometry = {position: [], uv: [], share: []};

		expect(isCellChanged(cellX, cellZ)).toBe(true);
		cutInCell(triangle, cellX, cellZ, isSoft, out);

		return out;
	});
	const whole = getArea({position: triangle.flatMap(([px, pz]) => [px, 0, pz]), uv: [], share: []});

	expect(getArea(cut(false))).toBeCloseTo(whole, 0);
	expect(cut(false).share.every(share => share === 0)).toBe(true);
	expect(getArea(cut(true))).toBeLessThan(whole * 0.9);
	expect(isCellChanged(cellX, cellZ)).toBe(false);
});
