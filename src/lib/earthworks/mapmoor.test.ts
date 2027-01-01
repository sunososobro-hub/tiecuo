import getMapmoor from "~/lib/mapmoor";
import type {GroundGrid} from "../../../mapmoor/earthworks";
import {BedDepth, QuayTop, WallUnit} from "./coast";
import {BlockCorners, CellSize, LevelOffsets, LevelSquares, TileCells} from "./grid";

test('the numbers that are written here too are those of mapmoor', () => {
	const {getGroundGrid} = getMapmoor() as unknown as {getGroundGrid(): GroundGrid};

	expect(getGroundGrid()).toMatchObject({
		tileCells: TileCells, cellSize: CellSize, levelSquares: LevelSquares, levelOffsets: LevelOffsets, blockCorners: BlockCorners,
		wallUnit: WallUnit, quayTop: QuayTop, bedDepth: BedDepth
	});
});
