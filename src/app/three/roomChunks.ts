// The rooms of a tile are drawn as a few meshes, and not as one: a street has a hundred of them after a while, and all
// of them went to the graphics card again for every door that opened, 300 ms on a slow phone (#711)

/** So many corners fill a chunk. Smaller ones are more draw calls, larger ones take longer to put together */
export const ChunkCorners = 60000;

export interface Chunk<Room> {
	rooms: Room[];
	corners: number;
}

export interface ChunkPlan<Room, Kept extends Chunk<Room>> {
	kept: Kept[];
	/** Take each of these away when its rooms are shown by the new ones */
	gone: Kept[];
	made: Chunk<Room>[];
}

/** Which chunks stay as they are, and which are to be made, so that just these rooms are shown, each once */
export default function planChunks<Room, Kept extends Chunk<Room>>(
	chunks: Kept[], rooms: Room[], getCorners: (room: Room) => number, limit: number = ChunkCorners
): ChunkPlan<Room, Kept> {
	const wanted = new Set(rooms);
	const whole = chunks.filter(chunk => chunk.rooms.every(room => wanted.has(room)));
	const shown = new Set(whole.flatMap(chunk => chunk.rooms));
	const missing = rooms.filter(room => !shown.has(room));

	if (!missing.length) {
		return {kept: whole, gone: chunks.filter(chunk => !whole.includes(chunk)), made: []};
	}

	// only one that is not full grows
	const open = whole.find(({corners}) => corners < limit);
	const kept = whole.filter(chunk => chunk !== open);
	const made: Chunk<Room>[] = [];

	for (const room of [...open?.rooms ?? [], ...missing]) {
		let last = made[made.length - 1];

		if (!last || last.corners >= limit) {
			made.push(last = {rooms: [], corners: 0});
		}

		last.rooms.push(room);
		last.corners += getCorners(room);
	}

	return {kept, gone: chunks.filter(chunk => !kept.includes(chunk)), made};
}
