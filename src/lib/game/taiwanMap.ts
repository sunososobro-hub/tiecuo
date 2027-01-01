// The towns of Taiwan for 「猜地點」 (#1100): the map one points at, and the name of where one was.
// The data is src/resources/taiwanTowns.json (TopoJSON); no DOM here.

export interface Topology {
	transform: {scale: [number, number] | number[]; translate: [number, number] | number[]};
	objects: {towns: {geometries: {type: string; arcs: any; properties: any}[]}};
	arcs: number[][][];
}

/** [lon, lat] */
export type Ring = [number, number][];

export interface Area {
	county: string;
	town: string;
	/** Every ring of every part: inside an odd number of them is inside the town */
	rings: Ring[];
	/** [west, south, east, north] */
	box: [number, number, number, number];
}

export function readTowns({transform: {scale, translate}, objects, arcs}: Topology): Area[] {
	const lines: Ring[] = arcs.map(arc => {
		let x = 0;
		let y = 0;

		return arc.map(([dx, dy]): [number, number] => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]);
	});
	// ~i is arc i run backwards; the first point of each next arc repeats the last one
	const ring = (parts: number[]): Ring => parts.flatMap((index, i) => {
		const line = index < 0 ? lines[~index].slice().reverse() : lines[index];

		return i === 0 ? line : line.slice(1);
	});

	return objects.towns.geometries.map(({type, arcs: parts, properties: [county, town]}) => {
		const polygons: number[][][] = type === 'Polygon' ? [parts] : type === 'MultiPolygon' ? parts : [];
		const rings = polygons.flatMap(polygon => polygon.map(ring));
		const box: Area['box'] = [Infinity, Infinity, -Infinity, -Infinity];

		for (const [lon, lat] of rings.flat()) {
			box[0] = Math.min(box[0], lon);
			box[1] = Math.min(box[1], lat);
			box[2] = Math.max(box[2], lon);
			box[3] = Math.max(box[3], lat);
		}

		return {county, town, rings, box};
	});
}

function isInRing(lon: number, lat: number, ring: Ring): boolean {
	let inside = false;

	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [xi, yi] = ring[i];
		const [xj, yj] = ring[j];

		if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) {
			inside = !inside;
		}
	}

	return inside;
}

/** 「宜蘭縣礁溪鄉」, or nothing at sea */
export function whereIs(areas: readonly Area[], lat: number, lon: number): string {
	const found = areas.find(({box: [west, south, east, north], rings}) =>
		lon >= west && lon <= east && lat >= south && lat <= north &&
		rings.reduce((inside, ring) => inside !== isInRing(lon, lat, ring), false));

	return found ? found.county + found.town : '';
}
