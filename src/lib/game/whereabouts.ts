// Where one has been and where the own vehicle stands (#1401), for the two maps. RideSystem tells it, the maps read it. No drawing

export interface Spot {
	x: number;
	z: number;
}

/** A point is kept every so many metres; a longer way than that between two frames was no driving but a jump */
const Every = 8;
const Jump = 150;
/** About 24 km: the oldest go first */
const Most = 3000;

/** The way gone: null between two points where one was put somewhere else */
const track: (Spot | null)[] = [];
let vehicle: Spot = null;
let isRiding = false;
const listeners: Set<(isRiding: boolean) => void> = new Set();

export function addTrack(x: number, z: number, scale: number): void {
	const last = track[track.length - 1];
	const gone = last ? Math.hypot(x - last.x, z - last.z) / scale : Infinity;

	if (gone < Every) {
		return;
	}

	if (last && gone > Jump) {
		track.push(null);
	}

	track.push({x, z});

	if (track.length > Most) {
		track.splice(0, track.length - Most);
	}
}

export const getTrack = (): readonly (Spot | null)[] => track;

export const getOwnSpot = (): Spot | null => vehicle;

/** @param riding sits in it, so the map shows itself */
export function setOwnSpot(spot: Spot | null, riding: boolean): void {
	vehicle = spot;

	if (riding !== isRiding) {
		isRiding = riding;
		listeners.forEach(listener => listener(riding));
	}
}

export function onRiding(listener: (isRiding: boolean) => void): () => void {
	listeners.add(listener);
	listener(isRiding);

	return () => {
		listeners.delete(listener);
	};
}

/** The same place on the real map, six decimals: a tenth of a metre. Only a link, nothing of theirs is shown here */
export const googleMapUrl = ({lat, lon}: {lat: number; lon: number}): string =>
	`https://www.google.com/maps?q=${lat.toFixed(6)},${lon.toFixed(6)}`;
