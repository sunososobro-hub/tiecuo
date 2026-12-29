// Which sound is heard somewhere around now and then (#781): sparse, and the sea's only by the sea. Numbers only;
// playing it is app/controls/WalkSounds.ts. 自己寫 ambience：partmoor 的 `sound` 只播放，沒有挑什麼時候播哪一個

export const InlandSounds = ['dog_bark', 'rooster', 'songbird', 'palm_leaf_fall'];
export const SeaSounds = ['seabird', 'wave_slap', 'boat_knock'];
/** So near the sea, metres, its sounds are heard */
export const SeaRange = 30;
/** 估：seconds between two of them, the least and the most */
export const AmbienceGap = [18, 45];

/** Call every frame out of doors: the sound to play now, or null. Never the same twice in a row */
export function createAmbience(random: () => number = Math.random): (seconds: number, isBySea: boolean) => string | null {
	const gap = (): number => AmbienceGap[0] + random() * (AmbienceGap[1] - AmbienceGap[0]);
	let wait = gap();
	let last: string = null;

	return (seconds, isBySea) => {
		wait -= seconds;

		if (wait > 0) {
			return null;
		}

		wait = gap();
		// by the sea it is mostly the sea that is heard
		const bank = isBySea && random() < 0.7 ? SeaSounds : InlandSounds;
		const choices = bank.filter(name => name !== last);
		last = choices[Math.floor(random() * choices.length)];

		return last;
	};
}
