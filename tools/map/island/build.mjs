// Cuts the island (shape.json) into vector tiles like those of planetiler (tools/map/profile.py): the sea, sand, rocks, woods, roads.
//   node tools/map/island/build.mjs      writes map.pmtiles next to this file
// The tiles are whole: 小琉球 begins 3 km to the west, beyond them; around the island there is only the sea.
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import clipperLib from 'clipper-lib';
import {writeArchive} from './pmtiles.mjs';
import {Scale, tilesOf, toWorld, World} from './project.mjs';

const Pbf = createRequire(import.meta.url)('pbf');
const {Clipper, ClipperOffset, ClipType, EndType, JoinType, Paths, PolyFillType, PolyTree, PolyType} = clipperLib;
const file = name => fileURLToPath(new URL(name, import.meta.url));
const shape = JSON.parse(readFileSync(file('shape.json'), 'utf8'));

/** The reader (PBFGeometryParser) takes 4095 for the far edge of a tile, whatever `extent` says */
const Extent = 4096, Edge = 4095, Margin = 64;
/** Clipper counts in whole numbers: hundredths of a meter of the island */
const Unit = 100;
/** From the water. Meters */
const Beach = 26, Rocks = 14, Woods = 72;
const FirstId = 3_990_000_000;

const toPath = points => points.map(([x, z]) => ({X: Math.round(x * Unit), Y: Math.round(z * Unit)}));

function combine(type, subject, clip) {
	const clipper = new Clipper();
	const result = new Paths();
	const turned = paths => paths.map(path => Clipper.Orientation(path) ? path : [...path].reverse());

	clipper.AddPaths(turned(subject), PolyType.ptSubject, true);
	clipper.AddPaths(turned(clip), PolyType.ptClip, true);
	clipper.Execute(type, result, PolyFillType.pftNonZero, PolyFillType.pftNonZero);
	return result;
}

function grow(paths, meters, isOpen = false) {
	const offset = new ClipperOffset(2, 25);
	const result = new Paths();

	offset.AddPaths(paths, isOpen ? JoinType.jtMiter : JoinType.jtRound, isOpen ? EndType.etOpenButt : EndType.etClosedPolygon);
	offset.Execute(result, meters * Unit);
	return result;
}

