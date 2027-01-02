// Finding the way in the survival story (#1148, W9): reads the roads and the places of the map around the player's house, finds the way
// to where one wants to go, and hands both maps what is on them (lib/game/mapGuide.ts). The rules are in lib/game/story/guide.ts, the
// finding itself is partmoor's `route`.
import {addRoads, aheadOn, createRoadNet, findRoute, followRoute, removeRoads, restOfRoute, RoadNet, Route, RoutePlace} from "../../../../../partmoor/route/route.js";
import {Facility, MapGuide, MapSpot, setGuide} from "../../../../lib/game/mapGuide";
import {readFacilities} from "../../../../lib/game/ownPlaces";
import {readRoads, roadTileAt, RoadZoom} from "../../../../lib/game/roadTiles";
import {AllFuel, facilityOf, GuideNumbers, Known, noteSeen, roundMetres, Seen, whatIsKnown} from "../../../../lib/game/story/guide";
import {fillAll, GuideWords} from "../../../../lib/game/story/words";
import fetchVectorTile from "../../../../lib/tile-processing/vector/providers/fetchVectorTile";

export interface GuideNow {
	x: number;
	z: number;
	/** Map units per metre */
	scale: number;
	seconds: number;
	/** Straight ahead, radians from north, clockwise */
	bearing: number;
	isDriving: boolean;
	/** Where the story would have one go now, and what it is there */
	goal: MapSpot | null;
	/** Where it will most likely be next: the roads to there are read already */
	next: MapSpot | null;
	home: MapSpot | null;
	cars: MapSpot[];
	hasSignal: boolean;
}

/** The way there, for the line at the top: radians clockwise from straight ahead, and how far. `isAlong` the road */
export interface Lead {
	turn: number;
	metres: number;
	isAlong: boolean;
}

/** Seconds between two tiles of roads: each one takes some milliseconds */
const TileEvery = 0.12;
/** Seconds between two looks at where one is on the way */
const FollowEvery = 0.2;
/** Seconds until the way is looked for again, when something has changed; and when nothing has */
const FindEvery = 1;
const AgainAfter = 12;
/** Who has not gone this far, metres, waits so many seconds: water may still come to be known */
const Moved = 5;
const AgainStanding = 60;
/** Seconds until a tile, or the places, that did not come are asked for again */
const RetryAfter = 20;
/** Tiles farther than this from both ends are let go: they are quickly read again. Metres */
const KeepWithin = 6000;
/** The arrow points to where the road is so many metres on */
const LookAhead = {walk: 18, drive: 40};
/** Metres: who was led somewhere by hand is there */
const Arrived = 25;
/** Is there water on the road? Looked at so far around, and every so many metres, where the town is there */
const WaterReach = 900;
const WaterEvery = 6;
/** Another shop has to be so much nearer before one is sent there instead */
const MuchNearer = 0.85;
/** How far it is to one is looked at again after so many metres */
const MeasuredAgain = 150;

const getKey = ({x, z}: MapSpot): string => `${x.toFixed(0)} ${z.toFixed(0)}`;

export default class Guide {
	private readonly net: RoadNet;
	/** Null while it is on its way */
	private readonly tiles: Map<string, true | null> = new Map();
	private facilities: Facility[] = [];
	private isAsked: boolean = false;
	private retryWait: number = 0;
	private tileWait: number = 0;
	private findWait: number = 0;
	private followWait: number = 0;
	private picked: Facility | null = null;
	private route: Route | null = null;
	private place: RoutePlace | null = null;
	/** What the way was last looked for with: where to, and with which roads */
	private asked: {to: MapSpot; version: number; isAll: boolean; isWide: boolean} | null = null;
	private offFor: number = 0;
	private lead: Lead | null = null;
	private readonly wet: Map<string, boolean> = new Map();
	/** How far it is by road to those that have been looked at, metres, and from where */
	private readonly drives: Map<string, {x: number; z: number; version: number; metres: number}> = new Map();
	private rest: [number, number][] | null = null;
	/** Where it was last looked from, and how many seconds ago */
	private from: {x: number; z: number; scale: number} = {x: 0, z: 0, scale: 1};
	private sinceFound: number = 0;
	/** What the story leads to, in words */
	public goalText: string = '';

