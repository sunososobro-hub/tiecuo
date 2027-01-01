// What the rooms of a home are used for, by floor and size (#1189). Pure rules: areas in, room types of furnish.ts out.
// A home is what has this many floors and a ground floor no larger than this; everything else keeps its random rooms

const [LeastStoreys, MostStoreys] = [2, 4];
/** Square meters */
const MostGroundArea = 150;
/** Upstairs with two rooms only, the smaller one is a bathroom up to this size, square meters */
const MostSpareBath = 12;
/** A room of this size, square meters, is a bedroom rather than the one that the stairs come up in */
const LeastBedroom = 6;

export const isHome = (storeys: number, groundArea: number): boolean => (
	storeys >= LeastStoreys && storeys <= MostStoreys && groundArea <= MostGroundArea
);

/**
 * Downstairs: the living room behind the front door, then a kitchen and, with room for it, a bathroom.
 * Upstairs: two bedrooms and a bathroom. Where there are fewer rooms they are left out, never squeezed in.
 * The room with the stairs is passed through: a study, if two other rooms can be the bedrooms
 * @param areas of the rooms of one floor, square meters
 * @param front the room behind the front door, only on the ground floor
 * @param stairs the room that the stairs are in, only upstairs
 */
export default function planRooms(areas: number[], level: number, front: number = -1, stairs: number = -1): string[] {
	const types: string[] = areas.map(() => '儲藏室');
	const bySize = areas.map((_, i) => i).filter(i => level > 0 || i !== front).sort((a, b) => areas[b] - areas[a] || a - b);

	if (level === 0) {
		if (front >= 0) {
			types[front] = '客廳';
		}

		if (bySize.length) {
			types[bySize[0]] = '廚房';
		}

		if (bySize.length > 1) {
			types[bySize[bySize.length - 1]] = '浴室';
		}

		return types;
	}

	const smallest = bySize[bySize.length - 1];
	const hasBath = bySize.length > 2 || bySize.length === 2 && areas[smallest] <= MostSpareBath;

	if (hasBath) {
		types[smallest] = '浴室';
		bySize.pop();
	}

	if (stairs >= 0 && bySize.filter(i => i !== stairs && areas[i] >= LeastBedroom).length >= 2) {
		bySize.sort((a, b) => Number(a === stairs) - Number(b === stairs));
	}

	for (const i of bySize.slice(0, 2)) {
		types[i] = '臥室';
	}

	if (bySize.length > 2) {
		types[bySize[2]] = '書房';
	}

	return types;
}

/** Square meters: how many rooms are lived in, the living room included, in a flat up to so large. The bathroom comes besides */
const FlatRooms: [number, number][] = [[26, 1], [44, 2], [66, 3]];
const MostFlatRooms = 4;

export const countFlatRooms = (area: number): number => FlatRooms.find(([most]) => area <= most)?.[1] ?? MostFlatRooms;

/**
 * A flat on one floor (#1189): one comes into the living room, the smallest room is the bathroom, then bedrooms and, from
 * three rooms on besides these, a kitchen. With one room only that is where one sleeps
 * @param areas of its rooms, square meters
 * @param front the room behind its door
 */
export function planFlatRooms(areas: number[], front: number): string[] {
	const types: string[] = areas.map(() => '儲藏室');
	const bySize = areas.map((_, i) => i).filter(i => i !== front).sort((a, b) => areas[b] - areas[a] || a - b);

	if (bySize.length && areas[bySize[bySize.length - 1]] <= MostSpareBath) {
		types[bySize.pop()] = '浴室';
	}

	types[front] = bySize.length ? '客廳' : '臥室';

	if (bySize.length > 1) {
		types[bySize.pop()] = '廚房';
	}

	bySize.forEach((i, n) => types[i] = n < 3 ? '臥室' : '書房');

	return types;
}
