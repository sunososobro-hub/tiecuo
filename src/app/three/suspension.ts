import '../../../partmoor/cables/cables.js';
import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import type {HungDeck} from "~/lib/tile-processing/tile3d/suspension";
import config from "~/resources/config.json";

// Towers, cables and hangers of the footbridges that hang (#1160): the library's tower and rod, laid out by partmoor's `cables`.
// Part of what `bridges.ts` builds. The numbers are `bridges.foot.hung` of config.json, in meters

const {cableHeight, hangCable, hangerPlaces, findAnchor, rodMatrix} = Partmoor;
const TowerModel = 'styles/modern/realistic/street/suspension_tower.glb';
const RodModel = 'styles/modern/realistic/street/steel_cable.glb';

/** The tower as it comes: how high its saddles are, how far from the middle they and the insides of its feet are, and where its arch begins */
const Tower = {height: 20, saddle: 2, inside: 1, arch: 13.3};
/** What is not stretched when a tower is made higher: its feet and its head */
const [Feet, Head] = [1.1, 1.6];
/** Between the deck and the feet of a tower */
const Gap = 0.15;
/** Room to walk through below the arch */
const Clear = 2.5;
/** Of a column, for whoever walks into it */
const ColumnHalf = 0.75;
const MainParts = 24;
/** An anchor is looked for no further out */
const Reach = 80;

export interface HungModels {
	tower: GLBGeometry;
	rod: GLBGeometry;
}

/** Triangles, three corners each, in the coordinates of the map */
export interface HungShape {
	positions: number[];
	uvs: number[];
	colors: number[];
}

export interface Column {
	x: number;
	z: number;
	bottom: number;
	top: number;
	half: number;
}

export async function loadHungModels(): Promise<HungModels> {
	const [tower, rod] = await Promise.all([TowerModel, RodModel].map(async file => parseGLB(await ModelLibrary.loadRemote(file))));

	return {tower, rod};
}

function addModel({position, uv, color, indices}: GLBGeometry, shape: HungShape, place: (x: number, y: number, z: number) => number[]): void {
	for (const i of indices) {
		shape.positions.push(...place(position[i * 3], position[i * 3 + 1], position[i * 3 + 2]));
		shape.uvs.push(uv[i * 2], uv[i * 2 + 1]);
		shape.colors.push(color[i * 3], color[i * 3 + 1], color[i * 3 + 2]);
	}
}

/**
 * Puts what one bridge hangs from into `shape`.
 * @param scale meters of the map per real meter
 * @returns the columns of its towers, or null where the height of the ground is not known yet: ask again
 */
export default function hangDeck(
	{points, half}: HungDeck, {tower, rod}: HungModels, shape: HungShape, scale: number, getGround: (x: number, z: number) => number | null
): Column[] | null {
	const rules = config.bridges.foot.hung;
	const runs = [0];

	for (let i = 1; i < points.length; i++) {
		runs.push(runs[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][2] - points[i - 1][2]));
	}

	const length = runs[runs.length - 1];
	const inset = Math.min(length / 4, Math.max(scale, Math.min(6 * scale, length * rules.inset)));
	/** On the deck, so far from its start */
	const getAt = (run: number): number[] => {
		const i = Math.max(1, runs.findIndex(r => r >= run));
		const t = (run - runs[i - 1]) / (runs[i] - runs[i - 1] || 1);

		return points[i].map((v, k) => points[i - 1][k] + (v - points[i - 1][k]) * t);
	};
	const middles = [inset, length - inset].map(getAt);
	const [[ax, , az], [bx, , bz]] = middles;
	const span = Math.hypot(bx - ax, bz - az);

	// a loop, or so bent that no cable could carry it
	if (span < length * 0.6) {
		return [];
	}

	const [ux, uz] = [(bx - ax) / span, (bz - az) / span];
	const widen = half + (Gap - Tower.inside) * scale;
	const aside = widen + Tower.saddle * scale;
	const getSide = ([x, , z]: number[], side: number, out: number): [number, number] => [x - uz * side * out, z + ux * side * out];
	const feet = middles.map(middle => [1, -1].map(side => getGround(...getSide(middle, side, aside))));

	if (feet.flat().includes(null)) {
		return null;
	}

	const sag = Math.max(rules.leastSag * scale, span * rules.sag);
	const bottoms = feet.map(pair => Math.min(...pair));
	const stretch = Tower.height - Feet - Head;
	const tops = middles.map(([, deck], i) => {
		// so high that one walks through below the arch
		const least = Feet + Head + stretch * ((deck - bottoms[i]) / scale + Clear - Feet) / (Tower.arch - Feet);

		return Math.max(deck + sag + rules.low * scale, bottoms[i] + least * scale);
	});
	const anchors = middles.map((middle, i) => [1, -1].map(side => {
		const [x, z] = getSide(middle, side, aside);
		const out = i ? 1 : -1;

		return findAnchor([x, tops[i], z], [ux * out, uz * out], getGround, {fall: rules.fall, step: scale, reach: Reach * scale});
	}));

	if (anchors.flat().includes(null)) {
		return null;
	}

	const columns: Column[] = [];
	const matrix: number[] = [];
	const addRod = (from: number[], to: number[], radius: number): void => {
		rodMatrix(from, to, radius * scale, matrix);
		addModel(rod, shape, (x, y, z) => [0, 1, 2].map(k => matrix[k] * x + matrix[4 + k] * y + matrix[8 + k] * z + matrix[12 + k]));
	};

	middles.forEach(([mx, deck, mz], i) => {
		const grown = ((tops[i] - bottoms[i]) / scale - Feet - Head) / stretch;

		// The feet and the head keep their shape and the columns their thickness, what is between them is pulled
		addModel(tower, shape, (x, y, z) => {
			const across = Math.abs(x) < Tower.inside ? x * (1 + widen / scale / Tower.inside) : x + Math.sign(x) * widen / scale;
			const up = y < Feet ? y : y > Tower.height - Head ? y - Tower.height + (tops[i] - bottoms[i]) / scale : Feet + (y - Feet) * grown;

			return [mx + (ux * z + uz * across) * scale, bottoms[i] + up * scale, mz + (uz * z - ux * across) * scale];
		});

		for (const side of [1, -1]) {
			const [x, z] = getSide([mx, 0, mz], side, aside);

			columns.push({x, z, bottom: bottoms[i], top: deck + Clear * scale, half: ColumnHalf * scale});
		}
	});

	const places = hangerPlaces(span / scale, rules.every);
	const decks = places.map(t => getAt(inset + (length - inset * 2) * t));
	// The cable comes no nearer to the deck than `low`, wherever that is on a deck that climbs
	const hang = Math.min(tops[0] + tops[1], ...places.map((t, i) => (tops[0] + (tops[1] - tops[0]) * t - decks[i][1] - rules.low * scale) / (4 * t * (1 - t))));

	[1, -1].forEach((side, k) => {
		const [from, to] = middles.map((middle, i) => {
			const [x, z] = getSide(middle, side, aside);

			return [x, tops[i], z];
		});
		const bends = hangCable(from, to, hang, MainParts);

		bends.slice(1).forEach((bend, i) => addRod(bends[i], bend, rules.main));
		places.forEach((t, i) => {
			const [x, z] = getSide(decks[i], side, half);

			addRod([x, decks[i][1], z], [from[0] + (to[0] - from[0]) * t, cableHeight(from[1], to[1], hang, t), from[2] + (to[2] - from[2]) * t], rules.hanger);
		});
		addRod(anchors[0][k], from, rules.main);
		addRod(anchors[1][k], to, rules.main);
	});

	return columns;
}