	/**
	 * @param units `{n}` metres, and `{n}` kilometres
	 * @param isSunk a car would stand in deep water there; null where the town is not there yet
	 * @param known against the places, kept with the game
	 */
	public constructor(
		private readonly numbers: GuideNumbers, private readonly words: GuideWords, private readonly units: [string, string], private readonly around: {lat: number; lon: number},
		scale: number, private readonly isSunk: (x: number, z: number, heading: number) => boolean | null, public readonly known: Known
	) {
		this.net = createRoadNet({scale});
	}

	/** The way to go, or null: to nowhere, or nobody knows one, then there is only the straight line */
	public get way(): Lead | null {
		return this.lead;
	}

	public get asks(): Facility | null {
		return this.picked;
	}

	public getNote(facility: Pick<Facility, 'id' | 'kind'>): string | null {
		const seen = whatIsKnown(this.known, facility);

		return seen && this.words.seen[seen];
	}

	/** Of no use, as far as the player knows. Any shop of the map, by its number */
	public isBad(id: number): boolean {
		return this.known[String(id)] !== undefined;
	}

	/** What one sees there, null where nothing is wrong. True when it is news */
	public see(id: number | string, seen: Seen | null): boolean {
		return noteSeen(this.known, String(id), seen);
	}

	/** The phone says there is no more petrol anywhere */
	public hearOfFuel(): boolean {
		return noteSeen(this.known, AllFuel, 'dry');
	}

	/** Filling stations of the map, near and far */
	public get stations(): Facility[] {
		return this.facilities.filter(({kind}) => kind === 'fuel');
	}

	/**
	 * The one of these that is the shortest drive away; as long as no roads are known, the first. Asked now and then: each time it looks for
	 * one way and remembers the others, so that no frame has to find them all
	 * @param spots the nearest in a straight line first
	 * @param last the one it was: it stays unless another one is a good deal nearer
	 */
	public pickNearest<T extends MapSpot>({x, z}: MapSpot, scale: number, spots: T[], last: MapSpot | null): T | null {
		const costOf = (spot: T): number => this.drives.get(getKey(spot))?.metres ?? Infinity;
		const isOld = (spot: T): boolean => {
			const drive = this.drives.get(getKey(spot));

			return !drive || Math.hypot(drive.x - x, drive.z - z) > MeasuredAgain * scale || drive.metres === Infinity && drive.version !== this.net.version;
		};
		const shortest = Math.min(...spots.map(costOf));
		// one that is farther off in a straight line than another is by road cannot be nearer
		const next = spots.find(spot => isOld(spot) && !(Math.hypot(spot.x - x, spot.z - z) / scale > shortest));

		if (next && this.net.size > 0) {
			const way = findRoute(this.net, {x, z}, next, {isClosed: this.isClosed});

			this.drives.set(getKey(next), {x, z, version: this.net.version, metres: way ? way.before + way.length + way.after : Infinity});
		}

		const weigh = (spot: T): number => costOf(spot) * (last !== null && Math.hypot(last.x - spot.x, last.z - spot.z) < scale ? MuchNearer : 1);
		const best = spots.reduce((found, spot) => found && weigh(found) <= weigh(spot) ? found : spot, null as T | null);

		return best && weigh(best) < Infinity ? best : spots[0] ?? null;
	}

	/** Every frame one walks or drives */
	public update(now: GuideNow): void {
		const {x, z, scale, seconds} = now;
		const goal = this.picked ?? now.goal;

		this.askPlaces(seconds);

		if (this.picked && Math.hypot(this.picked.x - x, this.picked.z - z) < Arrived * scale) {
			this.picked = null;
		}

		this.findWait -= seconds;
		this.followWait -= seconds;

		if (goal) {
			const isAll = this.askRoads(now, goal);

			if (this.findWait <= 0) {
				this.findWait = FindEvery;
				this.find(now, goal, isAll);
			}
		} else {
			this.forget();

			if (now.next) {
				this.askRoads(now, now.next);
			}
		}

		if (this.followWait <= 0) {
			this.followWait = FollowEvery;
			this.follow(now, goal);
			this.tell(now, goal);
		}
	}

