// A whole style at a time (#520): "look" of config.json names the one in use, "looks" holds each as what it changes of
// `tuning.light` and `materials`. `?look=name` tries one without touching anyone else. docs/tuning.md
/** Read at once: the address may be rewritten before config.json has come */
const Asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('look');

const object = (value: unknown): Record<string, any> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {};

/** `over` laid on `base`, going into the objects both have */
function lay(base: unknown, over: unknown): Record<string, any> {
	const result = {...object(base)};

	for (const [name, value] of Object.entries(object(over))) {
		const isObject = value && typeof value === 'object' && !Array.isArray(value);

		result[name] = isObject ? lay(result[name], value) : value;
	}

	return result;
}

/** `tuning` and `materials` of config.json with the chosen look laid on them. A name that is not there gives `default`. `usual` goes before `look`: the scenery mode has a style of its own (#1031) */
export function withLook(config: unknown, asked: string | null = Asked, usual: string | null = null): {tuning: Record<string, any>; materials: Record<string, any>} {
	const {tuning, materials, look, looks} = object(config);
	const all = object(looks);
	const name = asked ?? usual ?? look;
	const chosen = object(all[typeof name === 'string' && Object.prototype.hasOwnProperty.call(all, name) ? name : 'default']);

	return {
		// only the light of `tuning`: how the game plays is not part of a style
		tuning: {...object(tuning), light: lay(object(tuning).light, chosen.light)},
		materials: lay(materials, chosen.materials)
	};
}
