// Those of the island who are there in person round the player (#768): taken out of the counts of `lib/game/island` when one
// comes near, put back when one goes. No more bodies than the street had before (#728), so a phone draws no more
import {createHuman, createTurned, Human, Infection, InfectionWorld, Turned} from "../../../lib/game/infection";
import {findCell, IslandState} from "../../../lib/game/island";
import MathUtils from "~/lib/math/MathUtils";

/** 估, metres */
export const NearRules = {
	/** Living and dead together */
	bodies: 14,
	living: 10,
	/** The dead who come out of the counts, not bitten before one's eyes */
	strangers: 4,
	spawnNear: 16,
	spawnFar: 55,
	leave: 90,
	/** One of the dead this near is not taken away to make room */
	keep: 15
};

interface Point {
	x: number;
	z: number;
}

const getCell = ({x, z}: Point): number => {
	const {lat, lon} = MathUtils.meters2degrees(x, z);

	return findCell(lat, lon);
};

export default class Near {
	/** The cell each was taken from */
	private readonly homes: Map<Human | Turned, number> = new Map();
	private wait: number = 0;
	/** After a jump to the living (#849): none of them appears within `radius` of where one came down */
	public quiet: {x: number; z: number; radius: number} | null = null;

	public constructor(
		private readonly game: Infection,
		private readonly island: IslandState,
		private readonly looks: number,
		private readonly random: () => number = Math.random,
		private readonly cellAt: (at: Point) => number = getCell
	) {
	}

	private cellOf(one: Human | Turned): number {
		const here = this.cellAt(one);

		return here >= 0 ? here : this.homes.get(one) ?? 0;
	}

	/** The dead who are here, by cell */
	public dead(): Map<number, number> {
		const found = new Map<number, number>();

		for (const one of this.game.turned) {
			const i = this.cellOf(one);
			found.set(i, (found.get(i) ?? 0) + 1);
		}

		return found;
	}

	/** The whole island as numbers, those in person counted in */
	public count(): {live: number[]; dead: number[]} {
		const live = [...this.island.live];
		const dead = [...this.island.dead];
		this.game.humans.forEach(one => live[this.homes.get(one) ?? this.cellOf(one)]++);
		this.game.turned.forEach(one => dead[this.cellOf(one)]++);

		return {live, dead};
	}

	private putBack(me: Point, scale: number): void {
		const isGone = (one: Point): boolean => Math.hypot(one.x - me.x, one.z - me.z) > NearRules.leave * scale;

		this.game.humans.filter(isGone).forEach(one => this.takeBack(one));

		for (const one of this.game.turned.filter(isGone)) {
			this.release(one);
		}
	}

	/** One of the living is a number again */
	public takeBack(one: Human): void {
		this.island.live[this.homes.get(one) ?? this.cellOf(one)]++;
		this.homes.delete(one);
		this.game.humans.splice(this.game.humans.indexOf(one), 1);
	}

	private release(one: Turned): void {
		this.island.dead[this.cellOf(one)]++;
		this.homes.delete(one);
		this.game.turned.splice(this.game.turned.indexOf(one), 1);
	}

	/** A free place round the player, and its cell */
	private find(me: Point, world: InfectionWorld): {at: Point; cell: number} | null {
		const {scale} = world;
		const angle = this.random() * Math.PI * 2;
		const far = (NearRules.spawnNear + this.random() * (NearRules.spawnFar - NearRules.spawnNear)) * scale;
		const at = {x: me.x + Math.sin(angle) * far, z: me.z + Math.cos(angle) * far};
		const cell = this.cellAt(at);

		if (cell < 0 || !world.allows(at.x, at.z)) {
			return null;
		}

		const free = world.push(at, at.x, at.z, 0.3 * scale);

		return Math.hypot(free.x - at.x, free.z - at.z) > 0.05 * scale ? null : {at, cell};
	}

