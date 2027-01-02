// How much the game helps in the bends (#1408): which of the three ways is on, and what the sign before a bend says. Numbers
// are `rideHelp` of src/resources/config.json. The road and the helping hand itself are partmoor's `bends`; no drawing here.

import type {GameMode} from "./mode";
import type {Vehicle} from "./traffic";

/** 輕鬆: slows down and goes along the road by itself. 標準: only the sign before a bend. 硬派: nothing at all */
export type HelpLevel = 'easy' | 'standard' | 'hard';

export const HelpLevels: HelpLevel[] = ['easy', 'standard', 'hard'];
export const HelpNames: Record<HelpLevel, string> = {easy: '輕鬆', standard: '標準', hard: '硬派'};

const isLevel = (value: unknown): value is HelpLevel => HelpLevels.includes(value as HelpLevel);

const Numbers = {
	/** 輕鬆: m/s² to the side it keeps to in a bend (the tyres hold `tuning.moto.grip`), and m/s² it slows down with before one */
	hold: [5, 1, 20],
	brake: [4, 1, 20],
	/** 輕鬆: how firmly it goes along the road while nobody steers, 0 not at all to 1 */
	follow: [1, 0, 1],
	/** The sign: m/s² to the side at the speed it gives */
	signHold: [5.5, 1, 20],
	/** Bends that can be taken faster than this have none, km/h, nor those that turn less than this, degrees */
	signBelow: [95, 20, 200],
	signTurn: [15, 1, 180],
	/** How long before the bend it comes up, seconds */
	signSeconds: [4, 1, 15]
} as const;

type Start = GameMode | 'phone' | 'other';

/** What the button beside 下車 says (#1554): its name, and how the help is now */
const Button = {
	name: '過彎輔助',
	on: '開',
	off: '關'
};

const Usual = {
	/** What it is for */
	kinds: ['moto'] as Vehicle['type'][],
	/** Which one is on for who has chosen none: on a phone, or else by the way of playing */
	start: {phone: 'easy', relax: 'easy', race: 'standard', other: 'easy'} as Partial<Record<Start, HelpLevel>>,
	button: Button
};

const usualNumbers = (): Record<keyof typeof Numbers, number> =>
	Object.fromEntries(Object.entries(Numbers).map(([name, [usual]]) => [name, usual])) as Record<keyof typeof Numbers, number>;

export const RideHelp: typeof Usual & Record<keyof typeof Numbers, number> = {...Usual, ...usualNumbers()};

/** "rideHelp" of config.json. What makes no sense stays as it is */
export function applyRideHelp(raw?: unknown): void {
	const given = (raw ?? {}) as Record<string, unknown>;

	Object.assign(RideHelp, Usual, usualNumbers());

	for (const [name, [, least, most]] of Object.entries(Numbers)) {
		const value = given[name];

		if (typeof value === 'number' && value >= least && value <= most) {
			RideHelp[name as keyof typeof Numbers] = value;
		}
	}

	if (Array.isArray(given.kinds)) {
		RideHelp.kinds = given.kinds.filter((kind): kind is Vehicle['type'] => ['moto', 'scooter', 'car'].includes(kind));
	}

	if (given.start && typeof given.start === 'object') {
		RideHelp.start = {...Usual.start, ...Object.fromEntries(Object.entries(given.start).filter(([, level]) => isLevel(level)))};
	}

	if (given.button && typeof given.button === 'object') {
		RideHelp.button = {...Button, ...Object.fromEntries(Object.entries(given.button).filter(([name, value]) =>
			name in Button && typeof value === 'string' && value !== ''))};
	}
}

/** Without a choice of the player's own */
export const getUsualLevel = (mode: GameMode, isPhone: boolean): HelpLevel =>
	(isPhone ? RideHelp.start.phone : RideHelp.start[mode]) ?? RideHelp.start.other ?? 'easy';

export const readLevel = (kept: unknown): HelpLevel | null => isLevel(kept) ? kept : null;

/** How partmoor's `helpRide` is to help, or null where the player is left alone */
export const getHelp = (level: HelpLevel): {slow: {hold: number; brake: number}; follow: number} | null =>
	level === 'easy' ? {slow: {hold: RideHelp.hold, brake: RideHelp.brake}, follow: RideHelp.follow} : null;

/** The button that puts the help off and on (#1554). `key`: the one that does the same, empty for a finger */
export function getButton(level: HelpLevel, key: string): {text: string; state: string; isOn: boolean} {
	const {name, on, off} = RideHelp.button;
	const isOn = level === 'easy';

	return {text: key ? `${key} ${name}` : name, state: isOn ? on : off, isOn};
}

export interface BendView {
	/** 1 to the right, -1 to the left */
	way: 1 | -1;
	/** It comes back on itself */
	isHairpin: boolean;
	/** km/h, in fives */
	speed: number;
	isFast: boolean;
}

/** Nearer than this it is up however slowly one goes, metres */
const NearBend = 25;
/** Radians */
const Hairpin = 2.1;
/** km/h over the number before it is too fast */
const Over = 2;

/**
 * What the sign says now, or null. `last`: what it said before; the number only changes when the bend really does, not with
 * every small difference in the line
 * @param speed m/s
 */
export function getSign(
	level: HelpLevel, bend: {distance: number; way: 1 | -1; speed: number; turn: number} | null, speed: number, last: BendView | null
): BendView | null {
	if (level === 'hard' || !bend || bend.distance > Math.max(NearBend, speed * RideHelp.signSeconds)) {
		return null;
	}

	const best = bend.speed * 3.6;
	const isSame = last?.way === bend.way && Math.abs(best - last.speed) < 3.5;
	const shown = isSame ? last.speed : Math.max(5, Math.round(best / 5) * 5);

	return {way: bend.way, isHairpin: isSame && last.isHairpin || bend.turn > Hairpin, speed: shown, isFast: speed * 3.6 > shown + Over};
}
