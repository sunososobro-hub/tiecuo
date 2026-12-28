import '../../../partmoor/quality.js';
import {device, Limits} from "~/app/device";
import startRecord from "~/app/startRecord";
import SettingsContainer from "~/app/settings/SettingsContainer";
import {setTimingQuality} from "~/app/three/timing";

/** How much of the picture is drawn. Every number here can change in the middle of the game without new shaders */
export interface PictureLevel {
	name: string;
	/** Pixels along each side, of what the screen would get */
	pixels: number;
	/** The shadow maps get so much smaller along each side */
	shadowDivider: number;
	/** Frames between two pictures of the nearest shadow map; the next one takes twice as long, the farthest four times */
	shadowEvery: number;
	/** How far shadows go, of the usual distance */
	shadowReach: number;
	/** Radius over distance of the smallest thing that is drawn: grass and small things go first. 0.0015 is a pixel and a half */
	smallestThing: number;
	/** How far away houses stop being drawn with their windows and eaves, and cars get simpler, of the usual distance */
	houseReach: number;
	/** Phones only: the same for townhouses and shops with all their details, as many triangles as a street has otherwise. No nearer than doors open (25 m) */
	nearReach: number;
	/** How many of the nearest people have feet that stay put and move in every frame */
	people: number;
	/** Share of the plants in the woods */
	forest: number;
	/** Share of the blades of grass around the camera */
	grass: number;
	/** Phones only: what lies on the ground and houses in the distance go when they are so many times as high as on a computer */
	coarse: number;
	/** Phones only: how far the map is loaded, of what the device could take */
	mapReach: number;
	/** Phones only: meters from the camera to the last furniture that is drawn, seen through doors and shop windows */
	furnitureReach: number;
}

/** What only the graphics card works for. With a fast card and a slow processor these stay one level better, and the other way round (#598) */
const OfTheCard = ['pixels', 'shadowDivider', 'grass', 'coarse'] as const;

/** Milliseconds a frame takes the page itself and the graphics card, null where the browser does not tell */
export interface Load {
	code: number;
	card: number | null;
}

export type Spared = 'code' | 'card' | null;
/** So much faster than the other one, and fast enough for thirty frames with room to spare: it is not what holds the picture up */
const FarFaster = 2;
const FastEnough = 14;

const StorageKey = 'tiecuo-quality';

/** What earlier versions have found out is of no use any more */
function forgetOthers(key: string, storage?: Storage): string {
	try {
		const kept = storage ?? localStorage;

		Object.keys(kept).filter(name => name.startsWith(StorageKey) && name !== key).forEach(name => kept.removeItem(name));
	} catch (e) {
		// blocked: then nothing is remembered either
	}

	return key;
}

/** Which of the two need not be spared as much as the other */
export function findSpared({code, card}: Load): Spared {
	if (card === null || !(code > 0) || !(card > 0)) {
		return null;
	}

	return card * FarFaster < code && card < FastEnough ? 'card' : code * FarFaster < card && code < FastEnough ? 'code' : null;
}

/** From the best to the lightest. Their names are those of the setting, in the same order */
export const PictureLevels: PictureLevel[] = [
	{name: '最高', pixels: 1, shadowDivider: 1, shadowEvery: 1, shadowReach: 1, smallestThing: 0.0015, houseReach: 1, nearReach: 1, people: 8, forest: 1, grass: 1, coarse: 1, mapReach: 1, furnitureReach: 60},
	{name: '高', pixels: 0.9, shadowDivider: 1, shadowEvery: 2, shadowReach: 0.7, smallestThing: 0.003, houseReach: 0.8, nearReach: 0.9, people: 6, forest: 0.85, grass: 0.8, coarse: 1, mapReach: 1, furnitureReach: 45},
	{name: '中', pixels: 0.75, shadowDivider: 2, shadowEvery: 2, shadowReach: 0.4, smallestThing: 0.005, houseReach: 0.55, nearReach: 0.75, people: 4, forest: 0.65, grass: 0.55, coarse: 2, mapReach: 0.85, furnitureReach: 28},
	{name: '低', pixels: 0.6, shadowDivider: 2, shadowEvery: 4, shadowReach: 0.2, smallestThing: 0.009, houseReach: 0.35, nearReach: 0.6, people: 2, forest: 0.45, grass: 0.3, coarse: 4, mapReach: 0.65, furnitureReach: 16}
];

