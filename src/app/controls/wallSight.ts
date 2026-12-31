// The camera behind the person looks over a low wall in front of them (#950): partmoor's `sight` says how far to raise it, this
// file what is in the way, how often that is asked for and how it is smoothed. Meters
import '../../../partmoor/sight/sight.js';
import {createSolid, getCrossed, SightWall} from "./gardenWalls";

const {findSightLift, easeSight} = Partmoor;

interface Point {
	x: number;
	y: number;
	z: number;
}

/** What is around the person */
export interface SightWorld {
	getWalls(): SightWall[];
	/** The highest roof over the point, or null */
	getRoof(x: number, z: number): number | null;
	getGround(x: number, z: number): number | null;
}

/** What is to be seen: the chest of somebody who stands so far behind the wall. As many as can be */
const Behind = [4, 2.8, 1.8, 1.2];
const Standing = 0.9;
/** Below the eyes: the chest of the person, which the camera follows */
const Chest = 0.4;
/** A wall farther ahead than this hides little of the way */
const Ahead = 3.5;
/** So far around the eyes the walls have to be known */
export const SightReach = 4.5;
/** Above the feet. What is higher is a wall that nobody looks over */
export const LowWallTop = 2.4;
/** At most so much higher: over a wall in front the person has to stay in the picture, over one behind they are what is looked for */
const [MostLift, MostLiftBehind] = [1.2, 1.4];
/** Of what would keep the person where they are in the picture: with less the wall goes down with them, and the way behind it comes in */
const TiltShare = 0.65;
/** Asked so many times a second, eased in between: each time takes up to two thousand looks at the walls */
const AskSeconds = 0.15;
const Ease = {inSeconds: 0.3, outSeconds: 0.5};
/** The camera stays this much before a high wall */
const CameraRoom = 0.2;
/** Nearer to each other than this the two faces before and behind are those of one wall, which one just walks through */
const Thickness = 1;

const go = ({x, z}: {x: number; z: number}, yaw: number, far: number): {x: number; z: number} => ({x: x + Math.cos(yaw) * far, z: z + Math.sin(yaw) * far});

/** How far back the camera may go: not behind a garden wall that is too high to look over */
export function getRoomBehind(walls: SightWall[], eye: Point, feet: number, yaw: number, most: number): number {
	const getNearest = (to: number, least: number): number => Math.min(
		Infinity, ...getCrossed(walls, eye, go(eye, yaw, to)).filter(({top}) => top > least).map(({far}) => far)
	);
	const behind = getNearest(-most - CameraRoom, feet + LowWallTop);

	return behind === Infinity || behind + getNearest(Thickness, feet) < Thickness ? most : Math.max(0, behind - CameraRoom);
}

export default class WallSight {
	/** How much higher the camera is now, and how much farther down it looks */
	public lift: number = 0;
	public tilt: number = 0;
	private wanted: {lift: number; tilt: number} = {lift: 0, tilt: 0};
	private wait: number = 0;

	public reset(): void {
		this.lift = this.tilt = this.wait = 0;
		this.wanted = {lift: 0, tilt: 0};
	}

	/**
	 * @param camera where the camera would be without this
	 * @param share 1 behind the person, 0 through their eyes or while they aim
	 */
	public update(
		camera: Point, eye: Point, feet: number, yaw: number, share: number, most: number, world: SightWorld | null, deltaTime: number
	): void {
		this.wait -= deltaTime;

		if (this.wait <= 0) {
			this.wait = AskSeconds;
			this.wanted = world && share > 0 ? this.find(camera, eye, feet, yaw, world) : {lift: 0, tilt: 0};
		}

		this.lift = easeSight(this.lift, this.wanted.lift * share, deltaTime, Ease);
		// as far down as one may look (#827), the person then stands a little lower in the picture
		this.tilt = easeSight(this.tilt, Math.min(Math.max(0, most), this.wanted.tilt * share), deltaTime, Ease);
	}

	private find(camera: Point, eye: Point, feet: number, yaw: number, world: SightWorld): {lift: number; tilt: number} {
		const none = {lift: 0, tilt: 0};
		const walls = world.getWalls();
		const ahead = getCrossed(walls, eye, go(eye, yaw, Ahead));
		// a house behind the garden wall: there is nothing to see over it
		const isLow = ahead.length > 0 && ahead.every(({top}) => top < feet + LowWallTop);

		if (!isLow && getCrossed(walls, eye, camera).length === 0) {
			return none;
		}

		const wall = Math.max(...ahead.map(({far}) => far));
		const targets = [{x: eye.x, y: eye.y - Chest, z: eye.z}, ...(isLow ? Behind : []).map(far => {
			const {x, z} = go(eye, yaw, wall + far);

			return {x, y: (world.getGround(x, z) ?? feet) + Standing, z};
		})];
		const [isBefore, isBehind] = [createSolid(walls, camera, eye), createSolid(walls, eye, targets[targets.length - 1])];
		// not up into an awning or an arcade
		const roof = world.getRoof(camera.x, camera.z);
		const {lift, tilt} = findSightLift(camera, targets, (x, y, z) => (
			isBefore(x, y, z) || isBehind(x, y, z) || roof !== null && roof > camera.y && y > roof - 0.3
		), {maxLift: isLow ? MostLift : MostLiftBehind, maxPull: 0});

		return lift > 0 ? {lift, tilt: tilt * TiltShare} : none;
	}
}
