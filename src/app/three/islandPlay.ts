import * as THREE from 'three/webgpu';
import ModelLibrary from "~/app/world/ModelLibrary";
import ControlsSystem from "~/app/systems/ControlsSystem";
import HandsSystem from "~/app/systems/HandsSystem";
import MapTimeSystem from "~/app/systems/MapTimeSystem";
import PeopleSystem from "~/app/systems/PeopleSystem";
import UISystem from "~/app/systems/UISystem";
import offerInteraction from "~/app/world/story/Interact";
import getActionDock from "~/app/world/story/ActionDock";
import BoothPanel from "~/app/world/play/BoothPanel";
import {Choice, Leave} from "~/app/world/play/PlayPanel";
import createLens from "~/app/world/play/lens";
import createGlows, {Glow} from "~/app/three/playGlows";
import createThings, {Things} from "~/app/three/playThings";
import playSound from "~/app/three/playSounds";
import {koiFood} from "~/app/three/islandLife";
import getRite, {Act, engaged, RitePlace} from "~/app/three/rite";
import {buildModel, fetchReserved, joinPlain} from "~/app/three/sceneryModels";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {getPrize} from "~/lib/scenery/booths";
import {getHour, isOut} from "~/lib/scenery/folk";
import {IslandRise, IslandScale, isIslandShown, toIsland, toMap} from "~/lib/scenery/island";
import {
	addNote, askAgain, beginAsking, Deed, findSight, getAlong, getDay, getFerry, hearAnswer, isPitied, keepSave, loadSave, pickNearest, pickSpot, PlayFile,
	Rounds, Seat, Spot, Stele, ThreadRounds, ThreadStreak, toWalkYaw
} from "~/lib/scenery/play";
import {getTurn, Jiao} from "~/lib/scenery/worship";

// What one can do on the island beside walking (#1194): the small temples, lamps, wishes, a seat and a cup of tea, the stones on the
// mountain, two telescopes, the boat. Where and what is in src/resources/reserved/town/play.json; here is how. What is written or lit
// stays on this device: nobody else sees it, and nothing is asked of a server

/** From the middle of the town, as the town itself does. Meters */
const AskWithin = 2700;
const RetryAfter = 30;
/** Flames are looked for anew so often, and seen from so far, or from a mountain away if they are as big as that */
const LookEvery = 0.5;
const FlameReach = 75;
const BigFlame = 1.2;
const BigReach = 900;
const SeatReach = 1.45;
const SteleReach = 4.5;
/** One kneels so far in front of what has no cushion of its own. Meters */
const Ahead = 1.1;
const Chest = 1.25;
const EyeTall = 1.6;
const Cushion = 0.17;
/** One breath: in, and out */
const [BreathIn, BreathOut] = [4, 6];
const LanternSeconds = 60;
const ThreadSeconds = 3.2;
const TowerSeconds = 5;
const LensZoom = 7;
const FeedSeconds = 6;
const SweepSeconds = 2.2;
const HeapReach = 2.4;
const Day = 24;
/** What one eats standing is so far before one, and how far under the eyes, and goes up to the mouth that often. Meters, seconds */
const [HandAhead, HandBelow, HandRise, BiteEvery] = [0.5, 0.38, 0.2, 1.5];
/** Sitting, above the ground of the seat */
const StoolTall = 0.42;
const SeatTall = 0.49;

/** Round the great figure by itself, meters a second, and how fast the head turns into the next stretch */
const RoundPace = 2.7;
const RoundTurn = 2.5;

const loadPlay = async (): Promise<PlayFile> => JSON.parse(new TextDecoder().decode(await fetchReserved('town', 'play.json')));

/** In the sky, or on its way to a wrist: where it is, `time` seconds on. Null when it is gone */
type Floating = (time: number) => Glow[] | null;

/** One sits, or looks through a telescope */
interface Stay {
	x: number;
	z: number;
	turn: number;
	/** Where one goes back to, if not where one is */
	out: number[] | null;
	time: number;
	isSettled: boolean;
	/** It goes somewhere with one: no place to be held at */
	isMoving?: boolean;
	tick?(time: number, deltaTime: number): void;
	left?(): void;
}

const fill = (text: string, t: string, k: string): string => text.replace(/\{t\}/g, t).replace(/\{k\}/g, k);

