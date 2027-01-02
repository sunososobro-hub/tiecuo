import loadPlantAssets from "~/app/three/plantAssets";
import {getLateKinds} from "~/app/three/forestKinds";

/**
 * The trees of the high mountains and the coast: only few come where they grow, so they are fetched when a wood of them is near (#1426).
 * They have no bundled copy: `standIn` of `woods.stands` grows there when the library cannot be reached
 */
export async function loadLateTrees(): Promise<any> {
	const kinds = getLateKinds();
	const assets = await loadPlantAssets(name => `forest_trees/${name}`, kinds, true);
	const missing = kinds.filter(kind => !assets.plants[kind]);

	// a wood of a tree that did not come would be empty
	if (missing.length > 0) {
		throw new Error(`Not all trees have come: ${missing.join(', ')}`);
	}

	return assets;
}

/** The plants of the wood */
export default function loadPlants(): Promise<any> {
	return loadPlantAssets(name => (name.startsWith('silvergrass') ? '' : 'forest/') + name);
}
