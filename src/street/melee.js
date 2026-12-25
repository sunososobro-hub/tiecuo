// Fighting the dead with bare hands: what a blow costs and whom it reaches. Weapons come later, as rows that change these numbers.
export const BLOW = {cost: 22, rest: .55, recover: 18, breathe: .8, reach: 1.5, arc: .9, stun: .7, push: .45, falls: 3, noise: 14};      // stamina out of 100, seconds, metres, radians either side

export function createFighter() {
	let stamina = 100, rest = 0, breathe = 0;
	return {
		get stamina() { return stamina; },
		update(dt) { rest -= dt; if ((breathe -= dt) <= 0) stamina = Math.min(100, stamina + BLOW.recover * dt); },
		/** false when the arms are not back yet or there is no breath left */
		swing() { if (rest > 0 || stamina < BLOW.cost) return false; stamina -= BLOW.cost; rest = BLOW.rest; breathe = BLOW.breathe; return true; }
	};
}

/** The nearest one in front of the player; `yaw` as the camera has it (0 looks towards -z) */
export function reached(me, people, clear = () => true) {
	let best = null, d = BLOW.reach;
	for (const p of people) {
		if (!p.dead || p.away || p.felled || p.turning || Math.abs(p.y - me.y) > 1) continue;
		const dx = p.x - me.x, dz = p.z - me.z, e = Math.hypot(dx, dz), turn = Math.atan2(-dx, -dz) - me.yaw;
		if (e < d && (e < .3 || Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < BLOW.arc) && clear(p)) { best = p; d = e; }
	}
	return best;
}

/** One blow landing: it staggers, and after enough of them stays down. Returns true when it goes down */
export function strike(p) {
	p.hits = (p.hits ?? 0) + 1; p.stun = BLOW.stun; p.bite = 0;
	return p.felled = p.hits >= BLOW.falls;
}
