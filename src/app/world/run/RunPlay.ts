// 「跑山計分」 (#1442): puts the player on a motorcycle at the start of a way, counts down, tells partmoor's `course` where the motorcycle is
// and what happens to it, and shows the result. The numbers and words are src/lib/game/run.ts. Only loaded in this mode, by systems/RunSystem.ts

import type SystemManager from "../../SystemManager";
import ControlsSystem from "../../systems/ControlsSystem";
import RideSystem, {Owned, RideWatcher} from "../../systems/RideSystem";
import SceneSystem from "../../systems/SceneSystem";
import StreetSystem from "../../systems/StreetSystem";
import TerrainSystem from "../../systems/TerrainSystem";
import TileSystem from "../../systems/TileSystem";
import Menu, {playHomeNext, reloadOffIsland} from "../../menu/menuState";
import {isStreetBuilt} from "../../menu/entering";
import GenericInstancedObject from "../../objects/GenericInstancedObject";
import ModelManager from "../../objects/models/ModelManager";
import getActionDock from "../story/ActionDock";
import {getRideHelpLevel} from "../../rideHelpChoice";
import {HelpLevel, HelpLevels} from "../../../lib/game/rideHelp";
import {askedCourse, Fault, FaultNames, getBestKey, keepBest, readBest, RunCourse, RunRules, toWay} from "../../../lib/game/run";
import {setRunMap, setRunPicker} from "../../../lib/game/runMap";
import {getDeckCentreLine} from "../../../lib/tile-processing/tile3d/centreLines";
import {startOnRoad} from "../../../lib/game/startOnRoad";
import MathUtils from "../../../lib/math/MathUtils";
import planRun, {PlannedRun} from "./planRun";
import RunHud from "./RunHud";

type Line = [number, number, number, number];

/** Nearer than this to the start one is not carried there, metres */
const NearStart = 400;
/** Seconds to stand there, and for the street to be in the picture */
const StandSeconds = 60;
const BuildSeconds = 45;
/** No car stands or burns this near to the start, metres */
const StartRoom = 45;
/** Yellow lines are looked up anew every so many seconds, this far around, metres */
const LinesEvery = 0.25;
const LinesReach = 30;
/** The yellow line of this road is no farther from its middle than that, metres beyond half of it; any other is another road's */
const LineBeside = 2;
/** A call in the middle of a run has to be asked for twice, within so many seconds */
const AskSeconds = 4;
/** The flags are seen from so far, metres */
const FlagFrom = 900;
/** The cones of the start stand so far before the motorcycle, metres, in rows on both sides, at the edge of the road */
const StartLine = 7;
const ConeRows = [0, 1.5, 3];
const ConeInside = 0.25;

export default class RunPlay implements RideWatcher {
	/** Before the start and after the finish */
	public isHeld: boolean = true;
	private readonly hud: RunHud;
	private readonly controls: ControlsSystem;
	private readonly ride: RideSystem;
	private plan: PlannedRun = null;
	private run: PartmoorRun = null;
	private watch: ReturnType<typeof Partmoor.createLineWatch> = null;
	private bike: Owned = null;
	private isRiding: boolean = false;
	private lines: Line[] = [];
	private linesWait: number = 0;
	private askedAgain: number = 0;
	/** The most help in the bends there was in this run */
	private level: HelpLevel = null;
	private wait: {is: () => boolean; left: number; done: (isMet: boolean) => void} = null;
	/** Counts up with every start: what was begun before it is given up */
	private turn: number = 0;
	private cones: GenericInstancedObject = null;
	private conesAt: {x: number; z: number; way: number; half: number}[] = [];

	public constructor(private readonly systemManager: SystemManager) {
		this.controls = systemManager.getSystem(ControlsSystem);
		this.ride = systemManager.getSystem(RideSystem);
		this.hud = new RunHud({
			again: (): void => this.restart(),
			other: (): void => this.choose(),
			home: (): void => {
				playHomeNext();
				reloadOffIsland();
			}
		});
		this.ride.watcher = this;
		this.loadCones();
		this.begin(askedCourse(location.search) ?? RunRules.courses[0]);
	}

	private loadCones(): void {
		ModelManager.loadExactColors('trafficCone').then(model => {
			this.cones = new GenericInstancedObject(model);
			this.systemManager.getSystem(SceneSystem).addInstancedObject('run_cone', this.cones);
		}).catch(e => console.warn('No cones at the start', e));
	}

