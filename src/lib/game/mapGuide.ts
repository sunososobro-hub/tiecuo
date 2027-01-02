// What a game puts on the two maps besides the ground (#1148): places of some kinds, the way to one of them, and home. The game hands
// it in, `Minimap` and `BigMap` read it. Null: the maps are as they are in every other game. No drawing, and nothing of one game

export interface MapSpot {
	x: number;
	z: number;
}

export type FacilityKind = 'convenience' | 'supermarket' | 'fuel' | 'pharmacy' | 'hospital' | 'police';

export const FacilityKinds: readonly FacilityKind[] = ['convenience', 'supermarket', 'fuel', 'pharmacy', 'hospital', 'police'];

/** A place of the map, by its kind: never its name */
export interface Facility extends MapSpot {
	id: string;
	kind: FacilityKind;
}

export interface MapGuide {
	facilities: readonly Facility[];
	/** What the player knows about one that is of no use any more, in a word; null when nothing is known against it */
	noteOf(facility: Facility): string | null;
	home: MapSpot | null;
	/** The player's own vehicles that stand somewhere */
	cars: readonly MapSpot[];
	/** Where one is led now, and the way that is left to there; no way is known: null, and one goes by the arrow */
	target: MapSpot | null;
	way: readonly [number, number][] | null;
	/** What is led to, and how far it is, in words */
	goal: string;
	distance: string;
	/** The one asked for by hand, instead of what the game would lead to */
	picked: Facility | null;
	pick(facility: Facility | null): void;
	/** Another text when anything on the small map is other than it was, besides where one stands */
	stamp?: string;
	/** Metres from the middle of the small map to its edge */
	range: number;
	words: {
		kinds: Record<FacilityKind, string>;
		home: string;
		car: string;
		target: string;
		lead: string;
		stop: string;
		/** Under the legend, now: the phone has no signal any more. Empty: nothing to say */
		note: string;
	};
}

let guide: MapGuide | null = null;
const listeners: Set<(hasOne: boolean) => void> = new Set();

export const getGuide = (): MapGuide | null => guide;

export function setGuide(next: MapGuide | null): void {
	const changed = !guide !== !next;
	guide = next;

	if (changed) {
		listeners.forEach(listener => listener(next !== null));
	}
}

export function onGuide(listener: (hasOne: boolean) => void): () => void {
	listeners.add(listener);
	listener(guide !== null);

	return () => {
		listeners.delete(listener);
	};
}