/** The start is slow everywhere: nothing is decided until the map has been quiet for so long, or at the latest after `StartTime`. Milliseconds */
const QuietTime = 3000;
const StartTime = 30000;

type Listener = (level: PictureLevel, index: number) => void;

/** Watches the frame rate and draws less when the graphics card cannot keep up, more when it can again. The player can fix it in the settings */
export default class PictureQuality {
	private readonly listeners: Listener[] = [];
	private readonly quality: ReturnType<typeof Partmoor.createQuality>;
	private index: number = 0;
	private current: PictureLevel = PictureLevels[0];
	private spared: Spared = null;
	private startedAt: number = null;
	private busyAt: number = 0;
	private hasBegun: boolean = false;

	/** @param getLoad of the last seconds: tells whether the page or the graphics card is slow */
	public constructor(settings: SettingsContainer, storage?: Storage, private readonly getLoad: () => Load = (): Load => ({code: 0, card: null})) {
		this.quality = Partmoor.createQuality({
			maxLevel: PictureLevels.length - 1,
			start: Limits[device].firstQuality,
			// a new version may be faster or slower: found out anew (#598)
			storageKey: forgetOthers(`${StorageKey}-${typeof COMMIT_SHA === 'string' ? COMMIT_SHA.slice(0, 7) : ''}`, storage),
			...(storage && {storage}),
			apply: (index, why) => this.set(index, why)
		});

		// after starts that never got into the game (#593) the setting has to wait
		if (startRecord.isLight) {
			this.quality.force(PictureLevels.length - 1);

			return;
		}

		settings.onChange('quality', ({statusValue}) => {
			if (statusValue === 'auto') {
				// at the start it is already deciding, with the level of last time
				if (!this.quality.auto) {
					this.quality.resumeAuto();
				}
			} else {
				this.quality.force(+statusValue);
			}
		}, true);
	}

	public get level(): PictureLevel {
		return this.current;
	}

	/** Its name and who chose it, for the frame meter */
	public get label(): string {
		// while it is being made it already sets the first level
		const more = {code: '，程式不減', card: '，畫面不減'}[this.spared] ?? '';

		return `${this.level.name}（${this.quality?.auto === false ? '手動' : `自動${more}`}）`;
	}

	/** Calls at once, and again with every change. `index` 0 is the best, 3 the lightest */
	public onChange(listener: Listener): void {
		this.listeners.push(listener);
		listener(this.level, this.index);
	}

	/** Once in every frame. @param isBusy the map is still being built, which is slow on any device */
	public tick(now: number, isBusy: boolean): void {
		this.startedAt ??= now;

		if (isBusy) {
			this.busyAt = now;
		}

		this.hasBegun ||= now - this.busyAt > QuietTime || now - this.startedAt > StartTime;

		if (this.hasBegun) {
			this.quality.tick(now);
		}
	}

	private set(index: number, why?: string): void {
		this.index = index;

		if (why === 'slow') {
			this.spared = findSpared(this.getLoad());
		} else if (why === 'forced') {
			this.spared = null;
		}

		this.current = this.mix();
		setTimingQuality(this.label);

		for (const listener of this.listeners) {
			listener(this.level, index);
		}
	}

	/** Of the level, with what need not be spared from the one above */
	private mix(): PictureLevel {
		const level = PictureLevels[this.index];
		const better = PictureLevels[Math.max(0, this.index - 1)];

		if (!this.spared) {
			return level;
		}

		const [ofCard, ofCode] = this.spared === 'card' ? [better, level] : [level, better];

		return {...ofCode, ...Object.fromEntries(OfTheCard.map(key => [key, ofCard[key]])), name: level.name};
	}
}
