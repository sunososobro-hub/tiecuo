// The dead go up walls and in at windows (#770). Pure numbers: places are map units, `scale` is map units per metre.
// Nothing here flies: the height changes only along a wall that goes up higher, or on the way through a window. Every number is 估.
// 自己寫 climb：partmoor 沒有爬牆、翻窗的零件；要靠這張地圖的屋頂高度和窗洞

export interface Spot {
	x: number;
	z: number;
	/** Height of the feet */
	feet: number;
}

export interface Person extends Spot {
	/** 0 looks towards +x, as the walking person's */
	yaw: number;
}

export interface ClimbWorld {
	scale: number;
	ground(x: number, z: number): number | null;
	/** The highest roof over the point, or null under open sky */
	roof(x: number, z: number): number | null;
	/** No wall between two places at the height of the chest */
	isClear?(from: Spot, to: Spot): boolean;
	/** Stood in a room of a house, not in an arcade: nothing to climb from there, a door left open or not (#1308) */
	isInRoom?(at: Spot): boolean;
}

/** A way in or out: from where one is, through the hole, to the other side */
export interface Window {
	id: string;
	/** The middle of the hole, `feet` at its sill */
	hole: Spot;
	/** Where one lands */
	to: Spot;
	isWayOut: boolean;
}

export interface Climber {
	mode: 'foot' | 'wall' | 'roof' | 'down' | 'vault';
	/** On the wall: where it was begun, and where one gets up to */
	base: Spot;
	top: Spot;
	/** Through a window: from, over the sill, to; and how far, 0 to 1 */
	path: Spot[];
	share: number;
}

export const Climbing = {
	up: 3.2,
	down: 4.5,
	/** A wall this near ahead can be gone up */
	reach: 1.3,
	/** How far from the wall the middle of the body is */
	apart: 0.4,
	/** Lower than this is stepped up, not climbed */
	step: 0.8,
	/** Over the edge onto the roof */
	over: 0.5,
	/** A top narrower than about this is a wall or a ledge: nowhere to stand (#827) */
	wide: 0.6,
	vault: 0.8,
	/** How deep an arcade may be */
	arcade: 3.8
};

export const createClimber = (): Climber => ({mode: 'foot', base: null, top: null, path: [], share: 0});

const ahead = (at: Person, metres: number, scale: number): {x: number; z: number} => ({
	x: at.x + Math.cos(at.yaw) * metres * scale, z: at.z + Math.sin(at.yaw) * metres * scale
});

/** Is there something here that goes up higher than the feet can step */
const isTall = (world: ClimbWorld, x: number, z: number, feet: number): boolean => {
	const roof = world.roof(x, z);

	return roof !== null && roof > feet + Climbing.step * world.scale;
};

/** Is there room to stand up here: more of it farther on, and to one side at least. A garden wall has neither or only one */
function isRoomy(world: ClimbWorld, {x, z, yaw}: Person, height: number): boolean {
	const far = Climbing.wide * world.scale;
	const isLevel = (turn: number): boolean => {
		const roof = world.roof(x + Math.cos(yaw + turn) * far, z + Math.sin(yaw + turn) * far);

		return roof !== null && Math.abs(roof - height) < 2 * Climbing.step * world.scale;
	};

	return isLevel(0) && (isLevel(Math.PI / 2) || isLevel(-Math.PI / 2));
}

/** The wall ahead that can be gone up from here: where to hang on to it, and where one gets up to */
export function findWall(at: Person, world: ClimbWorld): {base: Spot; top: Spot} | null {
	const {scale} = world;

	// under a roof one is in a room, with nothing to go up, or in an arcade: up its front then
	if (isTall(world, at.x, at.z, at.feet)) {
		return world.isInRoom?.(at) ? null : findArcadeFront(at, world);
	}

	for (let far = 0.2; far <= Climbing.reach; far += 0.1) {
		const point = ahead(at, far, scale);

		if (!isTall(world, point.x, point.z, at.feet)) {
			continue;
		}

		const base = ahead(at, far - Climbing.apart, scale);
		const top = ahead(at, far + Climbing.over, scale);
		const height = world.roof(top.x, top.z);

		return height !== null && isRoomy(world, {...top, yaw: at.yaw, feet: height}, height) ?
			{base: {...base, feet: at.feet}, top: {...top, feet: height}} : null;
	}

	return null;
}