	private async begin(course: RunCourse): Promise<void> {
		const turn = ++this.turn;

		this.hud.say('找路線…');
		const plan = await planRun(course).catch((e): string => {
			console.warn('No way was found', e);

			return '路線沒有算出來，再試一次';
		});

		if (this.turn !== turn) {
			return;
		}

		if (typeof plan === 'string') {
			this.hud.showProblem(plan);
			return;
		}

		this.go(plan);
	}

	/** To the start of this way, and the countdown */
	private async go(plan: PlannedRun): Promise<void> {
		const turn = ++this.turn;
		const isOver = (): boolean => this.turn !== turn;
		const {points, halves, scale} = plan;

		this.plan = plan;
		this.run = Partmoor.createRun(plan, {full: RunRules.full, faults: RunRules.faults, beside: RunRules.beside});
		this.watch = Partmoor.createLineWatch();
		this.level = null;
		this.lines = [];
		this.linesWait = 0;
		this.isRiding = false;
		this.isHeld = true;
		this.hud.closeResult();
		this.hud.say('到起點去…');
		setRunMap({points, back: null});

		const {way, place: {x, z}} = this.run;
		const end = points[points.length - 1];
		const last = points[points.length - 2];

		this.conesAt = [
			{x: x + Math.sin(way) * StartLine * scale, z: z + Math.cos(way) * StartLine * scale, way, half: halves[0]},
			{x: end[0], z: end[1], way: Math.atan2(end[0] - last[0], end[1] - last[1]), half: halves[halves.length - 1]}
		];

		const isStanding = (): boolean => this.controls.walkState === 'walking';
		const {x: px, z: pz} = this.controls.personPosition;

		// the home page has sent the player to the start already
		if (Math.hypot(px - x, pz - z) > NearStart * scale) {
			const isBehind = this.controls.isThirdPerson;
			const has = await this.controls.visit(x, z, MathUtils.normalizeAngle(Math.PI / 2 - way), StandSeconds);

			if (isOver()) {
				return;
			}

			if (this.controls.isThirdPerson !== isBehind) {
				this.controls.toggleThirdPerson();
			}

			if (!has) {
				this.hud.showProblem('起點載不出來，換一個或再試一次');
				return;
			}

			this.systemManager.getSystem(TileSystem).forgetFar();
		}

		if (!await this.until(() => isStanding() && this.ride.isGroundAt(x, z), StandSeconds)) {
			if (!isOver()) {
				this.hud.showProblem('起點載不出來，換一個或再試一次');
			}

			return;
		}

		const street = this.systemManager.getSystem(StreetSystem);

		// on the right hand side of the road as the game has it
		const spot = startOnRoad(street.nearLanes, x, z, scale, way) ?? {x, z, heading: way};

		this.ride.clearRoad(spot.x, spot.z, StartRoom);
		this.bike = this.ride.putOnNew('moto', {x: spot.x, z: spot.z, heading: way});
		await this.until(() => !Menu.isEntering && isStreetBuilt(), BuildSeconds);

		if (isOver()) {
			return;
		}

		this.hud.say(null);
		Partmoor.startRun(this.run, RunRules.count);
	}

	/** @returns whether it was so before the time was up; false as well when something else was begun meanwhile */
	private until(is: () => boolean, seconds: number): Promise<boolean> {
		this.wait?.done(false);

		return new Promise(done => this.wait = {is, left: seconds, done});
	}

	private restart(): void {
		if (this.plan) {
			this.go(this.plan);
		} else {
			this.begin(askedCourse(location.search) ?? RunRules.courses[0]);
		}
	}

	/** The big map, to choose where from and where to */
	private choose(): void {
		let chosen: PlannedRun = null;

		if (!this.controls.personPosition) {
			return;
		}

		setRunPicker({
			plan: async (from, to) => {
				chosen = null;
				const plan = await planRun({from, to}).catch((e): string => {
					console.warn('No way was found', e);

					return '路線沒有算出來，再試一次';
				});

				if (typeof plan === 'string') {
					return {problem: plan};
				}

				chosen = plan;

				return {points: plan.points, metres: plan.metres};
			},
			start: (): void => {
				setRunPicker(null);

				if (chosen) {
					this.go(chosen);
				}
			},
			close: (): void => setRunPicker(null)
		});
	}

