// Which images a mesh needs, from the texture number of each of its vertices. The numbers are read as the shaders
// (projected.frag, extruded.frag) read them, so a change there has to be made here too

const Asphalt = 2;
const AsphaltRoad = 15;
const AsphaltUnmarkedRoad = 16;
const ConcreteRoad = 17;
const ConcreteUnmarkedRoad = 18;
const Gravel = 33;

/** Three images for each number from 1 on; 0 is water and has none */
export function projectedLayerNames(layers: string[], textureIds: Uint8Array): string[] {
	const ids = new Set(textureIds);

	for (const id of Array.from(ids)) {
		// worn roads are drawn with the stones of the gravel, painted ones over their unpainted picture
		if (id === Asphalt || (id >= AsphaltRoad && id <= ConcreteUnmarkedRoad)) {
			ids.add(Gravel);
		}

		if (id === AsphaltRoad || id === ConcreteRoad) {
			ids.add(id === AsphaltRoad ? AsphaltUnmarkedRoad : ConcreteUnmarkedRoad);
		}
	}

	return Array.from(ids).flatMap(id => id > 0 ? layers.slice((id - 1) * 3, id * 3) : []);
}

/** Four images for each number from 0 on */
export function extrudedLayerNames(layers: string[], textureIds: Uint8Array): string[] {
	return Array.from(new Set(textureIds)).flatMap(id => layers.slice(id * 4, id * 4 + 4));
}
