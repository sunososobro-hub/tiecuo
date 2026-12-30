import {createFollower, createSender} from '../../../../partmoor/net/follow.js';
import session from "../../duel/session";
import DuelHud from "./DuelHud";
import {Duel, describeClosed, isOpen, Message, NearEnough, passRound, takeBite, takeShots, timeLeft} from "../../../lib/game/duel";
import {BitePause, createDead, Dead, SickTint} from "../../../lib/game/dead";
import {Hunter, InfectionWorld, Rules} from "../../../lib/game/infection";
import {findApart} from "../../../lib/game/duelStart";
import {StartPlaces} from "../../../lib/game/mode";
import MathUtils from "../../../lib/math/MathUtils";
import type Cast from "../people/Cast";
import type Outbreak from "../dead/Outbreak";
import type ControlsSystem from "../../systems/ControlsSystem";

export interface DuelPlace {
	controls: ControlsSystem;
	outbreak: Outbreak;
	getHeight(x: number, z: number): number | null;
	/** Dry and under open sky: the zombie may start here */
	canStand(x: number, z: number): boolean;
	/** The teeth of the other one: what the player feels of it */
	onBitten(share: number): void;
	/** Killed by one of the dead that are only here */
	isDead(): boolean;
}

/** Hits go out together, not one by one: a submachine gun fires eleven a second */
const TellShotsEvery = 0.3;
/** Seconds the zombie is slow after a hit */
const ShotSlows = 0.7;
/** The line is a little late: so much farther than usual the teeth reach, metres */
const LateReach = 0.5;
const SameFloor = 1.8;
/** Seconds the winner is left on the screen before the room is given back */
const LeaveAfter = 4;
/** Which of the neighbours the survivor looks like to the zombie */
const RivalLook = 1;
const WalkStride = 1.5;
/** Seconds the zombie looks for a place to start before it starts where it stands, and between two looks */
const PlaceWithin = 3;
const PlaceEvery = 0.5;

/**
 * The other player in the street (#890). Over the line go only his place and what the two do to each other; the dead, the
 * living and the cars are those of each page. Everything else is the game alone, zombie or survivor, as it always was
 */
export default class DuelGame {
	private readonly sender = createSender();
	private readonly follower = createFollower();
	private readonly hud = new DuelHud(() => this.leavePage('duel'), () => this.leavePage(null));
	private readonly origin: {x: number; z: number; scale: number};
	/** The other one, in map units */
	private readonly rival: Dead = createDead(0, 0, 0, 0, {tint: SickTint});
	private far: number | null = null;
	private height: number = 0;
	private isThere: boolean = false;
	private isOtherThere: boolean = false;
	private shots = {body: 0, head: 0, wait: 0};
	private slow: number = 0;
	private biteWait: number = 0;
	private overFor: number = 0;
	private isGivenUp: boolean = false;
	private isGuestIn: boolean = false;
	private isShown: boolean = false;
	private placing = {isDone: false, seconds: 0, wait: 0};

	public constructor(private readonly place: DuelPlace) {
		const {lat, lon} = StartPlaces.zombie;
		const {x, y} = MathUtils.degrees2meters(lat, lon);
		this.origin = {x, z: y, scale: MathUtils.getMercatorScaleFactor(lat)};
		session.takeOver(message => this.take(message));
	}

	private get isZombie(): boolean {
		return session.round.role === 'zombie';
	}

	private now(): number {
		return session.room?.now() ?? Date.now();
	}

	/** No dead of one's own come at the survivor before the head start is over (#965) */
	public get isCalm(): boolean {
		const {round} = session;

		return !this.isGivenUp && !this.isZombie && (round.startsAt === null || this.now() < round.startsAt + Duel.headStart * 1000);
	}

	/** The zombie does not start where the survivor does (#965). False while still looking */
	private standApart(x: number, z: number, scale: number, seconds: number): boolean {
		const {placing, place} = this;

		if (!this.isZombie || placing.isDone) {
			return true;
		}

		placing.seconds += seconds;
		placing.wait -= seconds;

		if (placing.wait > 0) {
			return false;
		}

		placing.wait = PlaceEvery;
		// behind the back of the survivor, who looks the same way at the start
		const spot = findApart(place, {x, z}, Duel.apart, place.controls.walkYaw + Math.PI, scale);

		if (spot) {
			place.controls.stepTo(spot.x, spot.z);
		}

		// after a step the new place is told from the next frame on
		placing.isDone = Boolean(spot) || placing.seconds >= PlaceWithin;

		return false;
	}

