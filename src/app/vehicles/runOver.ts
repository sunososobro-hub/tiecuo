// Who a vehicle runs into, and what that does (#546). Numbers only: no drawing
import {Tuning} from "~/lib/game/tuning";
import {DriveState, getDistanceToVehicle, VehicleSpec} from "./drive";

/** 估：half the width of a body, metres; slower than `Touch`, m/s, nobody is knocked over */
const Body = 0.3;
const Touch = 1.5;
/** 估：so many at once are worth a slow moment, and so long after the last one is the first of a new run, seconds */
const Group = 3;
const GroupWithin = 0.25;
const Quiet = 5;
/** 估：not two slow moments closer than this, seconds */
const SlowAgain = 2;
/** Of its speed a vehicle keeps at least, however many it goes through at once */
const Least = 0.8;

export interface RunHit<T> {
	target: T;
	/** Fast enough to kill; else it only goes down and gets up again */
	isDead: boolean;
	/** How it flies, metres per second, +y up */
	push: {x: number; y: number; z: number};
}

export function findRunOver<T extends {x: number; z: number}>(
	targets: readonly T[], pose: DriveState, spec: VehicleSpec, scale: number
): RunHit<T>[] {
	const [sin, cos] = [Math.sin(pose.heading), Math.cos(pose.heading)];
	const {speed, slide = 0} = pose;
	const [vx, vz] = [sin * speed + cos * slide, cos * speed - sin * slide];
	const fast = Math.hypot(vx, vz);

	if (fast < Touch) {
		return [];
	}

	return targets.filter(({x, z}) => (
		getDistanceToVehicle(pose, spec, x, z, scale) <= Body &&
		// only what it moves towards: backing away from one does nothing to it
		(x - pose.x) * vx + (z - pose.z) * vz > 0
	)).map(target => {
		// to the side it was hit on
		const side = Math.sign((target.x - pose.x) * cos - (target.z - pose.z) * sin) || 1;
		const aside = side * Math.min(2.5, 0.5 + fast * 0.12);

		return {
			target,
			isDead: fast >= Tuning.game.runKillSpeed,
			push: {x: vx * 0.9 + cos * aside, y: Math.min(5, 0.8 + fast * 0.22), z: vz * 0.9 - sin * aside}
		};
	});
}

/** What is left of the speed after so many, as a share */
export const getRunSpeed = (count: number): number => Math.max(Least, (1 - Tuning.game.runDrag) ** count);

/** When time goes slow for a moment: the first one of a run, or a whole group at once, never one after another */
export class RunStreak {
	private lastAt: number = -Infinity;
	private slowAt: number = -Infinity;
	private group: number = 0;

	/** @param now seconds. @returns whether this one is worth the slow moment */
	public add(count: number, now: number): boolean {
		const isFirst = now - this.lastAt > Quiet;
		const before = now - this.lastAt <= GroupWithin ? this.group : 0;
		this.group = before + count;
		this.lastAt = now;

		if (!(isFirst || before < Group && this.group >= Group) || now - this.slowAt < SlowAgain) {
			return false;
		}

		this.slowAt = now;

		return true;
	}
}
