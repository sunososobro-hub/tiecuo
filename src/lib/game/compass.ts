/** One mark on the compass strip: a cardinal label at its bearing, degrees clockwise from north */
export interface CompassMark {
	label: string;
	/** Where it sits on the strip, -1 (left edge) to 1 (right edge); outside that it is not shown */
	at: number;
	isNorth: boolean;
}

const Cardinals: [number, string][] = [
	[0, '北'], [45, '東北'], [90, '東'], [135, '東南'],
	[180, '南'], [225, '西南'], [270, '西'], [315, '西北']
];

/** How much of the circle the strip shows, degrees either side of straight ahead */
export const CompassHalfSpan = 90;

/**
 * The marks to draw for someone facing `heading` (degrees clockwise from north, as `getViewpoint` gives):
 * each cardinal within the span, placed by how far it is from straight ahead. Facing north puts 北 in the
 * middle, 東 at the right edge and 西 at the left.
 */
export function compassMarks(heading: number): CompassMark[] {
	const marks: CompassMark[] = [];

	for (const [bearing, label] of Cardinals) {
		const off = ((bearing - heading + 540) % 360) - 180;

		if (Math.abs(off) <= CompassHalfSpan) {
			marks.push({label, at: off / CompassHalfSpan, isNorth: bearing === 0});
		}
	}

	return marks.sort((a, b) => a.at - b.at);
}
