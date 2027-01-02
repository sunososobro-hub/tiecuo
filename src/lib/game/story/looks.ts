// What people look like who stand side by side in the survival story (#1148): ids with only another number at the end often come out with
// the same looks, and that shows when they stand in a row

/** So often another one is asked for */
const Tries = 40;

/** The looks of somebody who comes to those who have `taken` theirs; the same as alone when nobody has them. Twice only when there are no others */
export function pickLook(id: string, taken: readonly number[], lookOf: (id: string) => number): number {
	const own = lookOf(id);

	for (let i = 0, look = own; i < Tries; look = lookOf(`${++i} ${id}`)) {
		if (!taken.includes(look)) {
			return look;
		}
	}

	return own;
}

/** Of a group that comes together, always the same for the same ids */
export const pickLooks = (ids: readonly string[], lookOf: (id: string) => number): number[] => (
	ids.reduce((looks, id) => [...looks, pickLook(id, looks, lookOf)], [] as number[])
);
