// Fighting the dead: what a blow costs, whom it reaches, and the weapons lying about the houses. Every weapon is bare hands with other numbers.
export const BLOW = {cost: 22, rest: .55, recover: 18, breathe: .8, reach: 1.5, arc: .9, stun: .7, push: .45, falls: 3, noise: 14};      // stamina out of 100, seconds, metres, radians either side

const weapon = more => ({...BLOW, ...more});
/** A shot: no breath, far, has to be aimed, heard a long way, and every one uses up a round */
const PISTOL = weapon({cost: 0, rest: .6, reach: 15, arc: .12, falls: 1, push: .3, noise: 45, shot: true}), ROUNDS = 12;
/** The long gun of the barracks: the whole street in reach and the whole street hears it, slow to work and few rounds */
const RIFLE = weapon({cost: 0, rest: 1.4, reach: 40, arc: .08, falls: 1, push: .6, noise: 80, shot: true}), RIFLE_ROUNDS = 5;
/** The map's only gun in the first version (#571): fires on while the trigger is held; when, and how far off, is lib/game/autofire.ts */
const SMG = weapon({cost: 0, rest: .09, reach: 35, arc: .1, falls: 5, push: .1, noise: 50, shot: true});
export const WEAPONS = {球棒: weapon({cost: 28, rest: .8, reach: 2, push: .7, falls: 2, noise: 18}), 棍子: weapon({cost: 24, rest: .65, reach: 2.1, push: .8}), 菜刀: weapon({cost: 14, rest: .4, reach: 1.2, push: .25, falls: 2, noise: 8}), 柴刀: weapon({cost: 14, rest: .4, reach: 1.2, push: .25, falls: 2, noise: 8}), 手槍: PISTOL, 步槍: RIFLE, 舊手槍: PISTOL, 舊卡賓槍: RIFLE, 衝鋒槍: SMG, MG3: SMG};

/** Puts what a house holds into its rooms (`room.weapon`). There is only what is put here: nothing comes back */
export function stash(rooms, seed) {
	for (const r of rooms) {
		const found = {廚房: '菜刀', 儲藏室: '棍子', 倉庫: '棍子', 雜貨店: '棍子'}[r.type] ?? (['臥室', '客廳'].includes(r.type) && (seed + r.level) % 3 === 0 ? '球棒' : null);
		if (found) r.weapon = found;
		if (r.type === '派出所') { r.weapon = '手槍'; r.rounds = ROUNDS; }
		if (r.type === '營區') { r.weapon = '步槍'; r.rounds = RIFLE_ROUNDS; }
		if (r.type === '五金行') { r.stock = ['菜刀', '球棒', '棍子', '棍子']; r.weapon = r.stock.shift(); }      // a shop holds several, one in reach at a time
	}
}

/** One weapon in the hands at a time: what was held stays in the room (in a shop it goes to the back of the shelf). Returns what is held now */
export function take(room, held) {
	if (!room?.weapon) return held;
	const found = room.weapon;
	if (room.stock) { if (held) room.stock.push(held); room.weapon = room.stock.shift() ?? null; }
	else room.weapon = held;
	return found;
}

/** The rounds lying in a room go into the pocket, once */
export function loot(room) {
	const n = room?.rounds ?? 0;
	if (n) room.rounds = 0;
	return n;
}

export function createFighter() {
	let stamina = 100, rest = 0, breathe = 0;
	return {
		get stamina() { return stamina; },
		update(dt) { rest -= dt; if ((breathe -= dt) <= 0) stamina = Math.min(100, stamina + BLOW.recover * dt); },
		/** false when the arms are not back yet or there is no breath left */
		swing(blow = BLOW) { if (rest > 0 || stamina < blow.cost) return false; stamina -= blow.cost; rest = blow.rest; breathe = blow.breathe; return true; }
	};
}

/** The nearest one in front of the player; `yaw` as the camera has it (0 looks towards -z) */
export function reached(me, people, clear = () => true, blow = BLOW) {
	let best = null, d = blow.reach;
	for (const p of people) {
		if (!p.dead || p.away || p.felled || p.turning || Math.abs(p.y - me.y) > 1) continue;
		const dx = p.x - me.x, dz = p.z - me.z, e = Math.hypot(dx, dz), turn = Math.atan2(-dx, -dz) - me.yaw;
		if (e < d && (e < .3 || Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < blow.arc) && clear(p)) { best = p; d = e; }
	}
	return best;
}

/** One blow landing: it staggers, and after enough of them stays down. Returns true when it goes down */
export function strike(p, blow = BLOW) {
	p.hurts = (p.hurts ?? 0) + 1 / blow.falls; p.stun = blow.stun; p.bite = 0;      // 1 is down, however the blows were mixed
	return p.felled = p.hurts > .999;
}
