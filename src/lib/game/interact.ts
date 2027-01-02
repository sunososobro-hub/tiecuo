import '../../../partmoor/interact/interact.js';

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

/** The one the crosshair is on, or nearest to it; null when there is nothing. `yaw` as the walking person's: 0 is towards +x */
export function pickInteraction(offers: Iterable<Interaction>, me: {x: number; z: number; yaw: number}): Interaction | null {
	return Partmoor.pickInteraction(offers, me);
}
