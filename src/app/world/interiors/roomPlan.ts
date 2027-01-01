// What the rooms of a home are used for, by floor and size (#1189). Pure rules: areas in, room types of furnish.ts out.
// A home is what has this many floors and a ground floor no larger than this; everything else keeps its random rooms

const [LeastStoreys, MostStoreys] = [2, 4];
/** Square meters */
const MostGroundArea = 150;
/** Upstairs with two rooms only, the smaller one is a bathroom up to this size, square meters */
const MostSpareBath = 12;

export const isHome = (storeys: number, groundArea: number): boolean => (
	storeys >= LeastStoreys && storeys <= MostStoreys && groundArea <= MostGroundArea
);

/**
 * Downstairs: the living room behind the front door, then a kitchen and, with room for it, a bathroom.
 * Upstairs: two bedrooms and a bathroom. Where there are fewer rooms they are left out, never squeezed in
 * @param areas of the rooms of one floor, square meters
 * @param front the room behind the front door, only on the ground floor
 */
export default function planRooms(areas: number[], level: number, front: number = -1): string[] {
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

	for (const i of bySize.slice(0, 2)) {
		types[i] = '臥室';
	}

	if (bySize.length > 2) {
		types[bySize[2]] = '書房';
	}

	return types;
}
