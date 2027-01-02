import getActionDock from "../story/ActionDock";
import type {InfectionKit, InfectionPart, InfectionStep} from "./parts";
import {
	blocksOnRoof, ClimbWorld, createClimber, findDrop, findWall, getRoofFloor, letDown, Person, Spot, stepClimb, vaultThrough, Window
} from "../../../lib/game/climb";
import {alarm, Infection, InfectionWorld, offTrail} from "../../../lib/game/infection";
import {glassBursts} from "../../../lib/game/glassBursts";
import createLandingGround from "./createLandingGround";
import {findLanding, findOpenYaw} from "../../../lib/game/windowLanding";

/** The others come after from this far, when they can see where it begins, metres */
const FollowFrom = 30;
/** A point of the trail for so many metres */
const TrailStep = 0.4;
const TrailMost = 800;

/** Walls and windows for the player who is one of the dead, and for those who come after (#770) */
export default class ZombieMoves implements InfectionPart {
	public readonly help = {keys: '按住 G 爬牆', touch: '靠牆按住「爬」'};
	private readonly climber = createClimber();
	private isHeld: boolean = false;
	private trail: Spot[] = null;
	private readonly broken: Set<string> = new Set();
	/** Windows looked at already: where one comes down, or null for one with no room behind it (#855) */
	private readonly landings: Map<string, Spot | null> = new Map();
	/** Who has been up this trail: not to be sent along it again */
	private readonly followed: WeakMap<object, Spot[]> = new WeakMap();
	private isVaulting: boolean = false;
	/** The window in reach in this step, or null */
	private opening: Window | null = null;
	private readonly hold = {press: (isDown: boolean): void => {
		this.isHeld = isDown;
	}};

	private readonly controls: InfectionKit['place']['controls'];
	private readonly getHeight: InfectionKit['place']['getHeight'];

	public constructor(private readonly kit: InfectionKit) {
		this.controls = kit.place.controls;
		this.getHeight = kit.place.getHeight;
		const {climber} = this;
		Object.assign(kit.body, {
			isOnFoot: () => climber.mode === 'foot',
			isClimbing: () => climber.mode !== 'foot' && climber.mode !== 'roof',
			window: () => this.opening && {
				label: this.getLabel(this.opening),
				go: ({game, world: {scale}}: InfectionStep): void => {
					const hole = this.goThrough(game, this.opening, scale);

					if (hole) {
						kit.body.flush(hole, scale);
					}
				}
			}
		});
	}

	private createWorld(scale: number): ClimbWorld {
		const {collision} = this.controls;
		const chest = ({x, z, feet}: Spot): {x: number; y: number; z: number} => ({x, y: feet + 1.2 * scale, z});

		return {
			scale, ground: this.getHeight, roof: (x, z): number => collision.getRoofHeight(x, z),
			isClear: (from, to): boolean => collision.isClear(chest(from), chest(to)),
			isInRoom: ({x, z, feet}): boolean => collision.isInRoom(x, z, feet)
		};
	}

	public look({game, world, isRiding}: InfectionStep): void {
		this.opening = game.isOver || isRiding ? null : this.step(game, world, world.scale);

		if (isRiding) {
			this.hide();
		}
	}

	/** Each frame of play. The window in reach, if any */
	private step(game: Infection, world: InfectionWorld, scale: number): Window | null {
		const {controls, climber} = this;
		const climbing = this.createWorld(scale);
		controls.setMover({
			move: (at, seconds) => stepClimb(climber, at, this.isHeld, climbing, seconds),
			floor: (x, z, feet) => getRoofFloor(climber, x, z, feet, climbing),
			blocks: (x, z, feet) => blocksOnRoof(climber, x, z, feet, climbing)
		});

		const {x, z} = controls.personPosition;
		const feet = controls.feetHeight;

		if (feet === null) {
			return null;
		}

		const at: Person = {x, z, feet, yaw: controls.walkYaw};

		// down on the other side: not with the nose to a wall
		if (this.isVaulting && climber.mode !== 'vault') {
			const ground = createLandingGround(controls.collision, feet, scale);
			controls.turnView(findOpenYaw(at, at.yaw, ground, scale) - at.yaw, 0);
		}

		this.isVaulting = climber.mode === 'vault';
		this.follow(game, world, at, climbing);

		const dock = getActionDock();
		const isFree = climber.mode === 'foot' || climber.mode === 'roof';
		const canDrop = climber.mode === 'roof' && !findWall(at, climbing) && findDrop(at, climbing) !== null;
		const label = climber.mode === 'wall' || isFree && findWall(at, climbing) ? '爬' : canDrop ? '爬下' : null;
		// a button that goes away while held would never be let go
		dock.show('G', label ?? (this.isHeld ? '爬' : null), () => {}, false, this.hold);
		dock.show('Z', climber.mode === 'wall' ? '下來' : null, () => letDown(climber));

		const window = climber.mode === 'vault' || climber.mode === 'down' ? null : controls.collision.findWindow(x, z, feet);

		return window && this.withLanding(window, scale);
	}

