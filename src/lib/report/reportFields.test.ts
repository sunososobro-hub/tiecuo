import {execFileSync} from 'child_process';
import {cleanReport, describeAgent, pickReport, scrub} from './reportFields';

const version = '2026-12-29 18:00 · abcdef0';

test('only the named fields are left', () => {
	const kept = pickReport({
		version, second: 16.4, mode: '當殭屍', fps: 12.2, name: '王小明', save: {}, position: {lat: 25.03}, url: 'https://x.test', id: 'abc',
		memory: {textures: 3, textureMB: 2.4, geometries: 5, geometryMB: 1, owner: 'x'}, rows: [[5, 1, 2, 3, 4], ['王小明'], [1, 2]],
		browser: '王小明', os: 'iOS 18.5'
	});

	expect(kept).toEqual({
		version, second: 16, mode: '當殭屍', fps: 12, os: 'iOS 18.5',
		memory: {textures: 3, textureMB: 2, geometries: 5, geometryMB: 1}, rows: [[5, 1, 2, 3, 4]]
	});
});

test('addresses lose their parameters and places their numbers', () => {
	expect(scrub('Failed https://a.test/models/rifle.glb?v=3&user=bob', 200)).toBe('Failed <網址 rifle.glb>');
	expect(scrub('at /api/x?lat=25.0337&lon=121.5645', 200)).toBe('at /api/x');
	expect(scrub('tile 15/27430/14000 near 25.03, 121.56 by a@b.tw from 203.0.113.9', 200)).toBe('tile # near # by <信箱> from <IP>');
	expect(scrub('GPUDevice lost: out of memory', 200)).toBe('GPUDevice lost: out of memory');
});

test('the same trouble makes the same line, and an empty one is refused', () => {
	const one = cleanReport({version, errors: ['lost 12'], gpu: 'mali'}, 'x'.repeat(300));

	expect(one.note).toHaveLength(200);
	expect(one.kind).toBe(cleanReport({version, errors: ['lost 99'], gpu: 'mali'}, '').kind);
	expect(cleanReport({name: 'x'}, 'hello')).toBeNull();
});

test('browser and system without the model of the phone', () => {
	expect(describeAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'))
		.toEqual({browser: 'Safari 18.5', os: 'iOS 18.5'});
	expect(describeAgent('Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'))
		.toEqual({browser: 'Chrome 131', os: 'Android 14'});
});

test('the server on a real database (tools/report-server.mjs)', () => {
	expect(execFileSync('node', ['tools/report-server.mjs'], {encoding: 'utf8', stdio: 'pipe'})).toContain('report server: ok');
}, 60000);
