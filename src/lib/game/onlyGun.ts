// The first version has one weapon (#571, owner 2026-12-27): a submachine gun, in the hands from the start and all the
// time. The knives, bats and other guns are all still there: `OnlyGun = null` brings them back, with the button to switch.

import {ArmKinds, Arms} from "./arms";
import {GunKind, MaxRounds, Rounds} from "./guns";

export const OnlyGun: GunKind | null = 'smg';

/**
 * Puts the one gun into the hands, also of an older game. What was in them goes home, where nothing is lost.
 * @returns what is held from now on; undefined leaves the choice to the player
 */
export function holdOnlyGun(arms: Arms, homeArms: Arms, rounds: Rounds, only: GunKind | null = OnlyGun): GunKind | undefined {
	if (!only) {
		return undefined;
	}

	for (const kind of ArmKinds) {
		if (kind !== only && arms[kind]) {
			homeArms[kind] = (homeArms[kind] ?? 0) + arms[kind];
			arms[kind] = 0;
		}
	}

	arms[only] = 1;
	rounds[only] = rounds[only] || MaxRounds[only];

	return only;
}