	private get isGoingOn(): boolean {
		return this.run?.stage === 'counting' || this.run?.stage === 'running';
	}

	public bump(isFall: boolean): void {
		if (this.run) {
			this.fault(Partmoor.addFault(this.run, isFall ? 'fall' : 'bump'));
		}
	}

	public mayCall(): boolean {
		if (!this.isGoingOn) {
			return !this.isHeld;
		}

		if (this.askedAgain <= 0) {
			this.askedAgain = AskSeconds;
			this.hud.tell('叫車這次就不算，再按一次才叫', true);

			return false;
		}

		this.giveUp('中途叫車');

		return true;
	}

	private giveUp(why: string): void {
		Partmoor.voidRun(this.run, why);
		this.finish();
	}

	private fault(fault: PartmoorFault | null): void {
		if (fault) {
			this.hud.tell(`${FaultNames[fault.name as Fault]} −${fault.points}`, true);
		}
	}

	private finish(): void {
		const result = Partmoor.getResult(this.run);
		const level = this.level ?? getRideHelpLevel();
		const key = getBestKey(this.plan.course, level);
		const best = readBest(localStorage, key);
		const isBest = result.isDone && Partmoor.isBetter(result, best);

		if (isBest) {
			keepBest(localStorage, key, result);
		}

		this.isHeld = result.isDone;
		this.askedAgain = 0;
		this.hud.showResult({result, level, best, isBest, name: this.plan.course.name ?? '自選路線'});
	}

	/** The yellow lines around that belong to the road of this way: the ones painted on the ground, and on the decks of bridges */
	private findLines(x: number, z: number): Line[] {
		const {points, halves, scale} = this.plan;
		const reach = LinesReach * scale;
		const size = MathUtils.getTileSizeInMeters(16);
		const found: Line[] = [];
		const add = (line: Line | null): void => {
			if (!line) {
				return;
			}

			const [ax, az, bx, bz] = line;

			if (Math.min(ax, bx) > x + reach || Math.max(ax, bx) < x - reach || Math.min(az, bz) > z + reach || Math.max(az, bz) < z - reach) {
				return;
			}

			const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];

			for (let i = 1; i < points.length; i++) {
				const [[px, pz], [qx, qz]] = [points[i - 1], points[i]];
				const [dx, dz] = [qx - px, qz - pz];
				const t = MathUtils.clamp(((mx - px) * dx + (mz - pz) * dz) / (dx * dx + dz * dz || 1), 0, 1);

				if (Math.hypot(px + dx * t - mx, pz + dz * t - mz) < (halves[i - 1] + LineBeside) * scale) {
					found.push(line);

					return;
				}
			}
		};

		for (const {centreLines, position} of this.systemManager.getSystem(TileSystem).tiles.values()) {
			if (!centreLines || x < position.x - reach || z < position.z - reach || x > position.x + size + reach || z > position.z + size + reach) {
				continue;
			}

			for (let i = 0; i < centreLines.length; i += 4) {
				add([centreLines[i] + position.x, centreLines[i + 1] + position.z, centreLines[i + 2] + position.x, centreLines[i + 3] + position.z]);
			}
		}

		for (const segment of this.controls.collision.getDeckSegments()) {
			if (Math.abs((segment.ax + segment.bx) / 2 - x) < reach * 10 && Math.abs((segment.az + segment.bz) / 2 - z) < reach * 10) {
				add(getDeckCentreLine(segment));
			}
		}