	private take(message: Message): void {
		const {round} = session;
		const now = this.now();

		switch (message[0]) {
			case 'there':
				this.isOtherThere = true;
				// whoever has just come knows nothing of where one stands
				this.sender.again();
				this.begin();
				break;
			case 'go':
				if (!session.room?.isHost && round.startsAt === null) {
					round.startsAt = message[1];
				}
				break;
			case 'at': {
				const [, x, z, turn, vx, vz, height] = message;
				this.follower.push(performance.now(), {x, z, turn, vx, vz});
				this.height = Math.max(0, Math.min(100, height));
				break;
			}
			case 'bite':
				if (!this.isZombie && takeBite(round, now, this.far ?? 0)) {
					this.rival.wait = BitePause;
					this.place.onBitten(1 / Duel.bites);
					session.send(['bitten', round.bites]);
					this.hud.say(`被咬了！再被咬 ${Duel.bites - round.bites} 次就輸了，快跑`, 4);
				}
				break;
			case 'bitten':
				if (this.isZombie) {
					round.bites = message[1];
					this.hud.say('咬到了！他掙脫了，再追', 4);
				}
				break;
			case 'shot':
				if (this.isZombie && takeShots(round, now, message[1], message[2])) {
					this.slow = ShotSlows;
					this.place.controls.jolt(0.25);
					session.send(['hurt', round.shots]);
				}
				break;
			case 'hurt':
				if (!this.isZombie) {
					round.shots = message[1];
				}
				break;
			case 'won':
				round.winner = round.winner ?? message[1];
				break;
		}
	}

	/** The host starts the clock when both stand in the street */
	private begin(): void {
		const {round, room} = session;

		if (room?.isHost && this.isThere && this.isOtherThere && round.startsAt === null) {
			round.startsAt = Math.round(room.now());
			session.send(['go', round.startsAt]);
		}
	}

	/** The teeth of the player, asked by the game of the infected. True when they met the other one */
	public readonly bite = (hunter: Hunter, world: InfectionWorld): boolean => {
		if (!this.isZombie || this.far === null || this.biteWait > 0 || !isOpen(session.round, this.now())) {
			return false;
		}

		const off = Math.atan2(this.rival.z - hunter.z, this.rival.x - hunter.x) - hunter.yaw;
		const feet = this.place.controls.feetHeight;
		const ground = this.place.getHeight(hunter.x, hunter.z);
		const mine = feet === null || ground === null ? 0 : (feet - ground) / world.scale;

		if (this.far > Rules.bite + LateReach || this.far > Rules.biteAnyway && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > Rules.biteHalf ||
			Math.abs(mine - this.height) > SameFloor || !world.canSee(hunter, this.rival)) {
			return false;
		}

		// a little more than the survivor counts, or the next one could come too early for him
		this.biteWait = Duel.biteRest + 0.3;
		session.send(['bite']);

		return true;
	};

	private readonly onStruck = (isHeadShot: boolean): void => {
		this.shots[isHeadShot ? 'head' : 'body']++;
	};

	private tellShots(seconds: number): void {
		this.shots.wait -= seconds;

		if (this.shots.wait <= 0 && this.shots.body + this.shots.head > 0) {
			session.send(['shot', this.shots.body, this.shots.head]);
			this.shots = {body: 0, head: 0, wait: TellShotsEvery};
		}
	}

	/** Once in every frame, after the game of either side */
	public update(x: number, z: number, scale: number, seconds: number, isPlaying: boolean): void {
		this.hud.pass(seconds);

		if (this.isGivenUp) {
			return;
		}

		const {round} = session;
		const {controls} = this.place;

		if (round.winner) {
			this.finish(seconds);
			return;
		}

		if (!session.room || this.isThere && session.isOtherThere === null) {
			this.goAlone(session.room ? '對方離開了' : describeClosed(session.why));
			return;
		}

		if (!isPlaying) {
			this.hud.hide();
			this.isShown = false;
			return;
		}

		if (!this.isShown) {
			this.isShown = true;
			this.hud.say(this.isZombie ? `你是殭屍：${formatMinutes(Duel.seconds)}內咬到倖存者 ${Duel.bites} 次就贏` :
				`你是倖存者：撐過 ${formatMinutes(Duel.seconds)}，或把殭屍打倒就贏`, 10);
		}

		if (!this.standApart(x, z, scale, seconds)) {
			return;
		}

		if (!this.isThere) {
			this.isThere = true;
			session.send(['there']);
			this.begin();
		}

		this.tellPlace(x, z);
		this.follow(x, z, scale, seconds);
		this.tellShots(seconds);
		this.slow = Math.max(0, this.slow - seconds);
		this.biteWait = Math.max(0, this.biteWait - seconds);
		const now = this.now();

		if (this.isZombie) {
			const isWaiting = round.startsAt === null || now < round.startsAt + Duel.headStart * 1000;
			// the survivor gets away first
			controls.setPace(isWaiting ? 0.05 : this.slow > 0 ? Duel.shotPace : Duel.pace);
		} else if (this.place.isDead()) {
			round.winner = 'zombie';
		}

		passRound(round, now);
		this.hud.show({
			role: round.role, left: round.startsAt === null ? null : timeLeft(round, now),
			head: round.startsAt === null ? 0 : Math.max(0, round.startsAt + Duel.headStart * 1000 - now),
			far: this.far, turn: Math.atan2(this.rival.z - z, this.rival.x - x) - controls.walkYaw,
			bites: round.bites, shots: round.shots, isOtherThere: session.isOtherThere !== false
		});
	}

