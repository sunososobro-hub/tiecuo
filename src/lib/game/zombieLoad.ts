/** A bounded set of labels for the performance record (#285), not a count of drawn bodies. */
export function zombieLoad(count: number | null): string {
	if (count === null) return '殭屍未就緒';
	if (count === 0) return '殭屍 0 隻';
	if (count < 5) return '殭屍 1–4 隻';
	if (count < 10) return '殭屍 5–9 隻';
	if (count < 20) return '殭屍 10–19 隻';

	return '殭屍 20+ 隻';
}
