// 「猜地點」 (#1100): takes the player to a road somewhere in Taiwan, lets them look, and asks where that was.
// The rules are src/lib/game/guess.ts. Only loaded in this mode, by systems/GuessSystem.ts.

import type SystemManager from "../../SystemManager";
import ControlsSystem from "../../systems/ControlsSystem";
import StreetSystem from "../../systems/StreetSystem";
import TileSystem from "../../systems/TileSystem";
import {isStreetBuilt} from "../../menu/entering";
import GuessScreen from "./GuessScreen";
import GuessBoard from "./GuessBoard";
import findLanding from "../../../lib/game/landing";
import MathUtils from "../../../lib/math/MathUtils";
import {
	distanceKm, GuessGame, GuessRules, LatLon, newGuessGame, next, passTime, pickCandidate, pickOnLanes, putPin, ready,
	revealed, send, toGuessScore, totalRate
} from "../../../lib/game/guess";
import {Area, readTowns, Topology, whereIs} from "../../../lib/game/taiwanMap";

/** Places tried for one question before giving up */
const Tries = 20;
/** Seconds to stand somewhere, and for the street there to be in the picture */
const StandSeconds = 25;
const BuildSeconds = 30;
/** The street has to stay built for this long: what is wanted of the map is asked anew in every frame */
const SettleSeconds = 1.5;
/** One may be moved off the road this far, metres, to find room to stand */
const MostAway = 60;
/** Metres from the middle of any car: they stop for whoever stands there, and would stay */
const CarRoom = 7;

interface Wait {
	is: () => boolean;
	hold: number;
	held: number;
	left: number;
	done: (isMet: boolean) => void;
}

async function fetchTowns(): Promise<Area[]> {
	const response = await fetch('./guess/taiwanTowns.json');

	if (!response.ok) {
		throw new Error(`The borders of the towns: ${response.status}`);
	}

	return readTowns(await response.json() as Topology);
}

export default class GuessPlay {
	private readonly screen: GuessScreen;
	private readonly board = new GuessBoard();
	private game: GuessGame = newGuessGame();
	private areas: Area[] = [];
	private readonly used: LatLon[] = [];
	private places: string[] = [];
	/** The place of the coming question, looked for while the last answer is read */
	private coming: Promise<LatLon | null> = null;
	private wait: Wait = null;

	public constructor(private readonly systemManager: SystemManager) {
		this.screen = new GuessScreen({
			pin: (pin): void => {
				this.game = putPin(this.game, pin);
				this.draw();
			},
			send: (): void => {
				this.game = send(this.game);
				this.draw();

				if (this.game.stage === 'shown' && this.game.rounds.length < GuessRules.rounds) {
					this.coming = this.find();
				}
			},
			next: (): void => {
				this.game = next(this.game);
				this.draw();

				if (this.game.stage === 'loading') {
					this.take();
				}
			},
			again: (): void => {
				this.game = newGuessGame();
				this.used.length = 0;
				this.places = [];
				this.coming = null;
				this.draw();
				this.board.begin();
				this.take();
			},
			retry: (): void => {
				this.coming = null;
				this.draw();

				if (this.areas.length > 0) {
					this.take();
				} else {
					this.open();
				}
			},
			leave: (): void => location.assign(`${location.pathname}?guess`)
		});
		this.draw();

		this.open();
	}

	/** One may walk now: only then the walking keys of the game do anything */
	public get isWalking(): boolean {
		return this.game.stage === 'looking' && GuessRules.canWalk;
	}

	/** The map first: without it a place has no name */
	private open(): void {
		this.board.begin();
		fetchTowns().then(areas => {
			this.areas = areas;
			this.screen.setAreas(areas);
			this.take();
		}).catch(e => {
			console.warn('No map of the towns', e);
			this.screen.failed();
		});
	}

	private async take(): Promise<void> {
		const {game} = this;
		this.coming ??= this.find();
		const answer = await this.coming;
		this.coming = null;

		// another game was begun meanwhile
		if (this.game !== game) {
			return;
		}

		if (!answer) {
			this.screen.failed();
			return;
		}

		this.game = ready(game, answer);
		this.draw();
	}

