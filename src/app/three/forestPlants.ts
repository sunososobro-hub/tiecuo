import loadPlantAssets from "~/app/three/plantAssets";
import {getLateKinds} from "~/app/three/forestKinds";

/** The trees of the high mountains and the coast: only few come where they grow, so they are fetched when a wood of them is near (#1426) */
export function loadLateTrees(): Promise<any> {
	return loadPlantAssets(name => `forest_trees/${name}`, getLateKinds());
}

/** The plants of the wood */
export default function loadPlants(): Promise<any> {
	return loadPlantAssets(name => (name.startsWith('silvergrass') ? '' : 'forest/') + name);
}
