// The words of the home page over the brightest thing the picture could be (#804): plain white. Read from "home" of
// config.json itself, so that a lighter shade there is caught.
import * as config from '~/resources/config.json';

/** `#rrggbb` or `rgba(r, g, b, a)` */
const colorOf = (name: keyof typeof config.home.colors): number[] => {
	const value = config.home.colors[name];

	return value.startsWith('#')
		? [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16)).concat(1)
		: value.match(/[\d.]+/g).map(Number);
};

const over = ([r, g, b, a]: number[], under: number[]): number[] => [r, g, b].map((v, i) => v * a + under[i] * (1 - a));

const luminance = (color: number[]): number => {
	const [r, g, b] = color.map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (one: number[], two: number[]): number => {
	const [light, dark] = [luminance(one), luminance(two)].sort((a, b) => b - a);

	return (light + 0.05) / (dark + 0.05);
};

describe('the home page over a bright picture', () => {
	const white = [255, 255, 255];

	test.each([
		['the modes, the loading line, the credit', 'text', 'shade'],
		['the chosen mode, on its block', 'accentText', 'accent'],
		['開發中, 測試中', 'tag', 'shade']
	] as const)('%s: at least 4.5:1', (_, text, back) => {
		expect(contrast(colorOf(text), over(colorOf(back), white))).toBeGreaterThanOrEqual(4.5);
	});
});