		return found;
	}

	private step(seconds: number): void {
		const {run, bike, ride} = this;
		const {pose, spec} = bike;
		const {scale} = this.plan;
		const isRiding = ride.driven === bike;

		if (isRiding && !this.isRiding) {
			// it may have come to lie on the other side: nobody rode over the line there
			this.watch = Partmoor.createLineWatch();
		}

		this.isRiding = isRiding;

		for (const {kind} of Partmoor.stepRun(run, {x: pose.x, z: pose.z, heading: pose.heading, speed: isRiding ? pose.speed : 0, isRiding}, seconds)) {
			if (kind === 'go') {
				this.isHeld = false;
				this.hud.tell('出發', false);
			} else if (kind === 'done') {
				this.finish();

				return;
			}
		}

		if (run.stage !== 'running') {
			return;
		}

		if (isRiding) {
			const level = getRideHelpLevel();

			// the most help there was counts
			if (this.level === null || HelpLevels.indexOf(level) < HelpLevels.indexOf(this.level)) {
				this.level = level;
			}
		}

		this.linesWait -= seconds;

		if (this.linesWait <= 0) {
			this.linesWait = LinesEvery;
			this.lines = this.findLines(pose.x, pose.z);
			setRunMap({points: this.plan.points, back: run.isAstray ? run.place : null});
		}

		const isOn = isRiding && !run.isAstray;
		const found = isOn ? Partmoor.watchLine(this.watch, this.lines, pose, spec, run.way, {scale}) : null;

		this.fault(Partmoor.holdFault(run, 'line', Boolean(found?.isOver), seconds, Boolean(found?.hasCrossed)));
		this.fault(Partmoor.holdFault(run, 'off', isRiding && ride.isBesideRoad(bike, RunRules.offBy), seconds));

		if (ride.isSunk(bike)) {
			this.giveUp('車泡水了');
		}
	}

	private updateHud(): void {
		const {run, plan, ride} = this;

		if (!run || !plan) {
			return;
		}

		const {points, scale} = plan;
		const {x, z} = this.controls.personPosition;
		const flag = ([fx, fz]: readonly [number, number], isShown: boolean): {x: number; y: number; away: number} | null => {
			const away = Math.hypot(fx - x, fz - z) / scale;
			const at = isShown && away < FlagFrom ? ride.project(fx, fz, scale, 3) : null;

			return at && {...at, away};
		};
		const isGoing = this.isGoingOn;

		this.hud.show({
			count: run.stage === 'counting' ? Math.ceil(run.count) : null,
			...(isGoing ? {score: Partmoor.getResult(run).score, seconds: run.seconds, left: toWay(run.left)} : {score: null, seconds: 0, left: ''}),
			warning: run.stage !== 'running' ? null :
				run.isAstray ? `離開路線了，回到離開的地方（${toWay(run.back)}）` : run.isBackwards ? '方向反了' :
					ride.driven !== this.bike && !this.controls.thrown ? '時間還在跑，回車上繼續' : null,
			start: flag([this.conesAt[0].x, this.conesAt[0].z], isGoing && run.at < StartLine),
			finish: flag(points[points.length - 1], isGoing),
			back: run.stage === 'running' && run.isAstray ? flag([run.place.x, run.place.z], true) : null
		});
	}

	private placeCones(): void {
		if (!this.cones) {
			return;
		}

		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const [origin] = this.conesAt;
		const list: number[] = [];

		for (const {x, z, way, half} of this.conesAt) {
			for (const row of ConeRows) {
				for (const side of [1, -1]) {
					const {scale} = this.plan;
					const [along, aside] = [row * scale, side * (half - ConeInside) * scale];
					const [px, pz] = [x + Math.sin(way) * along - Math.cos(way) * aside, z + Math.cos(way) * along + Math.sin(way) * aside];
					const ground = heights.getHeightGlobalInterpolated(px, pz, true);

					// on a bridge they would stand far below it
					if (ground !== null && this.controls.collision.getDeckHeight(px, pz, ground + 50 * scale) === null) {
						list.push(px - origin.x, ground, pz - origin.z, scale, way);
					}
				}
			}
		}

		this.cones.position.set(origin?.x ?? 0, 0, origin?.z ?? 0);
		this.cones.updateMatrix();
		this.cones.updateMatrixWorld();
		this.cones.placeInstances(list);
	}

	public update(deltaTime: number): void {
		// a page that was put away comes back with all that time in one frame
		const seconds = Math.min(0.25, deltaTime || 0);
		const {wait} = this;

		if (wait) {
			// those are for whoever waits: a slow picture makes them no longer
			wait.left -= Math.min(5, deltaTime || 0);

			if (wait.is()) {
				this.wait = null;
				wait.done(true);
			} else if (wait.left <= 0) {
				this.wait = null;
				wait.done(false);
			}
		}

		this.askedAgain -= seconds;

		if (this.bike && this.isGoingOn) {
			this.step(seconds);
		}

		const isFree = this.isGoingOn || this.run?.stage === 'void';
		const isCamera = document.documentElement.classList.contains('photo-on');

		getActionDock().show('R', isFree && !isCamera ? '重來' : null, () => this.restart());
		getActionDock().show('G', isFree && !isCamera ? '換路線' : null, () => this.choose());
		this.updateHud();
		this.hud.update(seconds);
		this.placeCones();
	}
}
