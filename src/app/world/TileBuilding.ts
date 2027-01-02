import Tile from "../objects/Tile";
import isMiddleIn from "./isMiddleIn";

/** A building near the edge of a tile is in the next one too. The tile with its middle draws it, whichever came first (#1447) */
export default class TileBuilding {
	public readonly id: number;
	public readonly parents: Tile[] = [];
	public holder: Tile = null;

	public constructor(id: number) {
		this.id = id;
	}

	public addParent(tile: Tile): void {
		this.parents.push(tile);

		if (this.holder && this.isHome(this.holder) && !this.isHome(tile)) {
			tile.hideBuilding(this.id);
			return;
		}

		if (this.holder && this.holder.isBuildingVisible(this.id)) {
			this.holder.hideBuilding(this.id);
		}

		this.holder = tile;
	}

	public removeParent(tile: Tile): void {
		for(let i = 0; i < this.parents.length; i++) {
			if(tile === this.parents[i]) {
				this.parents.splice(i, 1);

				if(tile === this.holder && this.parents.length > 0) {
					this.holder = this.getPotentialHolder();

					if(!this.holder.isBuildingVisible(this.id)) {
						this.holder.showBuilding(this.id);
					}
				}

				if(this.parents.length === 0) {
					this.holder = null;
				}

				return;
			}
		}
	}

	private isHome(tile: Tile): boolean {
		return isMiddleIn(tile, this.id);
	}

	private getPotentialHolder(): Tile {
		const last = this.parents[this.parents.length - 1];

		return [...this.parents].reverse().find(tile => this.isHome(tile)) ?? last;
	}
}