export default function createIslandPlay(context: ThreeContext): ThreePart {
	if (!isIslandShown()) {
		return {};
	}

	const {systemManager} = context;
	const controls = (): ControlsSystem => systemManager.getSystem(ControlsSystem);
	const people = (): PeopleSystem => systemManager.getSystem(PeopleSystem);
	const rite = getRite(context);
	const save = loadSave();
	const origin = toMap(0, 0);
	const ground = new THREE.Group();
	const glows = createGlows(IslandScale);
	const lens = createLens();
	let booth: BoothPanel = null;
	const heaps: Set<number> = new Set();
	const floating: {at: number; where: Floating}[] = [];
	const said: Map<string, number> = new Map();
	let file: PlayFile = null;
	let things: Things = null;
	let boat: any = null;
	let rounds: Rounds = null;
	let state: 'gone' | 'loading' | 'there' = 'gone';
	let wait = 0;
	let time = 0;
	let lookIn = 0;
	let flames: Glow[] = [];
	let hour = 12;
	/** In the island's own meters */
	let me = {x: Infinity, y: 0, z: Infinity};
	let stay: Stay = null;
	/** Whose buttons are there without being held: one goes away from them by walking */
	let open: Spot = null;
	let menuOpen = false;
	/** Where one was sent a moment ago */
	let arriving: {x: number; y: number; z: number; until: number; next: number} = null;

	ground.position.set(origin.x, 0, origin.z);
	ground.rotation.y = -Math.PI / 2;
	ground.scale.set(IslandScale, IslandRise, IslandScale);

	const load = async (): Promise<void> => {
		const play = await loadPlay();

		things = await createThings(ground);
		boat = await buildModel(joinPlain(await ModelLibrary.loadModel('townFerry')));
		boat.rotation.order = 'YXZ';
		ground.add(boat, glows.mesh);
		await rite.prepare();
		await context.warmup.prepare(ground);
		context.world.add(ground);
		rounds = new Rounds(play.round);
		play.heaps.forEach((_, i) => heaps.add(i));
		file = play;
		layOut();
		state = 'there';
	};

	const sound = (name: string): void => file.sounds[name] && playSound(controls(), file.sounds[name]);
	const keep = (): void => keepSave(save);
	const isDone = (key: string): boolean => save.days[key] === getDay(new Date());
	const say = (text: string, small: string = ''): void => rite.panel.say(text, small);

	/** What hangs on the racks and lies in the yard of the monastery */
	const layOut = (): void => {
		const rack = file.spots.find(({id}) => id === 'tags');

		things.put('leaves', [...heaps].map(i => [...file.heaps[i].slice(0, 3), i * 2.1, 0.95 + i % 3 * 0.15]));
		things.put('tag', (save.notes.tags ?? []).map((_, i) => {
			const [x, y, z] = rack.at;

			return [x - 1.47, y + 2.1 - Math.floor(i / 6) * 0.62, z - 2.5 + i % 6 + 0.1, Math.PI / 2, 1];
		}));
		things.put('ingot', Array.from({length: Math.min(save.counts.ingot ?? 0, 24)}, (_, i) => {
			const [x, y, z] = file.spots.find(({id}) => id === 'caishen').deeds.find(({key}) => key === 'ingot').to;
			const ring = Math.floor(i / 6);

			return [x + Math.cos(i * 1.05 + ring * 0.5) * (0.24 - ring * 0.05), y - 0.04 + ring * 0.07, z + Math.sin(i * 1.05 + ring * 0.5) * (0.24 - ring * 0.05), i * 1.7, 0.8];
		}));
	};

	const throwFrom = (deed: Deed): void => {
		if (!deed.throws || !deed.to) {
			return;
		}

		things.fly(deed.throws, [me.x, me.y + Chest, me.z], deed.to, deed.count ?? 1);
	};

	/** The next of its lines, or any of them */
	const pickLine = ({lines = [['']], any, key}: Deed): string[] => {
		const turn = any ? Math.floor(Math.random() * lines.length) : (said.get(key) ?? -1) + 1;

		said.set(key, turn);
		return lines[turn % lines.length];
	};

	/** It happens: what flies, sounds, is said and kept */
	const finish = (deed: Deed, t: string = '', k: string = ''): void => {
		const [words, small = ''] = pickLine(deed);

		throwFrom(deed);

		if (deed.sound) {
			sound(deed.sound);
		}

		say(fill(words, t, k), deed.name ? [deed.name, small].filter(Boolean).join('・') : fill(small, t, k));
		save.days[deed.key] = getDay(new Date());
		save.counts[deed.key] = (save.counts[deed.key] ?? 0) + 1;
		keep();
		lookIn = 0;

		if (things) {
			layOut();
		}
	};

	/** For a card or a slip the pointer is needed */
	const freePointer = (): void => {
		if (document.pointerLockElement) {
			document.exitPointerLock();
		}
	};

	const ask = (deed: Deed, done: (t: string, k: string) => void): void => {
		if (deed.slip) {
			freePointer();
			rite.panel.ask(deed.slip, done);
		} else {
			done('', '');
		}
	};

	const runSteps = (deed: Deed): Act => {
		// what is copied out is another text each time
		const steps = [...deed.steps, ...deed.key === 'copy' ? [[pickLine(deed)[0].length * 0.28 + 1, '', ''] as [number, string, string]] : []];
		const text = deed.key === 'copy' ? deed.lines[(said.get(deed.key) ?? 0) % deed.lines.length][0] : '';
		let shown = '';

		// said again by `finish`
		if (deed.key === 'copy') {
			said.set(deed.key, (said.get(deed.key) ?? 1) - 1);
		}

		if (deed.sound) {
			sound(deed.sound);
		}

		return seconds => {
			let from = 0;

			for (const [long, words, small] of steps) {
				if (seconds < from + long) {
					// one sign after another under the brush
					const now = words || text.slice(0, Math.floor((seconds - from) / 0.28) + 1);

					if (now !== shown) {
						shown = now;
						rite.panel.say(now, small, true);
					}

					return true;
				}

				from += long;
			}

			finish(deed);
			return false;
		};
	};

	const releaseLantern = (): void => {
		const from = {...me};
		const turn = Math.random() * 6;

		floating.push({at: time, where: t => {
			if (t > LanternSeconds) {
				return null;
			}

			// slowly at first, then with the wind to the south-east
			const up = 1.3 * (t - 4 * (1 - Math.exp(-t / 4)));
			const drift = Math.max(0, t - 1.5) ** 2 / (Math.max(0, t - 1.5) + 6);
			const strength = Math.min(1, t / 2.5, (LanternSeconds - t) / 12);

			return [[
				from.x + 1.2 + drift * 0.9 + Math.sin(t * 1.5 + turn) * 0.3, from.y + 1.5 + up, from.z + drift * 0.6, 3, 1, 0.6, 0.24, strength
			]];
		}});
	};

	/** The lighthouse flares up, and a beam goes round it once */
	const answerFromTower = (): void => {
		const {at: [[x, y, z]], color: [r, g, b]} = file.lamps.lighthouse;

		floating.push({at: time, where: t => t > TowerSeconds ? null : Array.from({length: 14}, (_, i): Glow => {
			const angle = t / TowerSeconds * Math.PI * 2 - Math.PI / 2;
			const strength = Math.sin(t / TowerSeconds * Math.PI);

			return [x + Math.sin(angle) * i * 2.2, y, z + Math.cos(angle) * i * 2.2, i ? 3 + i * 0.35 : 9, r, g, b, strength * (i ? 0.3 * (1 - i / 14) : 1)];
		})});
	};

	/** The red thread goes round the burner three times and comes to one's wrist */
	const sendThread = ({at: [x, , z]}: Spot, turn: number): void => {
		const [fx, fz] = [Math.sin(turn), Math.cos(turn)];
		const pot = {x: me.x + fx * 2.3, y: me.y + 1.35, z: me.z + fz * 2.3};
		const wrist = {x: x - fx * 0.1 + fz * 0.25, y: me.y + 1, z: z - fz * 0.1 - fx * 0.25};

		floating.push({at: time, where: t => t > ThreadSeconds + 1 ? null : Array.from({length: 26}, (_, i): Glow => {
			const s = Math.min(1, Math.max(0, t - i * 0.03) / ThreadSeconds);
			const round = Math.min(1, s / 0.6);
			const fly = Math.max(0, (s - 0.6) / 0.4);
			const angle = round * 3 * Math.PI * 2;
			const [px, py, pz] = [pot.x + Math.cos(angle) * 0.3, pot.y + round * 0.3, pot.z + Math.sin(angle) * 0.3];

			return [
				px + (wrist.x - px) * fly, py + (wrist.y - py) * fly + Math.sin(fly * Math.PI) * 0.35, pz + (wrist.z - pz) * fly,
				0.07, 1, 0.09, 0.13, Math.min(1, ThreadSeconds + 1 - t)
			];
		})});
	};

	/** 月老 is asked: three holy answers in a row, three rounds a day */
	const askForThread = (deed: Deed, spot: Spot): void => {
		const asking = beginAsking();

		try {
			Object.assign(asking, JSON.parse(save.days.asking ?? '{}'));
		} catch {
			// begun anew
		}

		const keepAsking = (): void => {
			save.days.asking = JSON.stringify(asking);
			keep();
		};
		const today = getDay(new Date());

		const begin = (wish: string): void => {
			const answer = askAgain(asking, today);

			keepAsking();

			if (answer !== 'asked') {
				say(answer === 'got today' ? '今天已求得紅線' : '今天的三輪已經求完', '明天再來');
				return;
			}

			throwOnce(wish);
		};
		const throwOnce = (wish: string): void => rite.begin(rite.toss(isPitied(asking) ? 'sheng' : undefined));
		const wishAnswer = (result: Jiao): string[] => {
			const wasPitied = isPitied(asking);
			const heard = hearAnswer(asking, result === 'sheng');
			const left = ThreadRounds - asking.rounds;

			keepAsking();

			if (heard === 'more') {
				later(1.6, () => throwOnce(''));
				return ['聖筊！月老點頭了', `連續 ${asking.streak} 個聖筊，再擲 ${ThreadStreak - asking.streak} 次`];
			}

			answer = null;

			if (heard === 'got') {
				save.counts.thread = (save.counts.thread ?? 0) + 1;
				keep();
				sound('bell');
				sendThread(spot, spot.stand[2]);
				return [wasPitied ? '月老感念你的誠心' : '連三聖筊！月老允了你的紅線', '紅線過爐後繫上手腕'];
			}

			return [
				result === 'xiao' ? '笑筊，月老笑你條件還沒想清楚' : '陰筊，緣分還在路上，別急',
				left ? `今天還可以求 ${left} 輪` : '今天的三輪已經求完，明日再來'
			];
		};

		if (asking.got === today) {
			say('今天已求得紅線', '明天再來重求');
			return;
		}

		ask(deed, wish => {
			addNote(save, deed.key, wish, '');
			answer = wishAnswer;
			begin(wish);
		});
	};
	/** Has a say in what a throw means, for now */
	let answer: RitePlace['answer'] = null;
	let waiting: {at: number; run: () => void} = null;
	const later = (seconds: number, run: () => void): void => {
		waiting = {at: time + seconds, run};
	};

	const deeds: Record<string, (deed: Deed, spot: Spot) => Act | null | void> = {
		say: deed => finish(deed),
		write: deed => ask(deed, (t, k) => {
			addNote(save, deed.key, t, k);
			finish(deed, t, k);
		}),
		read: deed => {
			const notes = [...save.notes[deed.key] ?? []].reverse();

			if (!notes.length) {
				const [words, small] = deed.lines?.[0] ?? ['這裡還沒有你的', '點一盞、寫一張，就會留在這裡'];

				say(words, small);
				return;
			}

			rite.panel.show({title: deed.label.replace(/^看/, ''), rows: notes.map(({text, kind}): [string, string] => [kind, text])});
		},
		lamp: deed => ask(deed, (t, k) => {
			save.lamps[deed.lamp] = (save.lamps[deed.lamp] ?? 0) + 1;

			if (deed.slip) {
				addNote(save, deed.key, t, k);
			}

			finish(deed, t, k);

			if (deed.lamp === 'randeng') {
				answerFromTower();
			}
		}),
		card: ({card}) => {
			freePointer();
			rite.panel.show(card);
		},
		steps: deed => runSteps(deed),
		feed: deed => {
			const {at: [px, py, pz], half} = pickNearest(file.ponds, me.x, me.y + 0.4, me.z, 30);
			const to = [
				Math.min(px + half[0] * 0.75, Math.max(px - half[0] * 0.75, me.x)), py, Math.min(pz + half[1] * 0.75, Math.max(pz - half[1] * 0.75, me.z))
			];

			things.fly('feed', [me.x, me.y + Chest, me.z], to, 7);
			Object.assign(koiFood, {x: to[0], z: to[2], until: FeedSeconds});
			finish(deed);
		},
		lantern: deed => ask(deed, (t, k) => {
			addNote(save, deed.key, t, k);
			releaseLantern();
			finish(deed, t, k);
		}),
		thanks: deed => {
			const note = (save.notes[deed.key] ?? []).find(({text}) => !text.endsWith('（已還願）'));

			if (!note) {
				say('還沒有要還願的願牌', '先許個願，成了再回來');
				return;
			}

			note.text += '（已還願）';
			finish(deed);
			// the wish of today may still be made
			delete save.days[deed.key];
			keep();
		},
		eat: deed => eat(deed),
		booth: deed => playBooth(deed),
		thread: askForThread,
		round: deed => goRound(deed)
	};

	/** At a table of the noodle shop, or standing, with what was bought in the hand */
	const eat = (deed: Deed): void => {
		const {thing, seconds: long = 3, seats = []} = deed;
		const seat = seats.filter(([x, , z]) => !people().folk?.isTaken(x, z))
			.sort((a, b) => Math.hypot(a[0] - me.x, a[2] - me.z) - Math.hypot(b[0] - me.x, b[2] - me.z))[0];
		let isOver = false;
		const end = (seconds: number): void => {
			if (seconds > long) {
				isOver = true;
				letGo();
				finish(deed);
			}
		};
		const left = (): void => {
			things.put(thing, []);

			if (!isOver) {
				say('');
			}
		};

		sound('soft');

		if (seat) {
			const [x, y, z, turn, ...bowl] = seat;

			things.put(thing, [[...bowl, turn]]);
			hold({x, z, turn, out: [me.x, me.z], tick: end, left}, 'table', y + StoolTall - SeatTall);
			controls().setCrouchToggled(true);
			rite.panel.say('老闆，一碗麵！', '走路鍵或推搖桿就起身', true);
			return;
		}

		hold({x: me.x, z: me.z, turn: null, out: null, tick: seconds => {
			const looks = Math.PI - controls().walkYaw;
			const bite = Math.sin(seconds / BiteEvery * Math.PI) ** 2;
			const ahead = HandAhead - bite * HandRise;

			things.put(thing, [[me.x + Math.sin(looks) * ahead, me.y + EyeTall - HandBelow + bite * HandRise, me.z + Math.cos(looks) * ahead, looks]]);
			end(seconds);
		}, left}, 'snack');
	};

	/** One stands at the booth until the board is put away */
	const playBooth = ({booth: name, prizes, label}: Deed): void => {
		const sounds = {shot: 'soft', pop: 'coin', pin: 'pin', slot: 'coin'};

		freePointer();
		booth ??= new BoothPanel();
		hold({x: me.x, z: me.z, turn: null, out: null});
		booth.open({
			name,
			finish: score => {
				const prize = getPrize(prizes, score);

				sound('bell');
				addNote(save, 'prizes', prize, label.replace(/^玩/, ''));
				keep();
				return `${score} ${name === 'balloon' ? '顆' : '分'}！獎品：${prize}`;
			},
			sound: what => sound(sounds[what]),
			closed: () => letGo()
		});
	};

	/** One is taken round it, three times, until one walks by oneself */
	const goRound = (deed: Deed): void => {
		const {path, laps, middle, radius, heights, lines} = file.round;
		const from = [me.x, me.z];
		const own = new Rounds({path, laps, middle, radius, heights, lines});

		say(...deed.lines[0] as [string, string]);
		hold({x: me.x, z: me.z, turn: null, out: null, isMoving: true, tick: (seconds, deltaTime) => {
			const {x, z, turn} = getAlong(path, from, seconds * RoundPace);
			const at = toMap(x, z);
			const system = controls();

			system.nudgeTo(at.x, at.z);
			system.turnView(getTurn(system.walkYaw, toWalkYaw(turn)) * Math.min(1, deltaTime * RoundTurn), (0.05 - system.walkPitch) * Math.min(1, deltaTime));

			if (own.walk(me.x, me.y, me.z) && own.laps === laps) {
				letGo();
			}
		}});
		// it goes on from wherever one is
		stay.out = null;
	};

	const run = (deed: Deed, spot: Spot): Act | null => {
		if (deed.hours && !isOut(deed, hour)) {
			say(deed.shut[0], deed.shut[1]);
			return null;
		}

		if (deed.again && isDone(deed.key)) {
			say(deed.again[0], deed.again[1]);
			return null;
		}

		return deeds[deed.do](deed, spot) || null;
	};

	/** One stands before it, held, as in the great hall */
	const standBefore = (spot: Spot): void => {
		const [x, z, turn, pitch] = spot.stand;
		const at = toMap(x, z);
		const own = new Set(['kneel', 'jiao', 'lot']);
		const collision = controls().collision;
		const feet = controls().feetHeight;

		rite.enter({
			...at, name: spot.name, y: collision?.getFloorHeight(at.x, at.z, feet) ?? feet, yaw: toWalkYaw(turn), pitch,
			ahead: spot.ahead ?? Ahead, cushion: spot.rest ?? (spot.ahead && !spot.id.startsWith('table') ? Cushion : 0.02), lot: spot.lot, asks: true,
			choices: spot.deeds.map(({label, do: what}, i): Choice => [own.has(what) ? what : `${i}`, label]),
			run: choice => {
				waiting = answer = null;
				return run(spot.deeds[Number(choice)], spot);
			},
			answer: result => answer?.(result) ?? null,
			left: () => {
				answer = null;
				waiting = null;
			}
		});
	};

	const shut = (): void => {
		if (open) {
			open = null;
			rite.panel.close();
		}
	};

	const use = (spot: Spot): void => {
		if (spot.stand) {
			standBefore(spot);
			return;
		}

		const now = (deed: Deed): void => {
			const act = run(deed, spot);

			if (act) {
				let isOver = false;

				hold({x: me.x, z: me.z, turn: null, out: null, tick: t => {
					isOver = !act(t);

					if (isOver) {
						letGo();
					}
				}, left: () => !isOver && say('')}, deed.pose);
			}
		};

		if (spot.deeds.length === 1) {
			now(spot.deeds[0]);
			return;
		}

		open = spot;
		freePointer();
		rite.panel.open(spot.name, spot.deeds.map(({label}, i): Choice => [`${i}`, label]), choice => {
			if (choice === Leave) {
				shut();
			} else {
				now(spot.deeds[Number(choice)]);
			}
		});
	};

	/** One stays in a place until one pushes the stick. @param height of the seat above the sea, meters */
	const hold = (place: Pick<Stay, 'x' | 'z' | 'turn' | 'out' | 'tick' | 'left' | 'isMoving'>, pose: string = null, height: number = null): void => {
		shut();
		stay = {...place, out: place.out ?? [me.x, me.z], time: 0, isSettled: false};
		engaged.by = 'stay';
		controls().setHeld(true);
		systemManager.getSystem(HandsSystem).isAway = true;

		if (pose) {
			people().posing = {
				pose, y: (height === null ? controls().feetHeight : height * IslandRise), turn: (place.turn ?? Math.PI - controls().walkYaw) - Math.PI / 2
			};
		}
	};

	const letGo = (): void => {
		if (!stay) {
			return;
		}

		const {left, out} = stay;

		stay = null;
		engaged.by = null;
		people().posing = null;
		controls().setCrouchToggled(false);

		if (out) {
			const back = toMap(out[0], out[1]);

			controls().nudgeTo(back.x, back.z);
		}

		controls().setHeld(false);
		systemManager.getSystem(HandsSystem).isAway = false;
		rite.panel.close();
		left?.();
	};

	const sitDown = ({at: [x, y, z, turn], kind, out}: Seat): void => {
		const {label, pose, lines, breath} = file.seatKinds[kind];
		const isCushion = pose === 'meditate';
		let minutes = 0;
		let shown = '';

		// whoever sat there before got up at the same place
		hold({x, z, turn, out: out ?? [x, z], tick: seconds => {
			if (breath && seconds > 6) {
				const into = (seconds - 6) % (BreathIn + BreathOut);
				const now = into < BreathIn ? '吸…' : '吐…';

				if (now !== shown) {
					shown = now;
					rite.panel.say(now, '', true);
				}

				if (Math.floor(seconds / 60) > minutes) {
					minutes++;
					save.minutes++;
					keep();

					if (minutes % 5 === 0) {
						sound('bell');
					}
				}
			} else if (kind === 'chat' && seconds > 7 * (minutes + 1)) {
				minutes++;
				say(...lines[minutes % lines.length] as [string, string]);
			}
		}, left: () => {
			if (breath && minutes > 0) {
				say(`坐了 ${minutes} 分鐘`, `一共靜坐 ${save.minutes} 分鐘`);
			} else {
				say('');
			}
		}}, pose, isCushion ? y : y - SeatTall);
		controls().setCrouchToggled(true);

		if (breath) {
			sound('bell');
		}

		say(...lines[0] as [string, string]);
		rite.panel.open(label.replace('坐下，', ''), [], () => letGo(), '起身');
	};

	const lookThrough = ({name, at: [x, , z, turn], eye}: PlayFile['scopes'][0]): void => {
		const wasThirdPerson = controls().isThirdPerson;

		if (wasThirdPerson) {
			controls().toggleThirdPerson();
		}

		hold({x: eye[0], z: eye[2], turn, out: [x - Math.sin(turn) * 0.9, z - Math.cos(turn) * 0.9], tick: () => {
			const system = controls();
			// back from the way of the map to that of the island
			const looks = Math.PI - system.walkYaw;
			const sight = findSight(file.sights, [eye[0], eye[1], eye[2]], looks, -system.walkPitch);

			lens.name(sight ? `${sight.name}　約 ${Math.round(sight.away / 10) * 10} 公尺` : '');
		}, left: () => {
			lens.close();
			controls().magnify(1);

			if (wasThirdPerson && !controls().isThirdPerson) {
				controls().toggleThirdPerson();
			}
		}});
		controls().magnify(LensZoom);
		lens.open();
		rite.panel.open(name, [], () => letGo());
	};

	const readStele = (stele: Stele): void => {
		const hasSeal = save.seals.includes(stele.id);
		const count = file.steles.filter(({id}) => save.seals.includes(id)).length;

		if (!hasSeal) {
			save.seals.push(stele.id);
			keep();
			sound('soft');
		}

		const all = count + Number(!hasSeal) === file.steles.length;

		freePointer();

		rite.panel.show({
			title: stele.name, lines: stele.lines, rows: [
				[`《${stele.from}》`, stele.verse],
				[`印「${stele.seal}」`, hasSeal ? '已經蓋過了' : `蓋好了，印帖上有 ${count + 1}／${file.steles.length} 枚`],
				...stele.side ? [[`面印「${stele.side}」`, '這一面走完了'] as [string, string]] : []
			],
			more: {label: '翻印帖', card: {
				title: `印帖　${count + Number(!hasSeal)}／${file.steles.length}`,
				rows: [
					...file.steles.map(({id, name, seal}): [string, string] => [save.seals.includes(id) ? seal : '○', name]),
					...all ? file.steleEnd.map((line): [string, string] => ['', line]) : []
				]
			}}
		});
	};

	const sweep = (index: number): void => {
		const [x, , z] = file.heaps[index];
		const turn = Math.atan2(x - me.x, z - me.z);

		sound('soft');
		say('掃落葉…', '做事用心，不黏住');
		hold({x: me.x, z: me.z, turn, out: null, tick: seconds => {
			if (seconds < SweepSeconds) {
				return;
			}

			heaps.delete(index);
			layOut();

			if (heaps.size) {
				say('掃好一堆', `還剩 ${heaps.size} 堆`);
			} else {
				say('謝謝你，辛苦了', '院子乾淨了。慢慢走，山不會跑。');
				save.counts.sweep = (save.counts.sweep ?? 0) + 1;
				keep();
				// the wind brings more
				later(90, () => {
					file.heaps.forEach((_, i) => heaps.add(i));
					layOut();
				});
			}

			letGo();
		}}, 'sweep');
	};

	const goTo = ({name, at: [x, y, z, turn]}: PlayFile['places'][0]): void => {
		const place = toMap(x, z);
		const system = controls();

		system.teleport(place.x, place.z);
		system.turnView(getTurn(system.walkYaw, toWalkYaw(turn)), -system.walkPitch);
		arriving = {x, y, z, until: time + 60, next: time + 2};
		say(`到了${name}`, y > 100 ? '山上的路和樹要一下子才會到齊' : '');
	};

	const showPlaces = (): void => {
		menuOpen = true;
		freePointer();
		rite.panel.list('傳送到哪裡', file.places.map(place => [place.name, (): void => goTo(place)]));
	};

	/** What burns now, and how far away it is seen */
	const lookForFlames = (): void => {
		flames = Object.entries(file.lamps).flatMap(([name, {color: [r, g, b], size, at, first = 0, hours}]) => {
			if (!isOut({hours}, hour)) {
				return [];
			}

			const reach = size > BigFlame || name === 'tower' ? BigReach : FlameReach;
			const isAtNight = hour >= 18 || hour < 5.5;
			// the tower is lit for the night, and by day one sees those that were lit by hand
			const count = Math.min(at.length, (name === 'tower' && isAtNight ? at.length : first) + (save.lamps[name] ?? 0));
			const isToday = name !== 'randeng' || isDone(name);
			const strength = size > 20 ? 0.16 : name === 'tower' && !isAtNight ? 0.6 : 0.95;

			return !isToday || Math.hypot(at[0][0] - me.x, at[0][2] - me.z) > reach ? [] :
				at.slice(0, count).map(([x, y, z]): Glow => [x, y, z, size, r, g, b, strength]);
		});
	};

	const drawGlows = (): void => {
		const now = floating.flatMap(one => one.where(time - one.at) ?? []);

		for (let i = floating.length - 1; i >= 0; i--) {
			if (floating[i].where(time - floating[i].at) === null) {
				floating.splice(i, 1);
			}
		}

		glows.set([...now, ...flames]);
		glows.update(time);
	};

	const moveBoat = (): void => {
		const at = getFerry(file.ferry, time);

		boat.position.set(at.x, -0.48 + Math.sin(time * 3.1) * 0.05, at.z);
		// it turns where it lies, slowly
		boat.rotation.y += Math.atan2(Math.sin(at.turn - boat.rotation.y), Math.cos(at.turn - boat.rotation.y)) * 0.02;
		boat.rotation.z = Math.sin(time * 0.7) * 0.015;
		boat.visible = Math.hypot(at.x - me.x, at.z - me.z) < 320;
	};

	const offer = (isFree: boolean): void => {
		const system = controls();
		const person = system.personPosition;
		const looker = {x: person.x, z: person.z, yaw: system.walkYaw};
		const put = (source: string, thing: {at: number[]} | null, label: string, runs: () => void): void => {
			const at = thing && toMap(thing.at[0], thing.at[2]);

			offerInteraction(source, isFree && at ? {x: at.x, z: at.z, label, run: runs} : null, looker);
		};
		const spot = isFree && !open ? pickSpot(file.spots.filter(({hours}) => isOut({hours}, hour)), me.x, me.y, me.z) : null;
		const seat = isFree ? pickNearest(file.seats, me.x, me.y, me.z, SeatReach) : null;
		const isSeatFree = seat && !people().folk?.isTaken(seat.at[0], seat.at[2]);
		const scope = isFree ? pickNearest(file.scopes, me.x, me.y, me.z, 1.6) : null;
		const stele = isFree ? pickNearest(file.steles, me.x, me.y, me.z, SteleReach) : null;
		const heap = isFree ? pickNearest(file.heaps.map((at, index) => ({at, index})).filter(({index}) => heaps.has(index)), me.x, me.y, me.z, HeapReach) : null;

		// what is before one and not under one's feet
		put('play', spot && {at: spot.stand ? [spot.stand[0] + Math.sin(spot.stand[2]) * 4, 0, spot.stand[1] + Math.cos(spot.stand[2]) * 4] : spot.at},
			spot && (spot.label ?? spot.deeds[0].label), () => use(spot));
		put('seat', isSeatFree ? seat : null, seat && file.seatKinds[seat.kind].label, () => sitDown(seat));
		put('scope', scope, '望遠鏡', () => lookThrough(scope));
		put('stele', stele, '看碑', () => readStele(stele));
		put('heap', heap, '掃落葉', () => sweep(heap.index));
		getActionDock().show('G', isFree && !open && Math.hypot(me.x, me.z) < AskWithin ? '傳送' : null, showPlaces);
	};

	/** With it to one's right, three times */
	const countRounds = (): void => {
		if (!rounds.walk(me.x, me.y, me.z)) {
			return;
		}

		const {laps, lines} = file.round;
		const [words, small] = lines[rounds.laps === laps ? 1 : 0];

		say(words.replace('{n}', `${rounds.laps}`), small.replace('{m}', `${laps - rounds.laps}`));

		if (rounds.laps === laps) {
			rounds.laps = 0;
			sound('bell');
		}
	};

	const update = (deltaTime: number): void => {
		const system = controls();
		const feet = system.feetHeight;
		const person = system.personPosition;

		me = {...toIsland(person.x, person.z), y: (feet ?? person.y) / IslandRise};
		time += deltaTime;
		rite.update(deltaTime);
		rite.panel.update();
		wait -= deltaTime;

		const isNear = Math.hypot(me.x, me.z) < AskWithin;

		if (state === 'gone' && isNear && wait <= 0) {
			state = 'loading';
			load().catch(e => {
				console.error('There is nothing to do on the island', e);
				state = 'gone';
				wait = RetryAfter;
				ground.clear();
			});
		}

		if (state !== 'there') {
			return;
		}

		ground.visible = isNear && context.mapShare < 1;
		hour = getHour(systemManager.getSystem(UISystem).mapTime) % Day;
		lookIn -= deltaTime;

		if (lookIn <= 0) {
			lookIn = LookEvery;
			lookForFlames();
		}

		if (isNear) {
			drawGlows();
			moveBoat();
			things.update(deltaTime);
		}

		if (waiting && time > waiting.at) {
			const {run: next} = waiting;

			waiting = null;
			next();
		}

		const isOnFoot = feet !== null && !system.isBusy && !system.isSwimming;

		// one comes down before the paving is there, and it then lies over one's head: once more, until one stands on it
		if (arriving && isOnFoot && time > arriving.next) {
			arriving.next = time + 2;

			if (time > arriving.until || Math.hypot(me.x - arriving.x, me.z - arriving.z) > 3) {
				arriving = null;
			} else if (arriving.y - me.y > 1) {
				const at = toMap(arriving.x, arriving.z);

				system.stepTo(at.x, at.z);
			}
		}

		if (stay) {
			const at = toMap(stay.x, stay.z);
			const away = Math.hypot(person.x - at.x, person.z - at.z);

			if (!isOnFoot || system.isPushing && !rite.panel.isReading && !booth?.isOpen && stay.time > 0.6 || away > 8 && !stay.isMoving) {
				letGo();
				return;
			}

			stay.time += deltaTime;

			if (!stay.isSettled && !stay.isMoving) {
				const share = 1 - Math.exp(-7 * deltaTime);

				system.nudgeTo(person.x + (at.x - person.x) * share, person.z + (at.z - person.z) * share);

				if (stay.turn !== null) {
					system.turnView(getTurn(system.walkYaw, toWalkYaw(stay.turn)) * share, (0.05 - system.walkPitch) * share);
				}

				stay.isSettled = stay.time > 1;
			}

			stay.tick?.(stay.time, deltaTime);

			if (stay?.isMoving) {
				countRounds();
			}

			offer(false);
			return;
		}

		if (open && (!isOnFoot || pickSpot([{...open, reach: open.reach + 1, box: open.box?.map(half => half + 1)}], me.x, me.y, me.z) === null)) {
			shut();
		}

		if (isOnFoot && !engaged.by) {
			countRounds();
		}

		menuOpen = menuOpen && rite.panel.isReading;
		offer(isOnFoot && !engaged.by && !menuOpen && !rite.panel.isReading);
	};

	return {update};
}
