import parseLatLon from "./parseLatLon";

const Decimal = '[-+]?\\d+\\.\\d+';
const Whole = '[-+]?\\d+(?:\\.\\d+)?';
const Angle = '(\\d+)\\s*°\\s*(\\d+)\\s*[\'’′]\\s*(\\d+(?:\\.\\d+)?)\\s*(?:["”″]|[\'’′]{2})\\s*';

// 25°02'01.0"N 121°33'55.4"E, as Google Maps shows it
const Degrees = new RegExp(`${Angle}([NS])[\\s,、]*${Angle}([EW])`, 'i');
// Numbers with decimals first: in 台北101 25.0330, 121.5654 the 101 is not one of the two
const Pairs = [
	new RegExp(`(${Decimal})[^\\d.+-]{1,12}(${Decimal})`),
	new RegExp(`(${Whole})\\s*[\\s,、]\\s*(${Whole})`)
];

/** The coordinates somewhere in a pasted text, or null. Full-width digits and commas count too */
export default function findLatLon(text: string): [number, number] | null {
	const plain = text.normalize('NFKC');
	const angles = plain.match(Degrees);

	if (angles) {
		const read = (at: number, minus: string): number =>
			(+angles[at] + +angles[at + 1] / 60 + +angles[at + 2] / 3600) * (angles[at + 3].toUpperCase() === minus ? -1 : 1);

		return parseLatLon(`${read(1, 'S').toFixed(6)}, ${read(5, 'W').toFixed(6)}`);
	}

	const pair = plain.match(Pairs[0]) ?? plain.match(Pairs[1]);

	return pair && parseLatLon(`${pair[1]}, ${pair[2]}`);
}
