import {getEnterLine} from './enterTip';

test('waiting to be in as a zombie says how to bite (#874)', () => {
	expect(getEnterLine('準備中…', 'infect')).toContain('靠近活人按「咬」');
	expect(getEnterLine('準備中…', 'infect').startsWith('準備中…')).toBe(true);
});

test('the other game says only the step', () => {
	expect(getEnterLine('準備中…', 'zombie')).toBe('準備中…');
});