	private draw(): void {
		const {game} = this;
		const {rounds} = GuessRules;
		const number = game.rounds.length;

		if (game.stage === 'loading') {
			this.screen.loading(number + 1, rounds);
		} else if (game.stage === 'looking') {
			this.screen.looking(game.left, GuessRules.canWalk);
		} else if (game.stage === 'guessing') {
			this.screen.guessing(number + 1, rounds, Boolean(game.pin));
		} else if (game.stage === 'shown') {
			const answer = revealed(game);
			this.places[number - 1] = whereIs(this.areas, answer.lat, answer.lon);
			this.screen.shown(game.rounds[number - 1], this.places[number - 1], number, rounds);
		} else {
			this.screen.done(game.rounds, this.places, this.board.finish(toGuessScore(totalRate(game.rounds.map(r => r.rate)))));
		}
	}

	private until(is: () => boolean, seconds: number, hold = 0): Promise<boolean> {
		return new Promise(done => this.wait = {is, hold, held: 0, left: seconds, done});
	}

	/** No car stands over that place or so close to it that it is all one sees */
	private isClear(x: number, z: number): boolean {
		return this.systemManager.getSystem(StreetSystem).cars.every(car => Math.hypot(car.x - x, car.z - z) > CarRoom * car.scale);
	}

	/** Stands on one of the roads near by, looking along it, with the street there built. Null: it will not do */
	private async standOnRoad(): Promise<LatLon | null> {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const {nearLanes} = this.systemManager.getSystem(StreetSystem);
		let road = pickOnLanes(nearLanes, Math.random);

		for (let i = 0; road && i < 10 && !this.isClear(road.x, road.z); i++) {
			road = pickOnLanes(nearLanes, Math.random);
		}

		// a heading is turned from +z towards +x, a yaw from +x towards +z
		if (!road || !await controls.visit(road.x, road.z, MathUtils.normalizeAngle(Math.PI / 2 - road.heading), StandSeconds) ||
			!await this.until(isStreetBuilt, BuildSeconds, SettleSeconds)) {
			return null;
		}

		const {x, z} = controls.personPosition;
		const {lat, lon} = MathUtils.meters2degrees(x, z);
		const away = Math.hypot(x - road.x, z - road.z) / MathUtils.getMercatorScaleFactor(lat);
		const isFine = away <= MostAway && this.isClear(x, z) && whereIs(this.areas, lat, lon) !== '' &&
			this.used.every(other => distanceKm(other, {lat, lon}) >= GuessRules.apartKm);

		return isFine ? {lat, lon} : null;
	}

	/** Somewhere in Taiwan, on a road. Null: none of the places tried would do */
	private async find(): Promise<LatLon | null> {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const street = this.systemManager.getSystem(StreetSystem);

		for (let i = 0; i < Tries; i++) {
			const spot = pickCandidate(this.used, Math.random);
			const landing = await findLanding(spot.lat, spot.lon).catch((): string => 'offline');

			if (typeof landing === 'string' ||
				!await controls.visit(landing.x, landing.z, 0, StandSeconds, landing.isWater)) {
				continue;
			}

			this.systemManager.getSystem(TileSystem).forgetFar();

			if (!await this.until(() => isStreetBuilt() && street.nearLanes.length > 0, BuildSeconds)) {
				continue;
			}

			// the map here is loaded already: another road of it costs less than another town
			for (let k = 0; k < 3; k++) {
				const at = await this.standOnRoad();

				if (at) {
					this.used.push(at);

					return at;
				}
			}
		}

		return null;
	}

	public update(deltaTime: number): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		// a page that was put away comes back with all that time in one frame
		const seconds = Math.min(0.25, deltaTime || 0);
		controls.setHeld(this.game.stage !== 'looking' || !GuessRules.canWalk);

		if (this.wait) {
			const {wait} = this;
			wait.left -= seconds;
			wait.held = wait.is() ? wait.held + seconds : 0;

			if (wait.held > wait.hold || wait.left <= 0) {
				this.wait = null;
				wait.done(wait.held > wait.hold);
			}
		}

		if (this.game.stage === 'looking') {
			this.game = passTime(this.game, seconds);
			this.draw();
		}
	}
}
