import getMapmoor from "~/lib/mapmoor";
import type {GroundGrid} from "../../../mapmoor/earthworks";
import {BedDepth, QuayTop, WallUnit} from "./coast";
import Earthworks, {Lie, Reach} from "./Earthworks";
import {BlockCorners, CellSize, LevelOffsets, LevelSquares, TileCells} from "./grid";

test('the numbers that are written here too are those of mapmoor', () => {
	const {getGroundGrid} = getMapmoor() as unknown as {getGroundGrid(): GroundGrid};

	expect(getGroundGrid()).toMatchObject({
		tileCells: TileCells, cellSize: CellSize, levelSquares: LevelSquares, levelOffsets: LevelOffsets, blockCorners: BlockCorners,
		reach: Reach, wallUnit: WallUnit, quayTop: QuayTop, bedDepth: BedDepth
	});
});

test('what a square is like is told in the same bits', () => {
	const works = new Earthworks([{points: [0, 611].map(z => ({x: 300, z, height: 97, share: 1})), halfWidth: 20}], () => 100);
	const square = CellSize / LevelSquares[0];
	const lieAt = (x: number): number => works.getLie(Math.round(x / square), Math.round(300 / square), 1);

	expect(lieAt(300)).toBe(Lie.Known | Lie.Plain | Lie.Bare);
	expect(lieAt(300 + 20 + Reach / 2) & Lie.HasEdge).toBe(Lie.HasEdge);
	expect(lieAt(300 + 20 + Reach + 5)).toBe(Lie.Known | Lie.Plain);
});
