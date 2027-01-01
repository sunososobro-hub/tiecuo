// How high a shop model stands on a slope (#243, mapmoor#69)

/**
 * As high as the highest ground under it, but no more than `slope` over the lowest; never under the highest ground along
 * the street side (`front`), so that no earth covers its front where the street is the high side
 */
export function getShopFloor(heights: number[], front: number[], slope: number): number {
	const floor = Math.min(Math.max(...heights), Math.min(...heights) + slope);

	return front.length ? Math.max(floor, ...front) : floor;
}
