/** Half of the neighbours are careful. It goes with their looks, so one person stays the same person */
export const isCareful = (look: number): boolean => look % 2 === 1;

/** The line that hurries the player on the first day, from seconds of play until dark; null once it is dark */
export function countdownText(secondsLeft: number): string | null {
	if (secondsLeft <= 0) {
		return null;
	}

	return `天黑前囤貨　還有 ${formatTime(secondsLeft)}`;
}

/** Minutes and seconds, 4:00 */
export function formatTime(secondsLeft: number): string {
	const seconds = Math.ceil(secondsLeft);

	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
