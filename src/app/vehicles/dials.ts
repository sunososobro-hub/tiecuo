/** What the three places of the speed show, hundreds first: 0 to 9, or 10 for nothing there. Kilometres an hour out of m/s */
export function getSpeedDigits(speed: number): [number, number, number] {
	const shown = Math.min(999, Math.round(Math.abs(speed) * 3.6));
	const [hundreds, tens] = [Math.floor(shown / 100), Math.floor(shown / 10) % 10];

	return [hundreds || 10, hundreds || tens ? tens : 10, shown % 10];
}
