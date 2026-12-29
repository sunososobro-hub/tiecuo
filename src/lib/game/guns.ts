// Guns (#37): there are few, only in police stations and army posts, at the places OpenStreetMap has them.
// What lies about after the outbreak is a small part of what the book of supplies has there: the rest
// is locked away and stays in the book. Pure numbers.

import type {Arms} from "./arms";
import {isDead, Survivor} from "./hunger";
import {getSupplies, shopSite, Site, siteKey, SupplyLedger, takeSupplies} from "./supplies";
import {distanceAndBearing, Place} from "./survival";
import {Tuning} from "./tuning";

export const GunKinds = ['pistol', 'rifle', 'worn_pistol', 'worn_carbine', 'smg', 'mg3'] as const;
export type GunKind = typeof GunKinds[number];
/** What is in the pocket: each gun takes only its own */
export type Rounds = Partial<Record<GunKind, number>>;

export type Post = 'police' | 'military';

/** 估：沒鎖起來、撿得到的有幾把、幾發；站多近才拿得到（公尺，營區的點在整塊地的中間）；身上最多帶幾發 */
export const Posts: Record<Post, {gun: GunKind; name: string; guns: number; rounds: number; reach: number}> = {
	police: {gun: 'pistol', name: '派出所', guns: 1, rounds: 12, reach: 25},
	military: {gun: 'rifle', name: '營區', guns: 2, rounds: 10, reach: 60}
};
/** What a magazine holds (#550): `rounds` is what is left in it, the spare ones never run out */
export const MaxRounds: Readonly<Record<GunKind, number>> = {
	get pistol(): number {
		return Tuning.game.pistolMag;
	},
	get rifle(): number {
		return Tuning.game.rifleMag;
	},
	get worn_pistol(): number {
		return Tuning.game.pistolMag;
	},
	get worn_carbine(): number {
		return Tuning.game.rifleMag;
	},
	get smg(): number {
		return Tuning.game.smgMag;
	},
	get mg3(): number {
		return Tuning.game.mg3Mag;
	}
};
/** 估：營區周圍多遠算危險，公尺；多幾隻殭屍 */
export const PostDanger = 150;
export const PostHerd = 6;

const isPost = (shop: string): shop is Post => shop in Posts;

/** What still lies about at the post */
export function getLoose(ledger: SupplyLedger, site: Site): {guns: number; rounds: number} {
	const post = 'shop' in site && isPost(site.shop) ? Posts[site.shop] : null;

	if (!post) {
		return {guns: 0, rounds: 0};
	}

	const taken = ledger.taken[siteKey(site)] ?? {};
	const {gun, ammo} = getSupplies(ledger, site);

	return {
		guns: Math.max(0, Math.min(gun, post.guns - (taken.gun ?? 0))),
		rounds: Math.max(0, Math.min(ammo, post.rounds - (taken.ammo ?? 0)))
	};
}

export interface PostFound {
	site: Site;
	post: Post;
	distance: number;
}

/** The nearest police station or army post one stands at */
export function findPost(places: Place[], lat: number, lon: number): PostFound | null {
	let best: PostFound = null;

	for (const place of places) {
		if (!place.shop || !isPost(place.shop)) {
			continue;
		}

		const {distance} = distanceAndBearing(lat, lon, place.lat, place.lon);

		if (distance <= Posts[place.shop].reach && (!best || distance < best.distance)) {
			best = {site: shopSite(place), post: place.shop, distance};
		}
	}

	return best;
}

/** Soldiers slept there, many of them: the dead are thick around an army post */
export function isNearPost(places: Place[], lat: number, lon: number): boolean {
	return places.some(place => place.shop === 'military' &&
		distanceAndBearing(lat, lon, place.lat, place.lon).distance <= PostDanger);
}

export interface GunFind {
	gun: GunKind;
	/** Whether a gun comes along, and how many rounds */
	takesGun: boolean;
	rounds: number;
	/** There is a gun, and no hand free for it */
	isFull: boolean;
}

/** What reaching in would give: null when nothing is left, or one is dead. Rounds are of no use without their gun */
export function findGun(
	arms: Arms, hasRoom: boolean, rounds: Rounds, survivor: Survivor, ledger: SupplyLedger, {site, post}: PostFound
): GunFind | null {
	const loose = getLoose(ledger, site);
	const {gun} = Posts[post];
	const has = arms[gun] > 0;

	if (isDead(survivor) || (!has && loose.guns === 0)) {
		return null;
	}

	const takesGun = !has && hasRoom;
	const got = has || takesGun ? Math.min(loose.rounds, MaxRounds[gun] - (rounds[gun] ?? 0)) : 0;

	if (!has && !hasRoom) {
		return {gun, takesGun: false, rounds: 0, isFull: true};
	}

	return takesGun || got > 0 ? {gun, takesGun, rounds: got, isFull: false} : null;
}

/** Out of the book and into the hands. False when nothing was got */
export function takeGun(
	arms: Arms, hasRoom: boolean, rounds: Rounds, survivor: Survivor, ledger: SupplyLedger, found: PostFound
): boolean {
	const find = findGun(arms, hasRoom, rounds, survivor, ledger, found);

	if (!find || find.isFull) {
		return false;
	}

	if (find.takesGun) {
		arms[find.gun] = (arms[find.gun] ?? 0) + takeSupplies(ledger, found.site, 'gun', 1);
	}

	rounds[find.gun] = (rounds[find.gun] ?? 0) + takeSupplies(ledger, found.site, 'ammo', find.rounds);

	return true;
}
