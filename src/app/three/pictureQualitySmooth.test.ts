import PictureQuality from "./PictureQuality";
import {Beat} from "~/app/framePace";

const settings = {onChange: (_: string, listener: (v: {statusValue: string}) => void): void => listener({statusValue: 'auto'})};

test('what was given up for sixty frames comes back with thirty (#1026)', () => {
	const kept: Record<string, string> = {};
	const storage = <Storage><unknown>{
		getItem: (key: string): string => kept[key] ?? null,
		setItem: (key: string, value: string): void => void (kept[key] = value),
		removeItem: (key: string): void => void delete kept[key]
	};
	const quality = new PictureQuality(<never>settings, storage, () => ({code: 25, card: 25}));
	let index = 0;
	quality.onChange((_, i) => index = i);
	const before = index;
	let now = 0;
	const run = (seconds: number, gap: number, beat: number): void => {
		for (const end = now + seconds * 1000; now < end; now += gap) {
			quality.tick(now, false, {gap, beat});
		}
	};

	run(20, 40, 1000 / 60);
	expect(index).toBeGreaterThan(before);

	run(0.1, Beat, Beat);
	expect(index).toBe(before);
	expect(Object.keys(kept)).toHaveLength(0);
});
