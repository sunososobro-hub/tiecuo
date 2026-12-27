// The dead take hold before they bite (#543): one can struggle free, the raincoat takes the first bites, then health
// goes. Pure numbers: no drawing. Only the player; the neighbours are bitten as before.
import {Dead} from "./dead";
import {Tuning} from "./tuning";

/** What the player's body and raincoat can still take */
export interface Body {
	/** 0 to 1 */
	hp: number;
	/** Bites the raincoat still stops */
	coat: number;
}

export interface Grapple {
	body: Body;
	/** Those that have hold, the first one first */
	holders: Dead[];
	/** Seconds left to get free in */
	left: number;
	presses: number;
	/** Seconds no one can take hold again */
	safe: number;
	/** Seconds since the last bite */
	calm: number;
}

export type Bitten = 'coat' | 'torn' | 'hurt' | 'dead';

/** 估：被推開多遠，公尺 */
const Shove = 1;

export const createBody = (): Body => ({hp: 1, coat: Tuning.game.coatBlocks});

export const createGrapple = (body: Body = createBody()): Grapple =>
	({body, holders: [], left: 0, presses: 0, safe: 0, calm: 0});

export const isHeld = (grapple: Grapple): boolean => grapple.holders.length > 0;

/** More hands on one take more to shake off */
export const pressesNeeded = (grapple: Grapple): number => Tuning.game.escapePresses * grapple.holders.length;

/** False when one has only just got free */
export function grab(grapple: Grapple, dead: Dead): boolean {
	if (grapple.safe > 0 || dead.holding) {
		return false;
	}

	if (!isHeld(grapple)) {
		grapple.left = Tuning.game.struggleSeconds;
		grapple.presses = 0;
	}

	dead.holding = true;
	grapple.holders.push(dead);

	return true;
}

/** One lets go: pushed off and reeling. With the last one gone there is a moment's peace */
export function shakeOff(grapple: Grapple, dead: Dead, me: {x: number; z: number}, scale: number): void {
	const away = Math.atan2(dead.x - me.x, dead.z - me.z);

	dead.x += Math.sin(away) * Shove * scale;
	dead.z += Math.cos(away) * Shove * scale;
	dead.holding = false;
	dead.lunge = 0;
	dead.stagger = Tuning.game.shoveStagger;
	dead.wait = Tuning.game.shoveStagger;
	grapple.holders = grapple.holders.filter(other => other !== dead);

	if (!isHeld(grapple)) {
		grapple.safe = Tuning.game.grabSafe;
	}
}

export function release(grapple: Grapple, me: {x: number; z: number}, scale: number): void {
	for (const dead of [...grapple.holders]) {
		shakeOff(grapple, dead, me, scale);
	}
}

/** One push against them. True when that got one free */
export function struggle(grapple: Grapple, me: {x: number; z: number}, scale: number): boolean {
	if (!isHeld(grapple) || ++grapple.presses < pressesNeeded(grapple)) {
		return false;
	}

	release(grapple, me, scale);

	return true;
}

/** @returns what the teeth met, when the time to get free has run out */
export function passGrapple(grapple: Grapple, me: {x: number; z: number}, scale: number, seconds: number): Bitten | null {
	const {body} = grapple;
	grapple.safe = Math.max(0, grapple.safe - seconds);
	grapple.calm += seconds;

	if (!isHeld(grapple)) {
		if (grapple.calm > Tuning.game.regenDelay) {
			body.hp = Math.min(1, body.hp + seconds / Tuning.game.regenSeconds);
		}

		return null;
	}

	grapple.left -= seconds;

	if (grapple.left > 0) {
		return null;
	}

	release(grapple, me, scale);
	grapple.calm = 0;

	if (body.coat > 0) {
		body.coat--;

		return body.coat > 0 ? 'coat' : 'torn';
	}

	body.hp = Math.max(0, body.hp - Tuning.game.biteDamage);

	return body.hp > 0 ? 'hurt' : 'dead';
}
