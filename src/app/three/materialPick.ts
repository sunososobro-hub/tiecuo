/** ?debug: which material a spot of the ground is, and lighting up all ground of it (#458). Nothing of this is in the normal game */
import {float, mix, uniform, uniformArray, vec3} from 'three/tsl';
import {GroundMaterial, TerrainKinds} from "~/app/three/groundCatalog";

const byId = uniformArray(new Array(256).fill(0), 'float');
const byTerrain = TerrainKinds.map(() => uniform(0));
const Color = vec3(1, 0.05, 0.75);

export function setHighlight(material: GroundMaterial | null): void {
	(byId.array as number[]).forEach((_, id) => (byId.array as number[])[id] = material?.ids.includes(id) ? 1 : 0);
	TerrainKinds.forEach((kind, i) => byTerrain[i].value = material?.terrain.includes(kind) ? 1 : 0);
}

/** For a shader of the ground: the color with the highlight over it. id: the texture id without the fringe flag */
export const lightById = (color: any, id: any): any => mix(color, Color, byId.element(id.toInt()).mul(0.7));

/** flags: 0 or 1 for steep, apron and band, forest 0 to 1. The first that holds counts, as `groundKindAt` */
export function lightTerrain(color: any, {forest, steep, apron, band}: {forest: any; steep: any; apron: any; band: any}): any {
	const [naturalOn, bandOn, apronOn, steepOn, forestOn] = byTerrain;
	const lit = mix(mix(mix(mix(naturalOn, bandOn, band), apronOn, apron), steepOn, steep), forestOn, forest);

	return mix(color, Color, lit.mul(float(0.7)));
}
