import GenericInstancedObject from "../../../objects/GenericInstancedObject";
import ModelManager from "../../../objects/models/ModelManager";
import type SceneSystem from "../../../systems/SceneSystem";
import loadLitter from "../../street/loadLitter";
import type {StreetProp} from "./StreetLife";

type Model = StreetProp['model'];

/** Those with a picture of their own beside the model, and how far over the ground they lie, metres: bags on the sidewalk, the barrier on the road */
const Pictured: Partial<Record<Model, number>> = {trash_bags: 0.1, barricade: 0.02};

/** What lies and stands in the street of the survival story (#1148, W6). Nothing is loaded before the first of its kind is there */
export default class StreetProps {
	private readonly objects: Map<Model, GenericInstancedObject> = new Map();

	public constructor(private readonly scene: SceneSystem) {
	}

	private add(model: Model): void {
		const object = new GenericInstancedObject(ModelManager.getEmptyModel(model));
		const lift = Pictured[model];

		this.objects.set(model, object);
		this.scene.addInstancedObject(`story_${model}`, object);
		(lift === undefined ? ModelManager.loadExactColors(model).then(loaded => object.setModel(loaded)) : loadLitter(model, object, lift))
			.catch(e => console.error(e));
	}

	public update(props: StreetProp[], originX: number, originZ: number, scale: number, getHeight: (x: number, z: number) => number | null): void {
		const lists: Map<Model, number[]> = new Map();

		for (const {model, x, z, heading, size} of props) {
			const height = getHeight(x, z);

			if (height !== null) {
				lists.set(model, [...lists.get(model) ?? [], x - originX, height, z - originZ, scale * size, heading]);
			}
		}

		for (const model of lists.keys()) {
			if (!this.objects.has(model)) {
				this.add(model);
			}
		}

		for (const [model, object] of this.objects) {
			const list = lists.get(model) ?? [];

			if (list.length === 0 && object.instanceCount === 0) {
				continue;
			}

			object.position.set(originX, 0, originZ);
			object.updateMatrix();
			object.updateMatrixWorld();
			object.placeInstances(list);
		}
	}
}
