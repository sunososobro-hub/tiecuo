// The survival story (#1148) in the running game: keeps how far it has come, and shows it on the phone and in what the
// neighbours say. PeopleSystem has one only with `?story=survival`; the rules are in lib/game/story.
import '../../../../../partmoor/caption.js';
import Menu from "../../../menu/menuState";
import {dayToTime, storyClock, timeToDay} from "../../../../lib/game/story/clock";
import {advanceStory, createStory, Story} from "../../../../lib/game/story/progress";
import {getSurvival} from "../../../../lib/game/story/survival";
import {getLine, getWords, Mood, moodOf} from "../../../../lib/game/story/words";
import type {Game} from "../../../../lib/game/save";
import Phone from "./Phone";

export default class SurvivalGame {
	public readonly scenario = getSurvival();
	/** How far it has come: getEvents, getBelievers and the others of lib/game/story/progress.ts read it */
	public progress: Story;
	private readonly words = getWords();
	private readonly read: string[] = [];
	private readonly phone: Phone;
	private readonly caption = Partmoor.createCaption({bottom: 64, paused: () => Menu.open});
	/** How often each neighbour has been met */
	private readonly met: Map<string, number> = new Map();
	private step: number = -1;

	public constructor(saved?: Game['survival'], seed: number = Math.floor(Math.random() * 2 ** 31)) {
		this.progress = saved?.progress ?? createStory(this.scenario, seed);
		this.read.push(...saved?.read ?? []);
		this.phone = new Phone({
			words: this.words, read: this.read,
			stamp: (day): string => storyClock(this.scenario, dayToTime(this.scenario, day)),
			getVideo: (): Promise<string | null> => Promise.resolve(null)
		});
	}

	/** Seconds of the game's clock at which a new one opens: sunrise of day 0 */
	public get start(): number {
		return dayToTime(this.scenario, 0);
	}

	/** Where the player lives, as an area of outbreak.json */
	public get area(): string {
		return this.scenario.outbreak.homeArea;
	}

	public clock(time: number): string {
		return storyClock(this.scenario, time);
	}

	/** Every frame one is there */
	public update(time: number, isOnFoot: boolean): void {
		advanceStory(this.scenario, this.progress, timeToDay(this.scenario, time));
		this.phone.show(isOnFoot);

		if (this.step !== this.progress.step) {
			this.step = this.progress.step;
			this.phone.update(this.progress.areas[this.area].begun);
		}
	}

	/** Nobody is there: behind the home page, or high above the town */
	public hide(): void {
		this.phone.show(false);
		this.caption.clear();
	}

	/** Another day (?debug): the story as it would have come there by itself */
	public jump(): void {
		this.progress = createStory(this.scenario, this.progress.seed);
		this.step = -1;
		this.phone.restart();
	}

	/** To the day asked for, 0 at the first sunrise */
	public timeOf(day: number): number {
		return dayToTime(this.scenario, day);
	}

	public moodOf(id: string): Mood {
		return moodOf(this.scenario, this.progress, this.area, id);
	}

	/** Covers the face, keeps away from others and has both hands full */
	public isCareful(id: string | undefined): boolean {
		return id !== undefined && this.moodOf(id) === 'panics';
	}

	public talk(id: string, name: string): void {
		const time = this.met.get(id) ?? 0;

		this.met.set(id, time + 1);
		this.caption.say(getLine(this.words, id, this.moodOf(id), time), {who: name});
	}

	public write(): Game['survival'] {
		return {progress: this.progress, read: this.read};
	}
}
