// 「猜地點」 (#1100): takes the player to a road somewhere in Taiwan, lets them look, and asks where that was.
// Does nothing in any other way of playing. The rules are src/lib/game/guess.ts.

import System from "../System";
import ControlsSystem from "./ControlsSystem";
import StreetSystem from "./StreetSystem";
import Menu from "../menu/menuState";
import {isStreetBuilt} from "../menu/entering";
import GuessScreen from "../world/guess/GuessScreen";
import findLanding from "../../lib/game/landing";
import MathUtils from "../../lib/math/MathUtils";
import {
	distanceKm, GuessGame, GuessRules, LatLon, newGuessGame, next, passTime, pickCandidate, pickOnLanes, putPin, ready,
	revealed, send
} from "../../lib/game/guess";
import {Area, readTowns, Topology, whereIs} from "../../lib/game/taiwanMap";

/** Places tried for one question before giving up */
const Tries = 20;
/** Seconds to stand somewhere, and for the street there to be in the picture */
const StandSeconds = 25;
const BuildSeconds = 30;
/** The street has to stay built for this long: what is wanted of the map is asked anew in every frame */
const SettleSeconds = 1.5;
/** One may be moved off the road this far, metres, to find room to stand */
const MostAway = 60;

interface Wait {
	is: () => boolean;
	hold: number;
	held: number;
	left: number;
	done: (isMet: boolean) => void;
}

export default class GuessSystem extends System {
	private screen: GuessScreen = null;
	private game: GuessGame = newGuessGame();
	private areas: Area[] = [];
	private readonly used: LatLon[] = [];
	private places: string[] = [];
	/** The place of the coming question, looked for while the last answer is read */
	private coming: Promise<LatLon | null> = null;
	private wait: Wait = null;

	public postInit(): void {
		// no key of the game does anything, but for the walking ones while one may walk
		window.addEventListener('keydown', e => {
			const isWalk = this.game.stage === 'looking' && GuessRules.canWalk && /^(Key[WASD]|Arrow|Shift)/.test(e.code);

			if (this.screen && !Menu.open && !isWalk) {
				e.stopImmediatePropagation();
			}
		}, true);
	}

	private start(): void {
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
				this.take();
			},
			retry: (): void => {
				this.coming = null;
				this.draw();
				this.take();
			},
			leave: () => location.assign(`${location.pathname}?guess`)
		});
		this.draw();

		import('../../resources/taiwanTowns.json')
			.then(module => {
				this.areas = readTowns(module.default as unknown as Topology);
				this.screen.setAreas(this.areas);
				this.take();
			})
			.catch(e => {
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
			this.screen.done(game.rounds, this.places);
		}
	}

	private until(is: () => boolean, seconds: number, hold = 0): Promise<boolean> {
		return new Promise(done => this.wait = {is, hold, held: 0, left: seconds, done});
	}

	/** Stands somewhere on a road, looking along it, with the street there built. Null: none of the places tried would do */
	private async find(): Promise<LatLon | null> {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const street = this.systemManager.getSystem(StreetSystem);

		for (let i = 0; i < Tries; i++) {
			const spot = pickCandidate(this.used, Math.random);
			const landing = await findLanding(spot.lat, spot.lon).catch((): string => 'offline');

			if (typeof landing === 'string' || !await controls.visit(landing.x, landing.z, 0, StandSeconds, landing.isWater) ||
				!await this.until(() => isStreetBuilt() && street.nearLanes.length > 0, BuildSeconds)) {
				continue;
			}

			const road = pickOnLanes(street.nearLanes, Math.random);

			if (!road) {
				continue;
			}

			// a heading is turned from +z towards +x, a yaw from +x towards +z
			const yaw = MathUtils.normalizeAngle(Math.PI / 2 - road.heading);

			if (!await controls.visit(road.x, road.z, yaw, StandSeconds) ||
				!await this.until(isStreetBuilt, BuildSeconds, SettleSeconds)) {
				continue;
			}

			const {x, z} = controls.personPosition;
			const at = MathUtils.meters2degrees(x, z);
			const away = Math.hypot(x - road.x, z - road.z) / MathUtils.getMercatorScaleFactor(at.lat);

			if (away <= MostAway && whereIs(this.areas, at.lat, at.lon) &&
				this.used.every(other => distanceKm(other, at) >= GuessRules.apartKm)) {
				this.used.push(at);

				return {lat: at.lat, lon: at.lon};
			}
		}

		return null;
	}

	public update(deltaTime: number): void {
		if (Menu.mode !== 'guess' || Menu.open) {
			return;
		}

		const controls = this.systemManager.getSystem(ControlsSystem);

		if (!this.screen) {
			// once one stands on the map, whatever is asked of it after that is done
			if (controls.walkState !== 'off') {
				this.start();
			}

			return;
		}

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
