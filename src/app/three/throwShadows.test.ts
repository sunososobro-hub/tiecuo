import throwShadows from "~/app/three/throwShadows";

const createMesh = (count: number): any => ({geometry: {instanceCount: count, userData: {}}});
/** Every meter one plant that is seen and one out of the view */
const createGroup = (first: number, hasUnseen: boolean): any => ({
	near: createMesh(30), far: createMesh(200), first: {near: first, far: first},
	within: (meters: number) => ({near: meters, far: meters, ...(hasUnseen && {unseen: {near: 5, far: 7}})})
});
const drawn = ({geometry}: any): number[] => [geometry.userData.parts?.firstInstance ?? 0, geometry.instanceCount];

test('a shadow map takes the nearest of what is seen and what is not, and the picture finds its own again', () => {
	const group = createGroup(100, true);

	throwShadows(group, (kind, camera) => kind === 'near' ? camera.reach : 50);
	expect([drawn(group.near), drawn(group.far)]).toEqual([[100, 30], [100, 200]]);

	group.near.onBeforeShadow(null, null, null, {reach: 20});
	group.far.onBeforeShadow(null, null, null, {reach: 20});
	expect([drawn(group.near), drawn(group.far)]).toEqual([[95, 25], [93, 57]]);

	group.near.onAfterShadow();
	group.far.onAfterShadow();
	expect([drawn(group.near), drawn(group.far)]).toEqual([[100, 30], [100, 200]]);
});

test('never more than there are, and none at all without reach', () => {
	const group = createGroup(100, true);

	throwShadows(group, (_, camera) => camera.reach);
	group.near.onBeforeShadow(null, null, null, {reach: 900});
	expect(drawn(group.near)).toEqual([95, 35]);
	group.near.onAfterShadow();
	group.near.onBeforeShadow(null, null, null, {reach: 0});
	expect(drawn(group.near)).toEqual([100, 0]);
});

test('where a draw cannot begin in the middle nothing lies apart', () => {
	const group = createGroup(0, false);

	throwShadows(group, () => 20);
	group.near.onBeforeShadow(null, null, null, {});
	expect(drawn(group.near)).toEqual([0, 20]);
	expect(group.near.geometry.userData.parts).toBeUndefined();
});

test('stones: one mesh for both is asked once', () => {
	const group = createGroup(10, true);
	const asked: string[] = [];

	group.far = group.near;
	throwShadows(group, kind => asked.push(kind) && 20);
	group.near.onBeforeShadow(null, null, null, {});
	group.near.onAfterShadow();
	expect(asked).toEqual(['near']);
	expect(drawn(group.near)).toEqual([10, 30]);
});
