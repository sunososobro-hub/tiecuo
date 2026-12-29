// One who stands between the camera and the player, or right on him, hides the whole picture: not drawn (#855)

/** Metres: so near the line from the camera to the player, and so much higher or lower at the most */
const Beside = 0.55;
const Storey = 1.8;

interface Body {
	x: number;
	y: number;
	z: number;
	yaw: number;
	/** How far the camera is behind, 0 through one's own eyes */
	cameraDistance: number;
}

export default function isBeforeCamera(body: Body | null | undefined, one: {x: number; z: number}, y: number, scale: number): boolean {
	if (!body || Math.abs(y - body.y) > Storey * scale) {
		return false;
	}

	const [bx, bz] = [-Math.cos(body.yaw) * body.cameraDistance, -Math.sin(body.yaw) * body.cameraDistance];
	const [dx, dz] = [one.x - body.x, one.z - body.z];
	const share = Math.max(0, Math.min(1, (dx * bx + dz * bz) / (bx * bx + bz * bz || 1)));

	return Math.hypot(dx - bx * share, dz - bz * share) < Beside * scale;
}
