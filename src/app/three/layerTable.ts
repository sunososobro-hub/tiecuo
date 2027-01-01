/**
 * The lists of surfaces/pictureLayers.ts name the same picture many times (`commonMask`, `noGlow`).
 * Here every picture is stored once and a table says where it is.
 */
export default function getLayerTable(names: string[], perTexture: number): {
	/** The pictures, each once */
	layers: string[];
	/** For every texture: the layers of its pictures, in the order of `names` */
	table: number[][];
} {
	const layers = Array.from(new Set(names));
	const table: number[][] = [];

	for (let i = 0; i < names.length; i += perTexture) {
		table.push(names.slice(i, i + perTexture).map(name => layers.indexOf(name)));
	}

	return {layers, table};
}
