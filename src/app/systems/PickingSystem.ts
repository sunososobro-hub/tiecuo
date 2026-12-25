import Vec2 from "~/lib/math/Vec2";
import System from "../System";
import UISystem from "./UISystem";
import TileBuilding from "../world/TileBuilding";

export default class PickingSystem extends System {
	public selectedTileBuilding: TileBuilding = null;
	public pointerPosition: Vec2 = new Vec2();

	public constructor() {
		super();

		const canvas = document.getElementById('canvas');

		canvas.addEventListener('pointermove', e => {
			this.updatePointerPositionFromEvent(e);
		});
	}

	public postInit(): void {

	}

	private updatePointerPositionFromEvent(e: PointerEvent): void {
		if (document.pointerLockElement !== null) {
			this.pointerPosition.x = Math.floor(window.innerWidth / 2);
			this.pointerPosition.y = Math.floor(window.innerHeight / 2);
		} else {
			this.pointerPosition.x = e.clientX;
			this.pointerPosition.y = e.clientY;
		}
	}

	// Picked object ids are ignored: clicking a map object does nothing (#70)
	public readObjectId(buffer: Uint32Array): void {
	}

	public clearHoveredObjectId(): void {
	}

	public clearSelection(): void {
		this.selectedTileBuilding = null;
		this.systemManager.getSystem(UISystem).clearActiveFeature();
	}

	public update(deltaTime: number): void {

	}
}