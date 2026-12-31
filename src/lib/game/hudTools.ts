// The menu itself is partmoor`s `menu` (partmoor#141); only what of the game goes into it is said here
/** What is seldom needed while playing lives in the gear's menu instead of a round button of its own (#903) */
export type HudTool = 'view' | 'sound' | 'shot';

/**
 * @param isWalking on the ground, on foot or in a car: from the air there is nothing of this
 * @param isQuiet null while the game has no sound to turn off
 */
export function getHudTools(isWalking: boolean, isQuiet: boolean | null): {key: HudTool; label: string}[] {
	if (!isWalking) {
		return [];
	}

	return [
		{key: 'view', label: '換視角'},
		...(isQuiet === null ? [] : [{key: 'sound' as const, label: isQuiet ? '開聲音' : '靜音'}]),
		{key: 'shot', label: '截圖回報'}
	];
}