	private tellPlace(x: number, z: number): void {
		if (!session.room?.online) {
			return;
		}

		const {controls} = this.place;
		const {origin} = this;
		const yaw = controls.walkYaw;
		const news = this.sender.step(performance.now(), {
			x: (x - origin.x) / origin.scale, z: (z - origin.z) / origin.scale, turn: Math.atan2(Math.cos(yaw), Math.sin(yaw))
		}, this.far !== null && this.far > NearEnough);

		if (news) {
			const feet = controls.feetHeight;
			const ground = this.place.getHeight(x, z);
			const height = feet === null || ground === null ? 0 : Math.max(0, Math.round((feet - ground) / origin.scale * 10) / 10);
			session.send(['at', news.x, news.z, news.turn, news.vx, news.vz, height]);
		}
	}

	private follow(x: number, z: number, scale: number, seconds: number): void {
		const at = this.follower.step(performance.now(), seconds);

		if (!at) {
			return;
		}

		const {rival, origin} = this;
		rival.x = origin.x + at.x * origin.scale;
		rival.z = origin.z + at.z * origin.scale;
		rival.walking = at.speed > 0.3;
		rival.heading = at.turn;
		rival.phase = (rival.phase + (rival.walking ? at.speed * seconds / WalkStride : seconds / 4)) % 1;
		rival.wait = Math.max(0, rival.wait - seconds);
		this.far = Math.hypot(rival.x - x, rival.z - z) / scale;

		if (!this.isZombie && !this.isGuestIn) {
			this.isGuestIn = true;
			this.place.outbreak.setGuest({dead: rival, onStruck: this.onStruck});
		}
	}

	/** The zombie sees the survivor here; the survivor sees the zombie in the herd (`Outbreak.setGuest`) */
	public draw(cast: Cast | null, scale: number): void {
		if (!cast || !session.round || !this.isZombie || this.far === null || this.isGivenUp) {
			return;
		}

		const {rival} = this;
		const ground = this.place.getHeight(rival.x, rival.z);

		if (ground !== null) {
			cast.putSurvivor(rival, RivalLook, {x: rival.x, y: ground + this.height * scale, z: rival.z, turn: rival.heading, scale}, null);
		}
	}

	private finish(seconds: number): void {
		const {round} = session;

		if (this.overFor === 0) {
			const isTimeUp = round.winner === 'survivor' && round.shots < Duel.shots;
			session.send(['won', round.winner]);
			this.hud.end(round.winner === round.role, round.winner === 'zombie' ? round.bites >= Duel.bites ? `咬到 ${Duel.bites} 次，倖存者倒下了` : '倖存者被屍群咬倒了' : isTimeUp ? '時間到，倖存者撐住了' : '殭屍被打倒了');
			this.sendGuestOut();
		}

		this.overFor += seconds;

		if (this.overFor > LeaveAfter && session.room) {
			session.leave();
		}
	}

	/** The line or the other one is gone: the game goes on as it would alone */
	private goAlone(why: string): void {
		this.isGivenUp = true;
		this.sendGuestOut();
		session.leave();
		this.hud.hide();
		this.hud.say(`${why}，接下來自己玩`, 8);
	}

	private sendGuestOut(): void {
		if (this.isGuestIn) {
			this.isGuestIn = false;
			this.place.outbreak.setGuest(null);
		}
	}

	/** Off to the home page; `open`: with the page for two up at once */
	private leavePage(open: 'duel' | null): void {
		session.leave();
		location.assign(location.pathname + (open ? `?${open}` : ''));
	}
}

const formatMinutes = (seconds: number): string => seconds % 60 === 0 ? `${seconds / 60} 分鐘` : `${seconds} 秒`;
