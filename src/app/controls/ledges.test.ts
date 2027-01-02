import createLedges from './ledges';
import WalkCollision from './WalkCollision';

/** A ledge of 20 by 5 on top of a wall, 2 high at the wall and 2.5 at the back, over two cells */
const ledges = new Float32Array([
	100, 2, 100, 100, 2, 120, 105, 2.5, 100,
	100, 2, 120, 105, 2.5, 120, 105, 2.5, 100
]);
const tile = {position: {x: 1000, z: 2000}, ledges};

test('one stands on top of the wall, as high as it is there', () => {
	const getHeights = createLedges(() => [tile], 611);

	expect(getHeights(1101, 2110)[0]).toBeCloseTo(2.1);
	expect(getHeights(1104, 2119)[0]).toBeCloseTo(2.4);
	expect(getHeights(1099, 2110)).toEqual([]);
	expect(getHeights(1101, 2121)).toEqual([]);
});

test('a tile without them, or one far away, says nothing', () => {
	expect(createLedges(() => [{position: {x: 0, z: 0}}], 611)(101, 110)).toEqual([]);
	expect(createLedges(() => [tile], 611)(-5000, 0)).toEqual([]);
});

test('who comes down the hill goes on along the ledge, who walks on the road below stays there', () => {
	const collision = new WalkCollision(() => [{...tile, instanceBuffers: new Map()}], 611);

	collision.decks.push(createLedges(() => [tile], 611));
	expect(collision.getFloorHeight(1104, 2110, 2.5)).toBeCloseTo(2.4);
	expect(collision.getFloorHeight(1104, 2110, 0)).toBeNull();
});
