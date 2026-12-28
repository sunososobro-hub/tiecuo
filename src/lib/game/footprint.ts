// The room a vehicle takes on the road, so that no two stand in each other (#541). Pure numbers

export interface Footprint {
	/** Middle of the vehicle, map units */
	x: number;
	z: number;
	heading: number;
	/** Meters */
	length: number;
	width: number;
}

export const ScooterWidth = 0.7;

/** Do two vehicles stand in each other, or nearer than `margin` metres */
export function isOverlapping(a: Footprint, b: Footprint, scale: number, margin: number = 0): boolean {
	const [dx, dz] = [(b.x - a.x) / scale, (b.z - a.z) / scale];

	// most of them are far off: farther than from middle to corner of both (#598)
	const far = (a.length + a.width + b.length + b.width) / 2 + margin * 2;

	// squared: every vehicle asks every other in every frame, and `Math.hypot` alone showed in the profile
	if (dx * dx + dz * dz > far * far) {
		return false;
	}

	// two rectangles are apart when they are apart along a side of one of them
	return [a.heading, a.heading + Math.PI / 2, b.heading, b.heading + Math.PI / 2].every(axis => {
		const reach = ({heading, length, width}: Footprint): number => (
			Math.abs(Math.cos(heading - axis)) * length / 2 + Math.abs(Math.sin(heading - axis)) * width / 2
		);

		return Math.abs(dx * Math.sin(axis) + dz * Math.cos(axis)) < reach(a) + reach(b) + margin;
	});
}

/** Going about the same way: crossing and oncoming ones are let be while they drive */
export function isSameWay(a: Footprint, b: Footprint): boolean {
	return Math.cos(a.heading - b.heading) > 0.5;
}

/** Is `b` in the way of `a`, which drives on: before it, going its way, and less than `gap` metres off */
export function isInTheWay(a: Footprint, b: Footprint, scale: number, gap: number): boolean {
	const [dx, dz] = [(b.x - a.x) / scale, (b.z - a.z) / scale];
	const long = (a.length + b.length) / 2 + gap;
	const wide = (a.width + b.width) / 2;

	// farther than the corner of the stretch looked at: no angles needed
	if (dx * dx + dz * dz >= long * long + wide * wide) {
		return false;
	}

	const ahead = dx * Math.sin(a.heading) + dz * Math.cos(a.heading);
	const aside = Math.abs(dx * Math.cos(a.heading) - dz * Math.sin(a.heading));
	// of two that see each other before them only one waits
	const behind = -dx * Math.sin(b.heading) - dz * Math.cos(b.heading);

	return isSameWay(a, b) && ahead > 0 && ahead > behind &&
		ahead < long && aside < wide;
}
