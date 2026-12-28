import {zombieLoad} from "./zombieLoad";
import PerfRecord from "../perf/perfRecord";

test('active herd count is grouped without treating an unloaded game as zero zombies', () => {
	const samples = [null, 0, 1, 4, 5, 9, 10, 19, 20, 96];
	expect(samples.map(zombieLoad)).toEqual([
		'殭屍未就緒', '殭屍 0 隻', '殭屍 1–4 隻', '殭屍 1–4 隻', '殭屍 5–9 隻',
		'殭屍 5–9 隻', '殭屍 10–19 隻', '殭屍 10–19 隻', '殭屍 20+ 隻', '殭屍 20+ 隻'
	]);
});

test('performance report groups the FPS, render costs and hitches by herd load', () => {
	let count = 0;
	const record = new PerfRecord({
		title: 'test', stateNames: ['活動殭屍數'], states: (): string[] => [zombieLoad(count)]
	});
	record.renderer = {info: {memory: {}, render: {drawCalls: 10, triangles: 1000}}};
	record.frame(1000);
	record.frame(1010);
	count = 20;
	record.frame(1020);
	record.renderer.info.render = {drawCalls: 50, triangles: 5000};
	record.gpu(60);
	record.frame(1120);

	const text = record.text();
	expect(text).toMatch(/【依活動殭屍數】/);
	expect(text).toMatch(/殭屍 0 隻.*100 幀.*繪製 10 次/);
	expect(text).toMatch(/殭屍 20\+ 隻.*10 幀.*顯卡 60\.0 ms.*繪製 50 次/);
	expect(text).toMatch(/100｜殭屍 20\+ 隻/);
});