	/** One of the living at just this place (#860), out of the counts as any other; its cell may be empty, then another one gives */
	public place(at: Point, look: number): Human | null {
		const here = this.cellAt(at);
		const from = here >= 0 && this.island.live[here] > 0 ? here : this.island.live.findIndex(n => n > 0);

		if (here < 0 || from < 0) {
			return null;
		}

		const one = createHuman(at, look, this.random);
		this.island.live[from]--;
		this.homes.set(one, here);
		this.game.humans.push(one);

		return one;
	}

	/** Room for one more of the living: the farthest of the dead goes back into the counts */
	private makeRoom(me: Point, scale: number): boolean {
		const {humans, turned} = this.game;

		if (humans.length + turned.length < NearRules.bodies) {
			return true;
		}

		const far = (one: Turned): number => Math.hypot(one.x - me.x, one.z - me.z);
		const last = turned.filter(one => one.rising <= 0).sort((a, b) => far(b) - far(a))[0];

		if (!last || far(last) < NearRules.keep * scale) {
			return false;
		}

		this.release(last);

		return true;
	}

	/** Everybody back into the counts: the player jumps elsewhere (#849) */
	public clear(): void {
		const {humans, turned} = this.game;
		humans.forEach(one => this.island.live[this.homes.get(one) ?? this.cellOf(one)]++);
		turned.forEach(one => this.island.dead[this.cellOf(one)]++);
		humans.length = turned.length = 0;
		this.homes.clear();
		this.quiet = null;
	}

	/** A chase in view after a jump (#849): one quarry out of `cell` and one of the dead after it, if the counts have them */
	public stage(cell: number, preyAt: Point, chaserAt: Point): void {
		const {game, island} = this;
		const look = (): number => Math.floor(this.random() * this.looks) % this.looks;

		if (island.live[cell] > 0) {
			const prey = createHuman(preyAt, look(), this.random);
			island.live[cell]--;
			this.homes.set(prey, cell);
			game.humans.push(prey);
		}

		if (island.dead[cell] > 0) {
			const heading = Math.atan2(preyAt.x - chaserAt.x, preyAt.z - chaserAt.z);
			const one = createTurned(chaserAt, look(), heading, 0, this.random);
			island.dead[cell]--;
			this.homes.set(one, cell);
			game.turned.push(one);
		}

		game.total = game.humans.length + game.turned.length;
	}

	public update(me: Point, world: InfectionWorld, seconds: number): void {
		const {game, island} = this;
		this.wait -= seconds;

		if (this.wait > 0) {
			return;
		}

		this.wait = 0.5;
		this.putBack(me, world.scale);
		// the look of one bitten is that of the living, so both come from the same list
		const look = (): number => Math.floor(this.random() * this.looks) % this.looks;

		for (let i = 0; i < 16 && game.humans.length < NearRules.living; i++) {
			const found = this.find(me, world);

			const isQuiet = found && this.quiet &&
				Math.hypot(found.at.x - this.quiet.x, found.at.z - this.quiet.z) < this.quiet.radius;

			if (found && !isQuiet && island.live[found.cell] > 0 && this.makeRoom(me, world.scale)) {
				const one = createHuman(found.at, look(), this.random);
				island.live[found.cell]--;
				this.homes.set(one, found.cell);
				game.humans.push(one);
			}
		}

		if (game.turned.length < NearRules.strangers && game.humans.length + game.turned.length < NearRules.bodies) {
			const found = this.find(me, world);

			if (found && island.dead[found.cell] > 0) {
				// not the clothes of one who is here already (#820)
				const worn = new Set(game.turned.map(other => other.look));
				const unworn = Array.from({length: this.looks}, (_, i) => i).filter(i => !worn.has(i));
				const own = unworn.length > 0 ? unworn[Math.floor(this.random() * unworn.length) % unworn.length] : look();
				const one = createTurned(found.at, own, this.random() * Math.PI * 2, 0, this.random);
				island.dead[found.cell]--;
				this.homes.set(one, found.cell);
				game.turned.push(one);
			}
		}

		// for the pace of the dead
		game.total = game.humans.length + game.turned.length;
	}
}
