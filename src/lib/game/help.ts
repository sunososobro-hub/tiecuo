// How much the others of the dead help the player (#878): so that they do not take every bite. The two numbers are
// `tuning.help` of config.json; the player may set his own in the settings, and such a game is off the list.
// 自己寫 help：只有當殭屍這個模式的平衡
import {Tuning} from "./tuning";

export interface Help {
	/** Of every hundred bitten, so many at the most are the others'. 100: they bite without limit */
	percent: number;
	/** With so many of the living left the others bite no more */
	leaveMe: number;
}

export const HelpLimits: Record<keyof Help, {least: number; most: number; step: number}> = {
	percent: {least: 0, most: 100, step: 5},
	leaveMe: {least: 0, most: 200, step: 5}
};

export const usualHelp = (): Help => ({percent: Tuning.help.percent, leaveMe: Tuning.help.leaveMe});

/** What the player set, kept as text; anything that cannot be read is the usual */
export function readHelp(text: string | null): Help {
	const help = usualHelp();

	try {
		const given = JSON.parse(text);

		for (const key of Object.keys(HelpLimits) as (keyof Help)[]) {
			const {least, most} = HelpLimits[key];
			const value = given?.[key];

			if (Number.isFinite(value) && value >= least && value <= most) {
				help[key] = Math.round(value);
			}
		}
	} catch (e) {
		// not written by this game
	}

	return help;
}

export const isUsualHelp = ({percent, leaveMe}: Help): boolean => (
	percent === Tuning.help.percent && leaveMe === Tuning.help.leaveMe
);

/**
 * How many more the others may bite by themselves, with `bitten` bitten in all, `mine` of them by the player, and `living`
 * left. A share and not a speed: however fast one plays, the player's part stays the same
 */
export function spareOf({percent, leaveMe}: Help, bitten: number, mine: number, living: number): number {
	const share = percent >= 100 ? Infinity : Math.floor(mine * 100 / (100 - percent)) - bitten;

	return Math.max(0, Math.min(share, living - leaveMe));
}

/**
 * How soon, a second, one of the others with somebody in reach bites: at the usual help after three seconds or so, time
 * enough to snatch him first
 */
export const rateOf = (percent: number): number => percent >= 100 ? Infinity : percent / 300;

/** In a game kept from before this rule: what of `bitten` is over the share, and so is left out of it */
export const beforeOf = ({percent}: Help, bitten: number, mine: number): number => (
	percent >= 100 ? 0 : Math.max(0, bitten - Math.floor(mine * 100 / (100 - percent)))
);
