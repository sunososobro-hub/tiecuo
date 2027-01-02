// The one weather of the page (#1298): rain, clouds, mist, wind and wet roads all read `weather.state`, nobody works out a part of it alone
import '../../../../partmoor/sky/weatherstate.js';
import {AlwaysClear, getChanges, listenWeather, NearGround, readAskedPlan, Spell, WeatherRules} from "~/lib/game/weather";

/** North of the map is +X */
const North = 90;
const Seed = 1;
/** A change is made known to the weather this long before it comes, seconds */
const Ahead = 1;

export class Weather {
	private made: PartmoorWeatherState;
	private changes: ReturnType<typeof getChanges>;
	private next: {kind: string; at: number} | void;
	/** Seconds since the plan began, as somebody else counts them too; null: this page alone */
	private clock: (() => number) | null = null;

	public constructor(private readonly asked: Spell[] | null = null) {
		this.begin(this.plan, Seed);
		listenWeather(() => this.clock || this.begin(this.plan, Seed));
	}

	/** What the address asks for goes before config.json */
	public get plan(): Spell[] {
		return this.asked ?? WeatherRules.plan;
	}

	/** The address asks for a weather of its own */
	public get isAsked(): boolean {
		return this.asked !== null;
	}

	/** Always the same numbers for all who draw in one frame */
	public get state(): PartmoorWeather {
		return this.made.state;
	}

	/** What the roads are told: how wet they are of what `wettest` allows */
	public get roads(): number {
		return this.made.state.wetness * WeatherRules.wettest;
	}

	private begin(plan: Spell[], seed: number): void {
		const {wets, dries} = WeatherRules;

		this.made = Partmoor.createWeatherState({
			weather: plan[0][0], weathers: {clear: AlwaysClear}, seed, north: North, windFrom: AlwaysClear.windFrom, nearGround: NearGround,
			surfaces: {ground: {wets, dries}}
		});
		this.changes = getChanges(plan);
		this.next = this.changes.next().value;
	}

	/**
	 * Two players under one sky: the same plan from the same moment on, and both get the same drops, gusts and puddles
	 * @param clock seconds since then, the same for both
	 */
	public share(plan: Spell[], seed: number, clock: () => number): void {
		this.begin(plan, seed);
		this.clock = clock;
		this.update(0);
	}

	/** The other one is gone: it goes on from here by this page's own time */
	public keepAlone(): void {
		this.clock = null;
	}

	/** Once in every frame, before anything is drawn. Seconds */
	public update(deltaTime: number): void {
		const time = Math.max(this.made.state.time, this.clock ? this.clock() : this.made.state.time + deltaTime);

		// all changes before `time` are told first: after a long while behind another page there may be several
		while (this.next && this.next.at <= time + Ahead) {
			this.made.set(this.next.kind, {at: this.next.at});
			this.next = this.changes.next().value;
		}

		this.made.updateTo(time);
	}
}

export default new Weather(typeof location === 'undefined' ? null : readAskedPlan(location.search));
