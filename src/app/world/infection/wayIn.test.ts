import WayIn, {WayInWords} from "./WayIn";

const run = (isSeen: boolean, opening: {label: string} | null, far: number = 3): string[] => {
	(global as any).window = {matchMedia: (): {matches: boolean} => ({matches: false})};
	const said: string[] = [];
	const kit: any = {
		place: {controls: {personPosition: {x: 0, z: 0}, feetHeight: 0, collision: {findHandle: (): null => null}}},
		body: {isLeaping: (): boolean => false, window: (): unknown => opening},
		say: (text: string): number => said.push(text)
	};
	const step: any = {game: {isOver: false, humans: [{x: far, z: 0}]}, hunter: {x: 0, z: 0}, world: {scale: 1, canSee: (): boolean => isSeen}, seconds: 0.1, isRiding: false};
	const part = new WayIn(kit);
	part.update(step);
	part.update(step);

	return said;
};

describe('the way in to somebody behind a wall', () => {
	test('is told once, not every step', () => {
		expect(run(false, null)).toEqual([WayInWords.wall]);
		expect(run(false, {label: '破窗'})).toEqual(['按左鍵破窗進去']);
	});

	test('nothing is said of somebody in sight or far away', () => {
		expect(run(true, null)).toEqual([]);
		expect(run(false, null, 20)).toEqual([]);
	});
});
