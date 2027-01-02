import type {TileHooks} from "./hooks";
import type VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";

/** Meters between the places that are looked at, and how exact the end is found */
const Step = 4;
const Exact = 0.05;
/** Meters: a shorter end stays with the deck */
const Least = 3;

type Trimmed = Pick<VectorPolyline, 'nodes' | 'osmReference'>;

/** The ids of the map are over 0: what it keeps of such a way goes by this one, for the rest of it gives way by its own */
export const getKeptId = (id: number): number => -id;

/**
 * The ways whose decks the game brings itself (`own` of the rules of bridges) only as far as those go: what runs on past their ends is a way
 * of its own, which the map draws as it does any other. By the place alone, so that tiles agree, and a bridge as the road on it
 * @param corner of the tile, Mercator meters
 */
export default function trimOwnWays<Line extends Trimmed>(
	lines: Line[], {ways, isPast}: Pick<TileHooks['ownDecks'], 'ways' | 'isPast'>, corner: {x: number; y: number}, scale: number
): Line[] {
	const own = new Set(ways);

	return lines.flatMap((line): Line[] => {
		const id = line.osmReference?.id;

		if (!own.has(id) || line.nodes.length < 2) {
			return [line];
		}

		const {nodes} = line;
		const isOut = ({x, y}: {x: number; y: number}): boolean => isPast(id, x + corner.x, y + corner.y);
		const getBetween = (a: Line['nodes'][0], b: Line['nodes'][0], t: number): Line['nodes'][0] => ({...b, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t});
		/** From the first node on: what is past the decks, and the rest. Null: all of it is past */
		const cut = (from: Line['nodes']): [Line['nodes'], Line['nodes']] | null => {
			if (!isOut(from[0])) {
				return [[], from];
			}

			for (let i = 1; i < from.length; i++) {
				const [a, b] = [from[i - 1], from[i]];
				const length = Math.hypot(b.x - a.x, b.y - a.y) / scale;
				const count = Math.max(1, Math.ceil(length / Step));

				for (let k = 1; k <= count; k++) {
					if (isOut(getBetween(a, b, k / count))) {
						continue;
					}

					let [out, on] = [(k - 1) / count, k / count];

					while ((on - out) * length > Exact) {
						const middle = (out + on) / 2;

						[out, on] = isOut(getBetween(a, b, middle)) ? [middle, on] : [out, middle];
					}

					const end = getBetween(a, b, on);
					const before = [...from.slice(0, i), end];
					const gone = before.slice(1).reduce((sum, {x, y}, n) => sum + Math.hypot(x - before[n].x, y - before[n].y), 0) / scale;

					if (gone < Least) {
						return [[], from];
					}

					return [before, [end, ...from.slice(i).filter(node => node !== b || on < 1)]];
				}
			}

			return null;
		};
		const keep = (kept: Line['nodes']): Line[] => kept.length > 1 ? [{...line, nodes: kept, osmReference: {...line.osmReference, id: getKeptId(id)}}] : [];
		const start = cut(nodes);

		if (!start) {
			return keep(nodes);
		}

		const back = [...start[1]].reverse();
		const [end, rest]: [Line['nodes'], Line['nodes']] = cut(back) ?? [[], back];

		return [...keep(start[0]), ...(rest.length > 1 ? [{...line, nodes: [...rest].reverse()}] : []), ...keep([...end].reverse())];
	});
}
