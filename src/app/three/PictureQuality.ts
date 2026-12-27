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
	/** How many of the nearest people have feet that stay put and move in every frame */
	people: number;
	/** Share of the plants in the woods */
	forest: number;
	/** Share of the blades of grass around the camera */
	grass: number;
}

/** From the best to the lightest. Their names are those of the setting, in the same order */
export const PictureLevels: PictureLevel[] = [
	{name: '最高', pixels: 1, shadowDivider: 1, shadowEvery: 1, shadowReach: 1, smallestThing: 0.0015, houseReach: 1, people: 8, forest: 1, grass: 1},
	{name: '高', pixels: 0.9, shadowDivider: 1, shadowEvery: 2, shadowReach: 0.7, smallestThing: 0.003, houseReach: 0.8, people: 6, forest: 0.85, grass: 0.8},
	{name: '中', pixels: 0.75, shadowDivider: 2, shadowEvery: 2, shadowReach: 0.4, smallestThing: 0.005, houseReach: 0.55, people: 4, forest: 0.65, grass: 0.55},
	{name: '低', pixels: 0.6, shadowDivider: 2, shadowEvery: 4, shadowReach: 0.2, smallestThing: 0.009, houseReach: 0.35, people: 2, forest: 0.45, grass: 0.3}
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
	private startedAt: number = null;
	private busyAt: number = 0;
	private hasBegun: boolean = false;

	public constructor(settings: SettingsContainer, storage?: Storage) {
		this.quality = Partmoor.createQuality({
			maxLevel: PictureLevels.length - 1,
			start: Limits[device].firstQuality,
			storageKey: 'tiecuo-quality',
			...(storage && {storage}),
			apply: index => this.set(index)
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
		return PictureLevels[this.index];
	}

	/** Its name and who chose it, for the frame meter */
	public get label(): string {
		// while it is being made it already sets the first level
		return `${this.level.name}（${this.quality?.auto === false ? '手動' : '自動'}）`;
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

	private set(index: number): void {
		this.index = index;
		setTimingQuality(this.label);

		for (const listener of this.listeners) {
			listener(this.level, index);
		}
	}
}
