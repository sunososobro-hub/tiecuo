import PerfRecord from "./perfRecord";

const play = (record: PerfRecord, gaps: number[], during?: (i: number) => void): void => {
	let time = 1000;
	record.frame(time);

	gaps.forEach((gap, i) => {
		during?.(i);
		record.frame(time += gap);
	});
};

/** A clock that only work moves */
const createClock = (): {now: () => number; work: (ms: number) => void} => {
	let at = 0;

	return {now: () => at, work: ms => at += ms};
};

test('frame rate, slowest frame and both kinds of hitches', () => {
	const record = new PerfRecord({title: 'x'});
	play(record, [...Array(96).fill(10), 20, 60, 260, 1700]);

	const {frames, fps, longest, hitches, longHitches} = record.stats();
	expect(frames).toBe(100);
	expect(fps).toBeCloseTo(100000 / 3000);
	// partmoor's timing leaves out what is longer than a second
	expect(longest).toBe(1700);
	expect(hitches).toBe(3);
	expect(longHitches).toBe(2);
});

test('a pause and a hidden tab are not hitches', () => {
	const record = new PerfRecord({title: 'x'});
	record.frame(0);
	record.frame(16);
	record.frame(null);
	record.frame(5000);
	record.frame(5016);

	expect(record.stats().longest).toBe(16);
	expect(record.stats().frames).toBe(2);
});

test('a part inside another one counts by itself, and for the frame it was in', () => {
	const {now, work} = createClock();
	const record = new PerfRecord({title: 'x', now});
	play(record, [100, 10], i => i === 0 && record.part('a', () => {
		work(20);
		record.part('b', () => work(60));
	}));

	expect(record.stats().parts).toEqual({a: 10, b: 30});
	expect(record.stats().code).toBe(40);
	expect(record.text()).toMatch(/0\.0｜100｜-｜b 60\.0、a 20\.0｜0｜0｜-/);
});

test('every state has its own sum, and a hitch knows what went on', () => {
	let state = ['走路', '白天'];
	const record = new PerfRecord({title: 'x', states: (): string[] => state, stateNames: ['動作', '日夜']});
	play(record, [10, 10, 300, 10], i => {
		if (i === 2) {
			record.event('圖磚');
		}

		state = i < 1 ? ['走路', '白天'] : ['開車', '白天'];
	});

	const text = record.text();
	expect(text).toContain('【依動作】\n走路　0 秒：100 幀');
	expect(text).toMatch(/開車　0 秒：6\.5 幀/);
	expect(text).toMatch(/300｜開車・白天｜-｜0｜0｜圖磚 1/);
});

test('shaders and pictures made during a hitch', () => {
	const record = new PerfRecord({title: 'x'});
	const info = {memory: {programs: 5, textures: 7}, render: {drawCalls: 12, triangles: 3000}};
	record.renderer = {info};
	play(record, [10, 90], i => {
		if (i === 1) {
			info.memory.programs = 8;
			info.memory.textures = 9;
		}
	});

	expect(record.text()).toMatch(/｜90｜-｜-｜3｜2｜-/);
	expect(record.stats()).toMatchObject({calls: 12, triangles: 3000});
});

test('only the ten slowest are listed and only ten minutes of rows', () => {
	const record = new PerfRecord({title: 'x'});
	play(record, Array.from({length: 1000}, (_, i) => 951 + i % 100));

	const text = record.text();
	const [, worst] = text.split('【最慢的 10 次停頓】');
	expect(worst.split('【每 5 秒】')[0].trim().split('\n')).toHaveLength(11);
	expect(text.split('【每 5 秒】')[1].trim().split('\n').length).toBeLessThanOrEqual(122);
	expect(record.stats().frames).toBe(1000);
});

test('what the graphics card draws, for each measured frame', () => {
	const record = new PerfRecord({title: 'x'});

	play(record, Array(10).fill(20), i => {
		if (i % 5 === 0) {
			record.gpu(12);
			record.gpuPart('影子', i === 0 ? 2 : 4);
			record.gpuPart('街景', 9);
		}
	});
	expect(record.text()).toContain('顯卡每幀（ms）：街景 9.0、影子 3.0');
	record.reset();
	play(record, [20, 20], () => null);
	expect(record.text()).not.toContain('顯卡每幀');
});

describe('the verdict', () => {
	const judge = (frame: number, code: number, gpu: number | null): string => {
		const {now, work} = createClock();
		const record = new PerfRecord({title: 'x', now});
		play(record, Array(300).fill(frame), () => {
			record.part('模擬', () => work(code));

			if (gpu !== null) {
				record.gpu(gpu);
			}
		});

		return record.verdict;
	};

	test('smooth', () => expect(judge(16.7, 5, 6)).toBe('平均是順的'));
	test('the graphics card', () => expect(judge(40, 8, 36)).toContain('一直慢在顯卡'));
	test('the code', () => expect(judge(40, 35, 10)).toMatch(/一直慢在程式.*模擬/));
	test('not known without a measure', () => expect(judge(40, 8, null)).toContain('量不到'));
	test('neither', () => expect(judge(33.3, 8, 9)).toContain('都不滿'));
	test('nothing yet', () => expect(new PerfRecord({title: 'x'}).verdict).toBe('還沒有資料'));
	test('slow all the time is not sudden', () => expect(judge(300, 290, null)).not.toContain('會突然頓'));
	test('hitches', () => {
		const record = new PerfRecord({title: 'x'});
		play(record, [...Array(100).fill(10), 400], () => record.event('建圖磚'));
		expect(record.verdict).toMatch(/平均是順的；會突然頓.*1 次有建圖磚/);
	});
});

test('a limit that changes is told as it is now, and judged by what it was (#1006)', () => {
	let limit = 60;
	const record = new PerfRecord({title: 'x', limit: (): number => limit, limitNote: (): string => limit === 60 ? '' : '退回過'});

	play(record, Array(600).fill(1000 / 60));
	expect(record.text()).toContain('鎖幀：最多 60 幀\n');
	expect(record.verdict).toContain('鎖在 60 幀，有做到');

	const other = new PerfRecord({title: 'x', limit: (): number => limit, limitNote: (): string => limit === 60 ? '' : '退回過'});
	play(other, [...Array(600).fill(1000 / 40), ...Array(100).fill(1000 / 30)], i => limit = i < 600 ? 60 : 30);
	expect(other.text()).toContain('鎖幀：最多 30 幀（退回過）');
	// forty where there could have been sixty is not what it should be, though more than thirty
	expect(other.verdict).not.toContain('有做到');
});
