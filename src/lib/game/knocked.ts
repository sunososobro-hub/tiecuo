// A light thing that a vehicle ran into flies off, tumbles and comes to lie on its side (#529). Pure numbers: no drawing.
// 自己寫 knocked：partmoor 的 `ragdoll` 是給有骨頭的人用的，三角錐只要一顆會滾的東西

export interface Knocked {
	/** Its middle, map units */
	x: number;
	y: number;
	z: number;
	/** Metres per second */
	vx: number;
	vy: number;
	vz: number;
	/** The way it faced */
	heading: number;
	/** How far it has rolled over, radians, about the level axis across `way` */
	tumble: number;
	spin: number;
	/** The way it rolls, as atan2(dx, dz) */
	way: number;
	/** Metres: half its height, and half its width */
	tall: number;
	wide: number;
	/** Map units in a metre */
	scale: number;
	age: number;
	isDown: boolean;
}

const Gravity = 9.81;
/** 估：share of the fall that comes back, and of the run that is left after each bounce */
const Bounce = 0.35;
const Rub = 0.65;

/** @param way the way the vehicle pushes, as atan2(dx, dz). `speed` of the vehicle, m/s. `chance` 0 to 1, for how it differs */
export function knock(
	thing: Pick<Knocked, 'x' | 'y' | 'z' | 'heading' | 'tall' | 'wide' | 'scale'>, way: number, speed: number, chance: number
): Knocked {
	const fast = speed * (0.9 + chance * 0.4);

	return {
		...thing, way, vx: Math.sin(way) * fast, vz: Math.cos(way) * fast, vy: Math.min(5, 1.5 + speed * 0.18 * (0.6 + chance)),
		tumble: 0, spin: 3 + speed * 0.6, age: 0, isDown: false
	};
}

export function stepKnocked(thing: Knocked, seconds: number, getGround: (x: number, z: number) => number | null): void {
	thing.age += seconds;

	if (thing.isDown) {
		return;
	}

	// a wall is not asked for: it is a cone, and it is gone in a moment
	const {scale} = thing;
	thing.vy -= Gravity * seconds;
	thing.x += thing.vx * scale * seconds;
	thing.y += thing.vy * scale * seconds;
	thing.z += thing.vz * scale * seconds;
	thing.tumble += thing.spin * seconds;

	const ground = getGround(thing.x, thing.z);

	if (ground === null) {
		thing.isDown = true;

		return;
	}

	// how far its middle is above what it touches the ground with, as it is turned now
	const [sin, cos] = [Math.abs(Math.sin(thing.tumble)), Math.abs(Math.cos(thing.tumble))];
	const least = ground + (cos * thing.tall + sin * thing.wide) * scale;

	if (thing.y > least) {
		return;
	}

	thing.y = least;

	// still on its way up: only its edge touches
	if (thing.vy > 0) {
		return;
	}

	thing.vx *= Rub;
	thing.vz *= Rub;
	thing.spin *= Rub;

	if (thing.vy < -1) {
		thing.vy *= -Bounce;

		return;
	}

	// rolls out onto its side: the nearest quarter turn that is not upright
	thing.vy = 0;
	const side = (Math.round(thing.tumble / Math.PI - 0.5) + 0.5) * Math.PI;
	thing.tumble += (side - thing.tumble) * (1 - Math.exp(-12 * seconds));

	if (Math.hypot(thing.vx, thing.vz) < 0.1 && Math.abs(side - thing.tumble) < 0.02) {
		thing.isDown = true;
	}
}
