const CellSize = 50;

/** Things filed by where they are, so that a search looks only around one spot */
export default class Grid<T> {
	private readonly cells: Map<number, T[]> = new Map();

	private forEachKey(minX: number, minZ: number, maxX: number, maxZ: number, callback: (key: number) => void): void {
		for (let i = Math.floor(minX / CellSize); i <= Math.floor(maxX / CellSize); i++) {
			for (let j = Math.floor(minZ / CellSize); j <= Math.floor(maxZ / CellSize); j++) {
				callback(i * 10000 + j);
			}
		}
	}

	public add(item: T, minX: number, minZ: number, maxX: number, maxZ: number): void {
		this.forEachKey(minX, minZ, maxX, maxZ, key => {
			if (!this.cells.has(key)) {
				this.cells.set(key, []);
			}

			this.cells.get(key).push(item);
		});
	}

	/** Files a thing under the box around its points, grown by `margin` */
	public addAround(item: T, points: [number, number][], margin: number): void {
		let [minX, minZ, maxX, maxZ] = [Infinity, Infinity, -Infinity, -Infinity];

		for (const [x, z] of points) {
			[minX, minZ, maxX, maxZ] = [Math.min(minX, x), Math.min(minZ, z), Math.max(maxX, x), Math.max(maxZ, z)];
		}

		this.add(item, minX - margin, minZ - margin, maxX + margin, maxZ + margin);
	}

	public find(minX: number, minZ: number, maxX: number, maxZ: number): Set<T> {
		const found = new Set<T>();

		this.forEachKey(minX, minZ, maxX, maxZ, key => this.cells.get(key)?.forEach(item => found.add(item)));

		return found;
	}
}
