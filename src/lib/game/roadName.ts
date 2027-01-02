// What stands under the small map (#1401): the number or the name of the road one is on, and the town

export interface NamedRoad {
	/** Parts of a tile, east and south */
	lines: [number, number][][];
	/** 「7乙」, several with a semicolon; '' without */
	ref: string;
	name: string;
}

/** The nearest one with a name within `reach`, in the same units as the lines */
export function findRoadName(roads: readonly NamedRoad[], x: number, y: number, reach: number): string {
	let best = '';
	let least = reach;

	for (const {lines, ref, name} of roads) {
		for (const line of lines) {
			for (let i = 1; i < line.length; i++) {
				const [ax, ay] = line[i - 1];
				const [dx, dy] = [line[i][0] - ax, line[i][1] - ay];
				const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
				const away = Math.hypot(ax + dx * t - x, ay + dy * t - y);

				if (away < least) {
					least = away;
					best = describeRoad(ref, name);
				}
			}
		}
	}

	return best;
}

/** 「台 7 乙」 is how people say it; on the map it is 台7乙線 or the bare number */
function describeRoad(ref: string, name: string): string {
	const [number] = ref.split(';');
	const known = /^(台|臺|縣|市|鄉|區)?\s*(\d+)\s*([甲乙丙丁戊己庚辛])?線?$/.exec(number.trim());

	return known?.[1] ? [known[1].replace('臺', '台'), known[2], known[3]].filter(Boolean).join(' ') : name || number.trim();
}

/** 「台 7 乙・桃園市復興區」 */
export const joinPlace = (road: string, town: string): string => [road, town].filter(Boolean).join('・');
