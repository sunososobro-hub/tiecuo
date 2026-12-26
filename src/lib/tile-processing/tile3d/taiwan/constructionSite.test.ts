import {getFloorCount, planSite, SiteParams, SitePoint} from "./constructionSite";

const square = (x: number, z: number, half: number): SitePoint[] =>
	[[x - half, z - half], [x + half, z - half], [x + half, z + half], [x - half, z + half]];
const site = (params: Partial<SiteParams>): SiteParams => ({
	outline: square(100, 100, 40), center: [100, 100], isFootprint: false,
	buildings: [], roads: [], seed: 5, scale: 1, ...params
});

describe('construction sites', () => {
	it('is at least 14 floors, more if the map says so', () => {
		for (let seed = 0; seed < 10; seed++) {
			expect(getFloorCount(seed)).toBeGreaterThanOrEqual(14);
		}

		expect(getFloorCount(1, 24)).toBe(24);
		expect(getFloorCount(1, 3)).toBeGreaterThanOrEqual(14);
	});

	it('stacks floors behind a fence with a crane beside them', () => {
		const {parts, floors} = planSite(site({}));
		const types = parts.map(p => p.type);

		expect(types.filter(t => t.startsWith('steelFloor')).length).toBe(floors);
		expect(types).toContain('steelFloorNet');
		expect(types).toContain('steelFloorFrame');
		expect(types).toContain('siteFence');
		expect(types).toContain('towerCrane');
	});

	it('leaves a site that is too small as it is', () => {
		expect(planSite(site({outline: square(100, 100, 7)}))).toBeNull();
	});

	it('keeps off roads and houses', () => {
		const road = {points: <SitePoint[]>[[100, 0], [100, 200]], halfWidth: 4};
		const house = square(75, 100, 8);
		const result = planSite(site({roads: [road], buildings: [house]}));
		const corners = result.taken.flat();

		expect(corners.every(([x]) => x > 105) || corners.every(([x, z]) => x < 95 && (x > 84 || z < 91 || z > 109))).toBe(true);
	});

	it('builds on a footprint, with the fence and crane only if there is room', () => {
		const footprint = square(100, 100, 10);
		const open = planSite(site({outline: footprint, buildings: [footprint], isFootprint: true}));

		expect(open.parts.map(p => p.type)).toContain('siteFence');

		const tight = planSite(site({
			outline: footprint, isFootprint: true,
			buildings: [footprint, square(100, 79, 10), square(100, 121, 10), square(79, 100, 10), square(121, 100, 10)]
		}));

		expect(tight.parts.map(p => p.type)).not.toContain('siteFence');
		expect(tight.parts.map(p => p.type)).not.toContain('towerCrane');
	});
});
