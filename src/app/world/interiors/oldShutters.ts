import SceneSystem from "~/app/systems/SceneSystem";
import GenericInstancedObject from "~/app/objects/GenericInstancedObject";
import ModelPalette, {linearToSRGB} from "~/app/objects/models/ModelPalette";
import type {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import type {ShutterModel} from "~/app/objects/models/shutterModel";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import {CurtainSet, CurtainRow} from "~/app/systems/DoorSystem";
import {HalfLift, liftCorner, ShutterBox, ShutterHalf} from "./shutters";

/** One model for each color, down or half way: no numbers for that in the shaders of the old engine */
function createModel({position, normal, color, tint, leaf, indices}: ShutterModel, shade: number[], lift: number): ModelSourceBuffers {
	return {
		position: position.map((v, i) => i % 3 === 1 ? liftCorner(v, lift) : v),
		normal,
		uv: ModelPalette.getUVs(new Float32Array(color.length).fill(1)),
		color: color.map((v, i) => linearToSRGB(Math.min(1, v * (tint[Math.floor(i / 3)] ? shade[i % 3] : 1)))),
		// the small door is drawn by DoorSystem
		indices: indices.filter(i => !leaf[i]),
		boundingBox: new AABB3D(new Vec3(-ShutterHalf, 0, -0.3), new Vec3(ShutterHalf, ShutterBox, 0.1))
	};
}

/** The curtains of the roll-up shutters for `?engine=old`: they jump instead of rolling. The new engine has `three/shutters.ts` */
export default class OldShutters {
	private readonly objects: Map<string, GenericInstancedObject> = new Map();

	public constructor(private readonly scene: SceneSystem) {
	}

	public update({origin, sets}: {origin: {x: number; z: number}; sets: CurtainSet[]}): void {
		const places: Map<string, number[]> = new Map([...this.objects.keys()].map(key => [key, []]));

		sets.forEach(({model, rows}, i) => {
			for (let k = 0; model && k < rows.length; k += CurtainRow) {
				const [x, y, z, scale, turn, lift, , ...shade] = rows.slice(k, k + CurtainRow);
				const shown = lift > (1 + HalfLift) / 2 ? null : (lift > HalfLift / 2 ? HalfLift : 0);
				const key = `shutter_${i}_${shown}_${shade.map(v => v.toFixed(3)).join('_')}`;

				if (shown === null) {
					continue;
				}

				if (!this.objects.has(key)) {
					const object = new GenericInstancedObject(createModel(model, shade, shown));

					this.objects.set(key, object);
					this.scene.addInstancedObject(key, object);
					places.set(key, []);
				}

				places.get(key).push(x, y, z, scale, turn);
			}
		});

		for (const [key, object] of this.objects) {
			object.position.set(origin.x, 0, origin.z);
			object.updateMatrix();
			object.updateMatrixWorld();
			object.setInstancesInterleavedBuffer(new Float32Array(places.get(key)));
		}
	}
}
