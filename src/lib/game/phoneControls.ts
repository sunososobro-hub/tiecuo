// The controls of a shooting game on a phone held sideways (#573): where every button is, which of the things one can do
// gets the one free place beside the trigger, a run that goes on by itself, and where the controls of a car are (they are partmoor's drivepad). Numbers only: no
// drawing, nothing of this game's rules.
// 自己寫 phoneControls：這次排程拿不到 partmoor 倉庫，之後搬成 partmoor 零件（疊在 `buttons`、`input` 上）

/** The middle as a part of the screen inside the notch and the home bar; the size as a part of its height, within pixels */
export interface Spot {
	x: number;
	y: number;
	size: number;
	min: number;
	max: number;
}

/** `near` gives the middle of its right edge instead: its words are of any length and grow to the left */
export const PhoneLayout = {
	stick: {x: 0.115, y: 0.72, size: 0.22, min: 72, max: 120},
	fire: {x: 0.885, y: 0.74, size: 0.2, min: 64, max: 104},
	near: {x: 0.815, y: 0.74, size: 0.16, min: 56, max: 72},
	/** Driving (#840): the slider that steers, `size` high and three times as wide, and the two tall pedals */
	wheel: {x: 0.17, y: 0.8, size: 0.17, min: 60, max: 80},
	gas: {x: 0.9, y: 0.77, size: 0.36, min: 128, max: 176},
	brake: {x: 0.77, y: 0.79, size: 0.32, min: 112, max: 156},
	/** Pushing the dead off (#743): above the trigger, only while one is close */
	push: {x: 0.885, y: 0.5, size: 0.16, min: 56, max: 72},
	/** The tongue of the one who plays the dead (#788): below and beside the bite, only while somebody is in reach */
	tongue: {x: 0.745, y: 0.91, size: 0.135, min: 48, max: 64},
	/** The leap of one of the dead on to somebody (#858): under the trigger */
	leap: {x: 0.885, y: 0.93, size: 0.135, min: 48, max: 64},
	/** The hunter's eye of the dead (#811): high above the trigger */
	eye: {x: 0.885, y: 0.28, size: 0.16, min: 56, max: 72},
	/** The hunter's ears (#864): beside the eye; while 翻找 stands there they wait behind the three dots */
	ear: {x: 0.775, y: 0.28, size: 0.16, min: 56, max: 72},
	/** One of the dead at a door and a piece to search (#815): the second one stands above the wall's button */
	search: {x: 0.815, y: 0.26, size: 0.16, min: 56, max: 72},
	/** The dead jumping to where the chase is (#849): on the left above the stick, beside the round map, away from bite and the eye */
	jump: {x: 0.27, y: 0.46, size: 0.15, min: 52, max: 68},
	/** Out of a car that has slowed down; on foot the other gun (#842) */
	leave: {x: 0.815, y: 0.5, size: 0.16, min: 56, max: 72},
	/** Snorkelling (#1122): up above down, under the right thumb; in the water there is nothing else there */
	rise: {x: 0.885, y: 0.54, size: 0.16, min: 56, max: 72},
	dive: {x: 0.885, y: 0.77, size: 0.16, min: 56, max: 72}
} satisfies Record<string, Spot>;

export type PhoneButton = keyof typeof PhoneLayout;

/** Width over height of what is not round; PhoneHud.scss draws them so */
export const PhoneAspect: Partial<Record<string, number>> = {wheel: 3, gas: 0.6, brake: 0.6};

/** The widest `near` may get, as a part of the width: the middle of the picture stays free */
export const NearWidth = 0.15;

export interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

export function getBox(name: PhoneButton, width: number, height: number): Box {
	const {x, y, size, min, max} = PhoneLayout[name];
	const across = Math.min(max, Math.max(min, size * height));
	const isPill = name === 'near' || name === 'leave' || name === 'search';
	const wide = isPill ? Math.max(across, NearWidth * width) : across * (PhoneAspect[name] ?? 1);
	const left = x * width - (isPill ? wide : wide / 2);
	const top = y * height - across / 2;

	return {left, top, right: left + wide, bottom: top + across};
}

/** Which of what can be done now stands beside the trigger: the first of `order`. The rest is behind the three dots */
export const pickNear = (shown: readonly string[], order: readonly string[]): string | null => (
	order.find(key => shown.includes(key)) ?? null
);

/**
 * The buttons with a place of their own: the trigger, the tongue (#788), the push (#743), and for one of the dead the way down and the
 * wall. The wall must not take the place beside the trigger: a door in reach belongs there (#810)
 */
export const getOwnPlace = (key: string, isDead: boolean, isSearching: boolean = false, isRiding: boolean = false): 'fire' | 'leap' | 'tongue' | 'push' | 'leave' | 'eye' | 'ear' | 'jump' | 'rise' | 'dive' | null => (
	// in a vehicle X is no change of guns and T is the radio, not the tongue: on the pedals neither may stand (#1307)
	isRiding && (key === 'X' || key === 'T') ? null :
	key === 'fire' ? 'fire' : key === 'Rise' ? 'rise' : key === 'Dive' ? 'dive' : isDead && key === 'H' ? 'leap' : isDead && key === 'T' ? 'tongue' : key === 'K' || isDead && (key === 'Z' || key === 'Q') ? 'push' :
		isDead && key === 'G' ? 'leave' : isDead && key === 'R' ? 'eye' : isDead && key === 'Y' && !isSearching ? 'ear' : isDead && key === 'B' ? 'jump' :
			// the living change guns above the place for doors (#842)
			!isDead && key === 'X' ? 'leave' : null
);

/** Pushed far ahead and let go there: the run goes on without the thumb. Pixels, y is down */
export const locksRun = (dx: number, dy: number, radius: number): boolean => (
	-dy >= radius * 2.1 && Math.abs(dx) <= -dy * 0.5
);
