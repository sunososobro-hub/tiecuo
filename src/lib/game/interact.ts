// Everything one can do to a thing nearby is on one key, E (#587). With several in reach, the one looked at wins.

export interface Interaction {
	/** What the prompt says after the key: 開門, 上車 … */
	label: string;
	/** Where the thing is, map units */
	x: number;
	z: number;
	run: () => void;
	/** Said in the corner: in the middle it would lie over what one is riding (#1335) */
	isAside?: boolean;
}

/** How far the look is from the way to the thing, radians. `yaw` as the walking person's: 0 is towards +x */
const getAway = ({x, z}: Interaction, me: {x: number; z: number; yaw: number}): number => {
	const turn = Math.atan2(z - me.z, x - me.x) - me.yaw;

	return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
};

/** The one the crosshair is on, or nearest to it; null when there is nothing */
export function pickInteraction(offers: Iterable<Interaction>, me: {x: number; z: number; yaw: number}): Interaction | null {
	let best: Interaction = null;

	for (const offer of offers) {
		if (!best || getAway(offer, me) < getAway(best, me)) {
			best = offer;
		}
	}

	return best;
}