	private forget(): void {
		this.route = this.place = this.asked = this.lead = this.rest = null;
	}

	private askPlaces(seconds: number): void {
		this.retryWait -= seconds;

		if (this.isAsked || this.retryWait > 0) {
			return;
		}

		this.isAsked = true;
		readFacilities(this.around.lat, this.around.lon, this.numbers.reach, facilityOf).then(found => {
			this.facilities = found;
		}).catch(e => {
			console.warn('No places for the map', e);
			this.isAsked = false;
			this.retryWait = RetryAfter;
		});
	}

	/** The roads around the straight line to there, one tile after the other. True once all of them are there */
	private askRoads({x, z, scale, seconds}: GuideNow, to: MapSpot): boolean {
		const room = this.numbers.around[this.asked?.isWide ? 1 : 0] * scale;
		const [west, north] = roadTileAt(Math.max(x, to.x) + room, Math.min(z, to.z) - room);
		const [east, south] = roadTileAt(Math.min(x, to.x) - room, Math.max(z, to.z) + room);
		const missing: [number, number][] = [];
		const [hereX, hereY] = roadTileAt(x, z);

		for (let tileX = west; tileX <= east; tileX++) {
			for (let tileY = north; tileY <= south; tileY++) {
				if (!this.tiles.get(`${tileX}/${tileY}`)) {
					missing.push([tileX, tileY]);
				}
			}
		}

		this.tileWait -= seconds;

		const next = missing.filter(([tileX, tileY]) => !this.tiles.has(`${tileX}/${tileY}`))
			.sort((a, b) => Math.hypot(a[0] - hereX, a[1] - hereY) - Math.hypot(b[0] - hereX, b[1] - hereY))[0];

		if (next && this.tileWait <= 0) {
			this.tileWait = TileEvery;
			this.load(...next);
		}

		return missing.length === 0;
	}

	private async load(tileX: number, tileY: number): Promise<void> {
		const key = `${tileX}/${tileY}`;

		this.tiles.set(key, null);

		try {
			const data = await fetchVectorTile(tileX, tileY, RoadZoom);

			addRoads(this.net, key, data ? readRoads(data, tileX, tileY, this.numbers.roads) : []);
			this.tiles.set(key, true);
		} catch (e) {
			console.warn('No roads of tile', key, e);
			window.setTimeout(() => this.tiles.delete(key), RetryAfter * 1000);
		}
	}

