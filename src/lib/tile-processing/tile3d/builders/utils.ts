import Vec2 from "~/lib/math/Vec2";
import {OMBBResult, StraightSkeletonResult} from "~/lib/tile-processing/tile3d/builders/Tile3DMultipolygon";
import MathUtils from "~/lib/math/MathUtils";

export function colorToComponents(color: number): [number, number, number] {
	return [
		color >> 16,
		color >> 8 & 0xff,
		color & 0xff
	];
}

export function signedDstToLine(point: Vec2, line: [Vec2, Vec2]): number {
	const lineVector = Vec2.sub(line[1], line[0]);
	const pointVector = Vec2.sub(point, line[0]);
	const cross = lineVector.x * pointVector.y - lineVector.y * pointVector.x;
	const lineLength = Math.hypot(lineVector.x, lineVector.y);

	return cross / lineLength;
}

export function getNearestDirection(angle: number): number {
	const normalizedAngle = MathUtils.toDeg(MathUtils.normalizeAngle(MathUtils.toRad(angle)));

	if (normalizedAngle >= 45 && normalizedAngle < 135) {
		return 90;
	}

	if (normalizedAngle >= 135 && normalizedAngle < 225) {
		return 180;
	}

	if (normalizedAngle >= 225 && normalizedAngle < 315) {
		return 270;
	}

	return 0;
}

export function getRotationVectorsFromOMBB(
	ombb: OMBBResult,
	orientation: 'along' | 'across',
	direction: number
): {
	origin: Vec2;
	rotVector0: Vec2;
	rotVector1: Vec2;
} {
	let ombbOrigin = ombb[0];
	let rotVector0 = Vec2.sub(ombb[3], ombbOrigin);
	let rotVector1 = Vec2.sub(ombb[1], ombbOrigin);

	if (typeof direction === 'number') {
		const currentAngle = Vec2.angleClockwise(new Vec2(1, 0), rotVector0);
		const rotation = getNearestDirection(direction - MathUtils.toDeg(currentAngle));

		if (rotation !== 0) {
			let diff = rotation;

			if (diff < 0) {
				diff += 360;
			}

			const originIndex = Math.floor(diff / 90); // floor just to be sure
			const rotVector0Index = (originIndex + 3) % 4;
			const rotVector1Index = (originIndex + 1) % 4;

			ombbOrigin = ombb[originIndex];
			rotVector0 = Vec2.sub(ombb[rotVector0Index], ombbOrigin);
			rotVector1 = Vec2.sub(ombb[rotVector1Index], ombbOrigin);
		}
	} else if (typeof orientation === 'string') {
		const rotVector0Length = Vec2.getLength(rotVector0);
		const rotVector1Length = Vec2.getLength(rotVector1);

		if (
			(rotVector0Length > rotVector1Length && orientation === 'along') ||
			(rotVector0Length < rotVector1Length && orientation === 'across')
		) {
			ombbOrigin = ombb[1];
			rotVector0 = Vec2.sub(ombb[0], ombbOrigin);
			rotVector1 = Vec2.sub(ombb[2], ombbOrigin);
		}
	}

	return {
		origin: ombbOrigin,
		rotVector0,
		rotVector1,
	};
}
