import type {TileHooks} from "./hooks";
import type VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";

/** Meters between the places that are looked at */
const Step = 8;
const getKey = ({x, y}: {x: number; y: number}): string => `${x.toFixed(2)} ${y.toFixed(2)}`;

/**
 * The roads for cars, those whose decks the game brings itself moved to where these are (#1356). A place such a road shares with another
 * one stays: cars go on there
 * @param corner of the tile, Mercator meters
 */
export default function moveOntoDecks<Line extends Pick<VectorPolyline, 'nodes' | 'osmReference' | 'descriptor'>>(
	lines: Line[], {ways, moveTo}: TileHooks['ownDecks'], corner: {x: number; y: number}, scale: number
): Line[] {
	const isOwn = ({osmReference, descriptor}: Line): boolean => descriptor.pathType === 'roadway' && ways.includes(osmReference?.id);

	if (!lines.some(isOwn)) {
		return lines;
	}

	const shared = new Set(lines.filter(line => line.descriptor.pathType === 'roadway' && !isOwn(line)).flatMap(({nodes}) => nodes.map(getKey)));

	return lines.map(line => {
		if (!isOwn(line)) {
			return line;
		}

		const nodes = line.nodes.flatMap((node, i) => {
			const before = line.nodes[i - 1] ?? node;
			const count = Math.max(1, Math.ceil(Math.hypot(node.x - before.x, node.y - before.y) / (Step * scale)));

			return Array.from({length: count}, (_, k) => k === count - 1 ? node : {
				...node, x: before.x + (node.x - before.x) * (k + 1) / count, y: before.y + (node.y - before.y) * (k + 1) / count
			});
		}).map(node => {
			if (shared.has(getKey(node))) {
				return node;
			}

			const [x, z] = moveTo(node.x + corner.x, node.y + corner.y);

			return {...node, x: x - corner.x, y: z - corner.y};
		});

		return {...line, nodes};
	});
}
