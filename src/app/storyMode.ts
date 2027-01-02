// `?story=survival` in the address: the survival story (#1148) in the place of the zombie game. This has to be asked
// before the first system is made: the story brings its own length of day and its own town of living people.
import {setOwnTuning} from "../lib/game/tuning";
import {getStoryTuning} from "../lib/game/story/clock";
import {wantsStory} from "../lib/game/story/entry";
import {getSurvival} from "../lib/game/story/survival";

export const isStoryMode: boolean = typeof location !== 'undefined' && wantsStory(location.search ?? '');

if (isStoryMode) {
	setOwnTuning(getStoryTuning(getSurvival()));
}

/** 「重新開始劇本」 of the menu (#1148); PeopleSystem says how */
export const storyRestart: {run: (() => void) | null} = {run: null};
