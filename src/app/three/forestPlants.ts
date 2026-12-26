import loadPlantAssets from "~/app/three/plantAssets";

/** The plants of the wood */
export default function loadPlants(): Promise<any> {
	return loadPlantAssets(name => (name.startsWith('silvergrass') ? '' : 'forest/') + name);
}
