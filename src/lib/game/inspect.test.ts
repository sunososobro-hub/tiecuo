import {bittenNow, CutNeighbours, describeHurt, hurtOf, placeOf, woundLines} from "./inspect";

const ids = Array.from({length: 3000}, (_, i) => `1/${i}/0/0`);

it('the same neighbour always has the same arms', () => {
	expect(ids.map(id => hurtOf(id, false))).toEqual(ids.map(id => hurtOf(id, false)));
});

it('some have a wound that is no bite, and only the bitten have a bite', () => {
	const hurts = ids.map(id => hurtOf(id, false));
	const wounded = hurts.filter(({kind}) => kind !== 'none');

	expect(wounded.length / ids.length).toBeCloseTo(CutNeighbours, 1);
	expect(hurts.some(({kind}) => kind === 'bite')).toBe(false);
	expect(new Set(wounded.map(({kind}) => kind))).toEqual(new Set(['cut', 'scratch']));
	expect(ids.every(id => hurtOf(id, true).kind === 'bite')).toBe(true);
});

it('sleeves and bandages give nobody away', () => {
	const bitten = ids.map(id => hurtOf(id, true));
	const others = ids.map(id => hurtOf(id, false));

	for (const cover of ['sleeves', 'bandage', 'open']) {
		expect(bitten.some(hurt => hurt.cover === cover)).toBe(true);
		expect(others.some(hurt => hurt.kind !== 'none' && hurt.cover === cover)).toBe(true);
	}

	expect(others.some(hurt => hurt.kind === 'none' && hurt.cover === 'sleeves')).toBe(true);
	// without a wound there is no bandage
	expect(others.some(hurt => hurt.kind === 'none' && hurt.cover === 'bandage')).toBe(false);
	expect(woundLines(bitten.find(hurt => hurt.cover === 'sleeves'))).toBeNull();
	expect(woundLines(bitten.find(hurt => hurt.cover === 'bandage')))
		.toBe(woundLines(others.find(hurt => hurt.cover === 'bandage')));
});

it('the words name the place that is drawn', () => {
	const hurt = {kind: 'bite', arm: 'left', spot: 2, cover: 'sleeves'} as const;

	expect(placeOf(hurt)).toBe('左前臂靠手腕的地方');
	expect(describeHurt(hurt).text).toBe('袖子捲起來，左前臂靠手腕的地方一圈齒印。這個人撐不了多久。');
	expect(describeHurt({...hurt, kind: 'none', cover: 'open'}).title).toBe('沒有傷');
});

it('a fresh bite is on the arm for all to see, or under the sleeve that was there', () => {
	const bare = {kind: 'cut', arm: 'right', spot: 1, cover: 'bandage'} as const;

	expect(bittenNow(bare)).toEqual({kind: 'bite', arm: 'right', spot: 1, cover: 'open'});
	expect(bittenNow({...bare, cover: 'sleeves'}).cover).toBe('sleeves');
});
