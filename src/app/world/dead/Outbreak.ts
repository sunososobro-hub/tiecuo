/**
 * What the dead do around the player on the map (#4): where they come from, whom they bite, and who turns later.
 * No drawing here; the rules of one of them are in `lib/game/dead`.
 */
import {createDead, Dead, DeadWorld, FightNoise, Prey, strikeDead, updateDead, WalkNoise, Weapon} from "../../../lib/game/dead";
import Crowd, {Walker} from "../people/Crowd";

/** 估：一群幾隻 */
const GroupSize = 4;
const SpawnNear = 25;
const SpawnFar = 45;
const Lost = 70;
/** A neighbour sees one coming this far and gets away, metres */
const FleeFrom = 6;
const PreyRange = 30;
const SpawnTries = 8;
const StillNoise = 1.5;
/** Walls stop them this far off, metres */
const Body = 0.3;

export interface Around {
	x: number;
	z: number;
	scale: number;
	seconds: number;
	/** Null when the player is not on foot, or dead */
	player: {moving: boolean; indoors: boolean} | null;
	night: boolean;
	light: {x: number; z: number} | null;
	/** Seconds in one day: a bitten neighbour turns after one */
	day: number;
	crowd: Crowd;
	/** Who of the crowd can be seen out in the street */
	isOut(walker: Walker): boolean;
	allows(x: number, z: number): boolean;
	push(x: number, z: number, radius: number): {x: number; z: number};
}

export default class Outbreak {
	public herd: Dead[] = [];
	/** Bitten neighbours, and the seconds they still have */
	public readonly sick: Map<string, number> = new Map();
	/** Neighbours who are dead or walking dead: they do not come out of their homes again */
	public readonly gone: Set<string> = new Set();
	private struckAgo: number = Infinity;
	/** How far off the last blow is heard, metres */
	private struckNoise: number = FightNoise;

	public constructor(private readonly looks: number, private readonly random: () => number = Math.random) {
	}

	/** Fills the streets around the point up to `size`, a group at a time, out of arm's reach */
	public gather(around: Around, size: number): void {
		const {x, z, scale} = around;
		this.herd = this.herd.filter(dead => Math.hypot(dead.x - x, dead.z - z) <= Lost * scale);

		for (let tries = 0; tries < SpawnTries && this.herd.length < size; tries++) {
			const angle = this.random() * Math.PI * 2;
			const distance = (SpawnNear + this.random() * (SpawnFar - SpawnNear)) * scale;
			const px = x + Math.cos(angle) * distance;
			const pz = z + Math.sin(angle) * distance;

			if (!around.allows(px, pz)) {
				continue;
			}

			for (let i = 0; i < GroupSize && this.herd.length < size; i++) {
				this.add(px + (this.random() - 0.5) * 3 * scale, pz + (this.random() - 0.5) * 3 * scale);
			}
		}
	}

	private add(x: number, z: number): void {
		this.herd.push(createDead(x, z, Math.floor(this.random() * this.looks), this.random() * Math.PI * 2));
	}

	/** @returns true when the player has just been bitten */
	public update(around: Around): boolean {
		const {x, z, scale, seconds, crowd, player} = around;
		this.struckAgo += seconds;

		const near = (walker: Walker): boolean => !walker.hidden && around.isOut(walker) &&
			Math.hypot(walker.x - x, walker.z - z) < PreyRange * scale;
		const neighbours = crowd.walkers.filter(walker => walker.resident && near(walker) && !this.sick.has(walker.resident.id));
		const prey: Prey[] = neighbours.map(walker => ({x: walker.x, z: walker.z, noise: walker.walking ? WalkNoise / 2 : StillNoise}));

		if (player) {
			const noise = this.struckAgo < 2 ? this.struckNoise : player.moving ? WalkNoise : StillNoise;
			// walls hide from the eyes, not from the ears
			prey.push({x, z, noise, hidden: player.indoors});
		}

		const world: DeadWorld = {scale, prey, light: around.light, night: around.night, allows: () => true};
		const bitten = updateDead(this.herd, world, seconds, this.random);
		let playerBitten = false;

		for (const at of bitten) {
			if (at < neighbours.length) {
				this.sick.set(neighbours[at].resident.id, around.day);
			} else {
				playerBitten = true;
			}
		}

		for (const dead of this.herd) {
			Object.assign(dead, around.push(dead.x, dead.z, Body * scale));
		}

		this.flee(neighbours, scale);
		this.turn(around);

		return playerBitten;
	}

	private flee(neighbours: Walker[], scale: number): void {
		for (const walker of neighbours) {
			const dead = this.herd.find(other => Math.hypot(other.x - walker.x, other.z - walker.z) < FleeFrom * scale);

			if (dead) {
				walker.heading = Math.atan2(walker.x - dead.x, walker.z - dead.z);
				walker.turning = undefined;
				walker.showing = undefined;
				walker.walking = true;
			}
		}
	}

	private turn({crowd, seconds, x, z, scale}: Around): void {
		for (const [id, left] of this.sick) {
			if (left > seconds) {
				this.sick.set(id, left - seconds);
				continue;
			}

			this.sick.delete(id);
			this.gone.add(id);
			const at = crowd.walkers.findIndex(walker => walker.resident?.id === id);

			if (at !== -1) {
				const walker = crowd.walkers[at];

				if (!walker.hidden) {
					this.add(walker.x, walker.z);
				}

				crowd.remove(at, x, z, scale);
			}
		}
	}

	/** A blow was swung, hit or miss: for a while the player is heard this far off, metres */
	public noise(reach: number): void {
		this.struckAgo = 0;
		this.struckNoise = reach;
	}

	/** A blow landing on one of the herd. True when it is down */
	public strike(target: Dead, weapon: Weapon, x: number, z: number, scale: number): boolean {
		return strikeDead(this.herd, target, weapon, x, z, scale);
	}
}