/** From under the floors above, facing the house: out behind one's back to where the sky is, and up from there */
function findArcadeFront(at: Person, world: ClimbWorld): {base: Spot; top: Spot} | null {
	const {scale} = world;

	for (let back = 0.2; back <= Climbing.arcade; back += 0.2) {
		const point = ahead(at, -back, scale);

		if (isTall(world, point.x, point.z, at.feet)) {
			continue;
		}

		const base = {...ahead(at, -back - Climbing.apart, scale), feet: at.feet};
		const top = ahead(at, Climbing.over - back, scale);
		const height = world.roof(top.x, top.z);

		// a wall between: that was a room
		const isUp = height !== null && isRoomy(world, {...top, yaw: at.yaw, feet: height}, height);

		return isUp && world.isClear?.(at, base) ? {base, top: {...top, feet: height}} : null;
	}

	return null;
}

/** From a roof, over the edge that one looks at: where one comes down */
export function findDrop(at: Person, world: ClimbWorld): Spot | null {
	const point = ahead(at, Climbing.reach, world.scale);
	const ground = world.ground(point.x, point.z);
	const roof = world.roof(point.x, point.z);

	if (ground === null) {
		return null;
	}

	const feet = Math.max(ground, roof ?? ground);

	return feet < at.feet - 1.5 * world.scale ? {...point, feet} : null;
}

/** Stood on a roof, and not only on the ground */
export const isOnRoof = (at: Spot, world: ClimbWorld): boolean => {
	const ground = world.ground(at.x, at.z);
	const roof = world.roof(at.x, at.z);

	return roof !== null && ground !== null && roof > ground + 1.5 * world.scale && Math.abs(roof - at.feet) < Climbing.step * world.scale;
};

export function vaultThrough(climber: Climber, at: Spot, {hole, to}: Window): void {
	Object.assign(climber, {mode: 'vault', share: 0, path: [{x: at.x, z: at.z, feet: at.feet}, hole, to]});
}

/** The way down the wall, from hanging on it */
export function letDown(climber: Climber): void {
	if (climber.mode === 'wall') {
		climber.mode = 'down';
	}
}

/**
 * One step. Where the person is put, or null when they walk on their own (on the ground or on a roof)
 * @param isHeld the climb button or key is down
 */
export function stepClimb(climber: Climber, at: Person, isHeld: boolean, world: ClimbWorld, seconds: number): Spot | null {
	const {scale} = world;

	if (climber.mode === 'vault') {
		climber.share = Math.min(1, climber.share + seconds / Climbing.vault);
		const i = climber.share < 0.5 ? 0 : 1;
		const share = climber.share * 2 - i;
		const [a, b] = [climber.path[i], climber.path[i + 1]];
		const spot = {x: a.x + (b.x - a.x) * share, z: a.z + (b.z - a.z) * share, feet: a.feet + (b.feet - a.feet) * share};

		if (climber.share === 1) {
			climber.mode = 'foot';
		}

		return spot;
	}

	if (climber.mode === 'wall') {
		const feet = at.feet + (isHeld ? Climbing.up * scale * seconds : 0);

		if (feet >= climber.top.feet) {
			climber.mode = 'roof';

			return climber.top;
		}

		return {x: climber.base.x, z: climber.base.z, feet};
	}

	if (climber.mode === 'down') {
		const feet = at.feet - Climbing.down * scale * seconds;

		if (feet <= climber.base.feet) {
			climber.mode = 'foot';

			return climber.base;
		}

		return {x: climber.base.x, z: climber.base.z, feet};
	}

	// walked off the edge
	if (climber.mode === 'roof' && !isOnRoof(at, world)) {
		climber.mode = 'foot';
	}

	if (!isHeld) {
		return null;
	}

	const wall = findWall(at, world);

	if (wall) {
		Object.assign(climber, {mode: 'wall', base: wall.base, top: wall.top});

		return wall.base;
	}

	if (climber.mode === 'roof') {
		const below = findDrop(at, world);

		if (below) {
			Object.assign(climber, {mode: 'down', base: below});

			return {x: below.x, z: below.z, feet: at.feet};
		}
	}

	return null;
}

/** The roof under the feet of one who got up there, to stand on */
export function getRoofFloor(climber: Climber, x: number, z: number, feet: number, world: ClimbWorld): number | null {
	const roof = climber.mode === 'roof' ? world.roof(x, z) : null;

	return roof !== null && roof <= feet + Climbing.step * world.scale ? roof : null;
}

/** A house that stands higher than the roof one is on is a wall */
export const blocksOnRoof = (climber: Climber, x: number, z: number, feet: number, world: ClimbWorld): boolean => (
	climber.mode === 'roof' && isTall(world, x, z, feet)
);
