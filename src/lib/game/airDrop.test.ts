import {Drop, placeOfTap, shareOfTap, startFall, stepFall} from "./airDrop";
import {Island} from "./island";

const spot = (lat: number, lon: number): [number, number] => [
	(lon - Island.west) / (Island.east - Island.west), (Island.north - lat) / (Island.north - Island.south)
];

test('a picture that fits its box maps corner to corner', () => {
	const box = {left: 10, top: 20, width: 300, height: 200};

	expect(shareOfTap(10, 20, box, 600, 400)).toEqual([0, 0]);
	expect(shareOfTap(310, 220, box, 600, 400)).toEqual([1, 1]);
});

test('the empty bands of object-fit: contain are outside the picture', () => {
	// wide box, square picture: 50 px free left and right
	expect(shareOfTap(50, 50, {left: 0, top: 0, width: 200, height: 100}, 400, 400)).toEqual([0, 0.5]);
	expect(shareOfTap(10, 50, {left: 0, top: 0, width: 200, height: 100}, 400, 400)[0]).toBeLessThan(0);
	// tall box: free above and below
	expect(shareOfTap(50, 50, {left: 0, top: 0, width: 100, height: 200}, 400, 400)).toEqual([0.5, 0]);
});

test('a tap on land comes down where it was, one far out at sea or off the map nowhere', () => {
	const land = ['          ', '          ', '     .    ', '          '];
	const at = placeOfTap(0.55, 0.625, land);

	expect(spot(at.lat, at.lon)[0]).toBeCloseTo(0.55);
	expect(spot(at.lat, at.lon)[1]).toBeCloseTo(0.625);
	expect(placeOfTap(-0.1, 0.5, land)).toBeNull();
	expect(placeOfTap(0.5, 1.2, land)).toBeNull();
	expect(placeOfTap(0, 0)).toBeNull();
});

test('a tap just off the coast goes to the nearest land', () => {
	const land = ['          ', '  .       ', '          '];
	const at = placeOfTap(0.45, 0.5, land);

	expect(spot(at.lat, at.lon)[0]).toBeCloseTo(0.25);
	expect(spot(at.lat, at.lon)[1]).toBeCloseTo(0.5);
});

test('the fall is short and ends on the ground', () => {
	const fall = startFall();
	let seconds = 0;

	expect(fall.height).toBe(Drop.height);

	while (!stepFall(fall, 1 / 60)) {
		seconds += 1 / 60;
	}

	expect(fall.height).toBe(0);
	expect(seconds).toBeGreaterThan(1);
	expect(seconds).toBeLessThan(2);
});
