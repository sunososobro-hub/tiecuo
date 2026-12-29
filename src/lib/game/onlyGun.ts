// The first version had one weapon (#571, owner 2026-12-27): a submachine gun. The MG3 (#842) came as a second one, and
// the switch button goes between the two. The knives, bats and other guns are all still there: `OnlyGuns = null` brings them back.

import {ArmKinds, Arms} from "./arms";
import {GunKind, MaxRounds, Rounds} from "./guns";

export const OnlyGuns: readonly GunKind[] | null = ['smg', 'mg3'];

/**
 * Puts these guns into the hands, also of an older game. What else was in them goes home, where nothing is lost.
 * @returns what is held from now on; undefined leaves the choice to the player
 */
export function holdOnlyGuns(arms: Arms, homeArms: Arms, rounds: Rounds, only: readonly GunKind[] | null = OnlyGuns): GunKind | undefined {
	if (!only) {
		return undefined;
	}

	for (const kind of ArmKinds) {
		if (!(only as readonly string[]).includes(kind) && arms[kind]) {
			homeArms[kind] = (homeArms[kind] ?? 0) + arms[kind];
			arms[kind] = 0;
		}
	}

	for (const gun of only) {
		arms[gun] = 1;
		rounds[gun] = rounds[gun] || MaxRounds[gun];
	}

	return only[0];
}

/** The other one of them */
export const nextOnlyGun = (held: string | null, only: readonly GunKind[]): GunKind => (
	only[(only.indexOf(<GunKind>held) + 1) % only.length]
);
