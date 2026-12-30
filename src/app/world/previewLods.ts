import ModelManager, {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import ModelLibrary from "~/app/world/ModelLibrary";
import {LODConfig, Tile3DInstanceLODConfig, Tile3DInstanceType} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

const Names = new Set<string>(['adColumn', 'transmissionTower', 'utilityPole', 'trafficLight', 'hydrant',
	'towerCrane', 'windTurbine', 'streetLamp']);

/** Unmerged library files are only served by tools/preview.mjs, on loopback. */
export function previewLodsEnabled(where: {hostname: string; search: string}): boolean {
	return ['127.0.0.1', 'localhost'].includes(where.hostname) &&
		new URLSearchParams(where.search).get('a4lod') === '1';
}

interface Level {
	name: string;
	model: ModelSourceBuffers;
	config: LODConfig;
}

/** Test only. Generate ranges for the existing per-instance distance selector, leaving the tile source untouched. */
export async function previewLevels(name: Tile3DInstanceType, near: ModelSourceBuffers): Promise<Level[]> {
	if (!Names.has(name)) {
		return [];
	}

	const source = Tile3DInstanceLODConfig[name];
	const max = source.LOD0MaxDistance;
	const candidates = await Promise.all((['mid', 'far'] as const).map(async level => {
		if (!await ModelLibrary.hasModelLevel(name, level)) {
			return null;
		}

		return {level, model: await ModelManager.loadModel(name, level)};
	}));
	const smaller = (a: ModelSourceBuffers, b: ModelSourceBuffers): boolean =>
		a.indices.length < b.indices.length && a.position.length <= b.position.length;

	const picked: {name: string; from: number; model: ModelSourceBuffers}[] = [{name, from: 0, model: near}];
	for (const item of candidates) {
		if (item && smaller(item.model, picked[picked.length - 1].model)) {
			picked.push({
				name: `${name}A4${item.level}`,
				from: item.level === 'mid' ? 80 : 240,
				model: item.model
			});
		}
	}

	if (picked.length === 1) {
		return [];
	}

	return picked.map((entry, i) => ({
		name: entry.name,
		model: entry.model,
		config: {...source, source: name, range: [entry.from, picked[i + 1]?.from ?? max]}
	}));
}