const minus = (a, b) => combine(ClipType.ctDifference, a, b);
const common = (a, b) => combine(ClipType.ctIntersection, a, b);
const box = (x0, z0, x1, z1) => toPath([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);

const land = [toPath(shape.coast)];
const alongShore = kinds => {
	const lines = [];

	shape.coast.forEach(([x, z, kind], i) => {
		if (kinds.includes(kind)) lines.push(toPath([[x, z], shape.coast[(i + 1) % shape.coast.length]]));
	});
	return lines;
};
const beach = common(grow(alongShore(['sand', 'bar']), Beach, true), land);
const rocks = minus(common(grow(alongShore(['reef']), Rocks, true), land), beach);
const lake = [toPath(Array.from({length: 24}, (_, i) => {
	const {x, z, ax, az} = shape.lake, turn = i / 12 * Math.PI;
	return [x + ax * Math.cos(turn), z + az * Math.sin(turn)];
}))];
/** The town and the harbor lie at the south end: no woods there */
const town = [box(-330, -110, 260, 260)];
const woods = minus(minus(grow(land, -Woods), town), grow(lake, 14));
/** The quay, and the water in front of it */
const quay = common([box(48, 84, 100, 132)], land);
const basin = minus([box(60, 70, 170, 146)], land);

/** Up from the road round the island, through the town */
const trail = [[-14.6, 162], [0, -100], ...shape.trail];
const close = points => [...points, points[0]];
const areas = [
	{layer: 'natural', type: 'forest', tags: {leafType: 'broadleaved'}, paths: woods},
	{layer: 'natural', type: 'sand', paths: beach},
	{layer: 'natural', type: 'rock', paths: rocks},
	{layer: 'water', type: 'water', paths: lake},
	{layer: 'harbour', type: 'harbourLand', paths: quay, zooms: [16]},
	{layer: 'harbour', type: 'harbourBasin', paths: basin, zooms: [16]}
];
const lines = [
	{layer: 'highways', type: 'path', tags: {pathType: 'tertiary', width: shape.ring.width, lanes: 2, surface: 'asphalt'}, points: close(shape.ring.points)},
	{layer: 'highways', type: 'path', tags: {pathType: 'footway', width: 1.6}, points: trail},
	{layer: 'natural', type: 'waterway', tags: {waterwayType: 'stream', width: 6}, points: shape.stream.points}
];
[...areas, ...lines].forEach((feature, i) => feature.id = FirstId + i);

/** The parts of a line inside a rectangle */
function cutLine(points, [x0, y0, x1, y1]) {
	const parts = [];
	let part = null;

	for (let i = 1; i < points.length; i++) {
		const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
		let [from, to] = [0, 1];

		for (const [p, q] of [[ax - bx, ax - x0], [bx - ax, x1 - ax], [ay - by, ay - y0], [by - ay, y1 - ay]]) {
			if (p === 0 ? q < 0 : false) [from, to] = [1, 0];
			else if (p < 0) from = Math.max(from, q / p);
			else if (p > 0) to = Math.min(to, q / p);
		}

		if (from >= to) {
			part = null;
			continue;
		}

		const at = t => [ax + (bx - ax) * t, ay + (by - ay) * t];
		if (!part || from > 0) parts.push(part = [at(from)]);
		part.push(at(to));
		if (to < 1) part = null;
	}

	return parts;
}

const zigzag = v => v < 0 ? -v * 2 - 1 : v * 2;

/** Geometry of a vector tile out of rings or lines of whole numbers */
function getCommands(parts, isArea) {
	const out = [];
	let [x, y] = [0, 0];
	const move = ([toX, toY]) => {
		out.push(zigzag(toX - x), zigzag(toY - y));
		[x, y] = [toX, toY];
	};

	for (const [first, ...rest] of parts) {
		out.push(1 | 1 << 3);
		move(first);
		out.push(2 | rest.length << 3);
		rest.forEach(move);
		if (isArea) out.push(7 | 1 << 3);
	}

	return out;
}

const getTurn = ring => ring.reduce((sum, [x, y], i) => {
	const [nextX, nextY] = ring[(i + 1) % ring.length];
	return sum + (nextX - x) * (nextY + y);
}, 0);
const clean = points => points.filter(([x, y], i) => i === 0 || x !== points[i - 1][0] || y !== points[i - 1][1]);

function makeTile(zoom, tileX, tileY) {
	const toTile = ([x, z]) => {
		const [u, v] = toWorld(x, z);
		return [(u * 2 ** zoom - tileX) * Edge, (v * 2 ** zoom - tileY) * Edge];
	};
	const start = toTile([0, 0]);
	const step = toTile([1, 1]).map((v, i) => v - start[i]);
	const toIsland = (...at) => at.map((v, i) => (v - start[i]) / step[i]);
	const whole = [box(...toIsland(-Margin, -Margin), ...toIsland(Edge + Margin, Edge + Margin))];
	const layers = new Map();
	const add = ({layer: name, type, tags = {}, id}, kind, geometry) => {
		if (!layers.has(name)) layers.set(name, {name, features: [], keys: [], values: []});

		const layer = layers.get(name);
		const pairs = Object.entries({type, osmType: 1, osmId: id, ...tags}).flatMap(([key, value]) => {
			const isWhole = ['osmType', 'osmId', 'lanes'].includes(key);
			const text = `${isWhole} ${value}`;
			if (!layer.keys.includes(key)) layer.keys.push(key);
			let at = layer.values.findIndex(v => v.text === text);
			if (at === -1) at = layer.values.push({text, value, isWhole}) - 1;
			return [layer.keys.indexOf(key), at];
		});
		layer.features.push({pairs, kind, geometry});
	};
	const addArea = (feature, paths) => {
		// a tree: every outer ring with the holes in it
		const clipper = new Clipper(), tree = new PolyTree();
		clipper.AddPaths(paths, PolyType.ptSubject, true);
		clipper.AddPaths(whole, PolyType.ptClip, true);
		clipper.Execute(ClipType.ctIntersection, tree, PolyFillType.pftNonZero, PolyFillType.pftNonZero);

		const toRing = (node, isHole) => {
			const ring = clean(node.Contour().map(({X, Y}) => toTile([X / Unit, Y / Unit]).map(Math.round)));
			if (ring.length > 1 && String(ring[0]) === String(ring.at(-1))) ring.pop();
			// as the reader tells them apart (VectorTilePolygonHandler): outer ones below 0
			return ring.length < 3 || getTurn(ring) === 0 ? null : getTurn(ring) < 0 === isHole ? ring.reverse() : ring;
		};
		const rings = [];
		const visit = node => {
			for (const outer of node.Childs()) {
				const ring = toRing(outer, false);
				if (ring) rings.push(ring, ...outer.Childs().map(hole => toRing(hole, true)).filter(Boolean));
				outer.Childs().forEach(visit);
			}
		};
		visit(tree);
		if (rings.length) add(feature, 3, getCommands(rings, true));
	};

	addArea({layer: 'water', type: 'water', id: FirstId - 1}, minus(whole, land));

	for (const feature of areas) {
		if ((feature.zooms ?? [zoom]).includes(zoom)) addArea(feature, feature.paths);
	}

	if (zoom >= 14) {
		for (const feature of lines) {
			const parts = cutLine(feature.points.map(toTile), [-Margin, -Margin, Edge + Margin, Edge + Margin])
				.map(part => clean(part.map(point => point.map(Math.round)))).filter(part => part.length > 1);
			if (parts.length) add(feature, 2, getCommands(parts, false));
		}
	}

	const pbf = new Pbf();
	for (const layer of layers.values()) {
		pbf.writeMessage(3, (_, out) => {
			out.writeVarintField(15, 2);
			out.writeStringField(1, layer.name);
			for (const {pairs, kind, geometry} of layer.features) {
				out.writeMessage(2, (__, feature) => {
					feature.writePackedVarint(2, pairs);
					feature.writeVarintField(3, kind);
					feature.writePackedVarint(4, geometry);
				});
			}
			layer.keys.forEach(key => out.writeStringField(3, key));
			layer.values.forEach(({value, isWhole}) => out.writeMessage(4, (__, to) => {
				if (typeof value === 'string') to.writeStringField(1, value);
				else if (isWhole) to.writeSVarintField(6, value);
				else to.writeDoubleField(3, value);
			}));
			out.writeVarintField(5, Extent);
		});
	}

	return Buffer.from(pbf.finish());
}

const tiles = [13, 14, 15, 16].flatMap(zoom => [...tilesOf(zoom)]).map(([zoom, x, y]) => [zoom, x, y, makeTile(zoom, x, y)]);

writeArchive(file('map.pmtiles'), tiles, {type: 1, metadata: {name: 'island', description: 'A made-up island (#1031), not OpenStreetMap data'}});
console.log(tiles.length, 'map tiles,', (Scale / World * 2 ** 16 * 1000).toFixed(2), 'tiles of zoom 16 in a kilometer');