	/** A piece of road under water, or that goes through it where the map has no bridge: cars stop there for good */
	private readonly isClosed = (a: [number, number], b: [number, number]): boolean => {
		const {x, z, scale} = this.from;

		if (Math.hypot((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - z) > WaterReach * scale) {
			return false;
		}

		const key = `${a[0].toFixed(1)},${a[1].toFixed(1)},${b[0].toFixed(1)},${b[1].toFixed(1)}`;

		if (!this.wet.has(key)) {
			const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
			const steps = Math.max(1, Math.round(Math.hypot(dx, dz) / (WaterEvery * scale)));
			let isWet = false;

			for (let i = 0; i < steps && !isWet; i++) {
				const t = (i + 0.5) / steps;
				const sunk = this.isSunk(a[0] + dx * t, a[1] + dz * t, Math.atan2(dx, dz));

				// not there yet: asked again next time
				if (sunk === null) {
					return false;
				}

				isWet = sunk;
			}

			this.wet.set(key, isWet);
		}

		return this.wet.get(key);
	};

	private find({x, z, scale, bearing, isDriving}: GuideNow, to: MapSpot, isAll: boolean): void {
		const {asked, place, net} = this;
		const isSame = asked !== null && Math.hypot(asked.to.x - to.x, asked.to.z - to.z) < scale;
		const isLost = place !== null && this.offFor > 1;
		// what was found with half of the roads may be a long way round
		const isMore = asked !== null && asked.version !== net.version && (this.route === null || isAll && !asked.isAll);

		this.sinceFound += FindEvery;
		// now and then in case there is more to know; who has not moved would only find the same again
		const isDue = this.sinceFound >= AgainAfter && (this.sinceFound >= AgainStanding || Math.hypot(x - this.from.x, z - this.from.z) > Moved * scale);

		if (isSame && !isLost && !isMore && !isDue) {
			return;
		}

		this.sinceFound = 0;
		this.from = {x, z, scale};
		this.route = net.size > 0 ? findRoute(net, {x, z}, to, {
			// `route` counts headings from east, as the wheels do
			heading: isDriving ? Math.PI / 2 - bearing : null, isClosed: this.isClosed
		}) : null;
		this.place = this.route && {at: 0} as RoutePlace;
		this.offFor = 0;
		this.asked = {to: {x: to.x, z: to.z}, version: net.version, isAll, isWide: isSame && asked.isWide || this.route === null && isAll};
		this.letGo(x, z, to, scale);
	}

	private letGo(x: number, z: number, to: MapSpot, scale: number): void {
		const far = KeepWithin * scale;

		for (const [key, isThere] of this.tiles) {
			const [tileX, tileY] = key.split('/').map(Number);
			const [[hereX, hereY], [toX, toY]] = [roadTileAt(x, z), roadTileAt(to.x, to.z)];
			const size = 611.5;

			if (isThere && Math.min(Math.hypot(tileX - hereX, tileY - hereY), Math.hypot(tileX - toX, tileY - toY)) * size > far) {
				removeRoads(this.net, key);
				this.tiles.delete(key);
			}
		}
	}

	private follow({x, z, scale, bearing, isDriving}: GuideNow, goal: MapSpot | null): void {
		const {route} = this;

		if (!goal) {
			return;
		}

		if (!route) {
			this.rest = null;
			this.lead = {turn: Math.atan2(goal.z - z, goal.x - x) - bearing, metres: Math.hypot(goal.x - x, goal.z - z) / scale, isAlong: false};
			return;
		}

		this.place = followRoute(route, x, z, this.place);

		const {at, aside, left} = this.place;
		const isEnd = route.length - at < 3;

		// out of the yard to the road one is beside it all the time, and the same at the other end
		this.offFor = aside > this.numbers.offRoute + (at < 5 ? route.before : 0) && !isEnd ? this.offFor + FollowEvery : 0;

		const next = isEnd ? goal : aheadOn(route, at + LookAhead[isDriving ? 'drive' : 'walk']);

		this.lead = {turn: Math.atan2(next.z - z, next.x - x) - bearing, metres: aside + left, isAlong: true};
		this.rest = restOfRoute(route, this.place);
	}

	public say(metres: number): string {
		const round = roundMetres(metres);

		return 'metres' in round ? fillAll(this.units[0], {n: round.metres}) : fillAll(this.units[1], {n: round.kilometres});
	}

	/** What is on the maps now */
	private tell({home, cars, isDriving, hasSignal}: GuideNow, goal: MapSpot | null): void {
		const {words, lead} = this;
		const spot = (one: MapSpot | null): string => one ? getKey(one) : '';
		const stamp = [
			Object.keys(this.known).length, hasSignal, this.facilities.length, this.picked?.id, spot(goal), spot(home), ...cars.map(spot),
			this.rest?.length, this.rest ? this.rest[0].map(Math.round).join(' ') : ''
		].join();
		const guide: MapGuide = {
			stamp,
			facilities: this.facilities, noteOf: facility => this.getNote(facility), home, cars, target: goal, way: this.rest,
			goal: this.picked ? fillAll(words.to, {kind: words.kinds[this.picked.kind]}) : this.goalText,
			distance: goal && lead ? fillAll(lead.isAlong ? words.along : words.straight, {distance: this.say(lead.metres)}) : '',
			picked: this.picked,
			pick: (facility): void => {
				this.picked = facility;
				this.findWait = this.followWait = 0;
			},
			range: this.numbers.range[isDriving ? 'drive' : 'walk'],
			words: {
				kinds: words.kinds, home: words.home, car: words.car, target: words.target, lead: words.lead, stop: words.stop,
				note: hasSignal ? '' : words.noSignal
			}
		};

		setGuide(guide);
	}

	/** Behind the home page, or dead: the maps are as in any other game */
	public clear(): void {
		setGuide(null);
	}
}