	/** The window with a landing that one can walk on from, or null: there is no getting through this one */
	private withLanding(window: Window, scale: number): Window | null {
		const key = `${window.id}:${window.isWayOut}`;

		if (!this.landings.has(key)) {
			const {to, isWayOut} = window;
			const feet = isWayOut ? this.getHeight(to.x, to.z) ?? to.feet : to.feet;
			const ground = createLandingGround(this.controls.collision, feet, scale, !isWayOut);
			const spot = findLanding(to, ground, scale);
			this.landings.set(key, spot && {...spot, feet: to.feet});
		}

		const to = this.landings.get(key);

		return to && {...window, to};
	}

	private getLabel({id}: Window): string {
		return this.broken.has(id) ? '翻窗' : '破窗';
	}

	/** Breaks it the first time, then over the sill. Where the glass broke, if it did */
	private goThrough(game: Infection, window: Window, scale: number): {x: number; z: number} | null {
		let hole: Window['hole'] = null;
		const {controls} = this;
		const {x, z} = controls.personPosition;

		if (!this.broken.has(window.id)) {
			this.broken.add(window.id);
			controls.playCue('glass_break');
			const {to} = window;
			hole = window.hole;
			glassBursts.push({
				x: hole.x, y: hole.feet + 0.6 * scale, z: hole.z, floor: window.isWayOut ? this.getHeight(to.x, to.z) ?? to.feet : to.feet,
				dx: (to.x - hole.x) / (Math.hypot(to.x - hole.x, to.z - hole.z) || 1),
				dz: (to.z - hole.z) / (Math.hypot(to.x - hole.x, to.z - hole.z) || 1), scale
			});
			alarm(game, hole, scale);
			this.kit.body.holes.push({a: {x, z, feet: controls.feetHeight}, hole, b: to});
		} else {
			// over what was broken before (#781)
			controls.playCue('glass_crunch');
		}

		vaultThrough(this.climber, {x, z, feet: controls.feetHeight}, window);

		return hole;
	}

	/** Where the player goes off the street is remembered, and the others who see it go the same way */
	private follow(game: Infection, world: InfectionWorld, at: Person, climbing: ClimbWorld): void {
		const {scale} = climbing;
		const ground = this.getHeight(at.x, at.z) ?? at.feet;
		const roof = climbing.roof(at.x, at.z);
		const isOff = this.climber.mode !== 'foot' || at.feet - ground > 0.6 * scale || roof !== null && roof > at.feet + scale;
		const spot: Spot = {x: at.x, z: at.z, feet: at.feet};

		if (this.trail) {
			const last = this.trail[this.trail.length - 1];

			if (this.trail.length < TrailMost && (!isOff || Math.hypot(spot.x - last.x, spot.feet - last.feet, spot.z - last.z) > TrailStep * scale)) {
				this.trail.push(spot);
			}
		} else if (isOff && this.climber.mode !== 'foot') {
			const {mode, base} = this.climber;
			this.trail = [mode === 'wall' && base ? {...base} : spot];
		}

		if (!this.trail) {
			return;
		}

		for (const one of game.turned) {
			if (!one.trail && one.y === undefined && one.rising <= 0 && this.followed.get(one) !== this.trail &&
				Math.hypot(one.x - this.trail[0].x, one.z - this.trail[0].z) < FollowFrom * scale && world.canSee(one, this.trail[0])) {
				one.trail = {points: this.trail, next: 0};
				this.followed.set(one, this.trail);
			}
		}

		if (!isOff) {
			this.trail = null;
		}

		for (const one of game.turned) {
			// at the end of a trail that is over, and down: on its own again
			if (one.trail && one.trail.points !== this.trail && one.trail.next >= one.trail.points.length) {
				offTrail(one, world);
			}
		}
	}

	/** Taken elsewhere (#904): off the wall or the roof, the trail behind ends */
	public leave(): void {
		Object.assign(this.climber, createClimber());
		this.trail = null;
		this.isVaulting = false;
		this.hide();
	}

	/** Not playing just now */
	public hide(): void {
		this.isHeld = false;
		this.controls.setMover(null);
		const dock = getActionDock();
		dock.hide('G');
		dock.hide('Z');
	}
}
