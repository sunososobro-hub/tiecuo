// What tools/perfgate.mjs calls too much: more than one tenth over the base (issue #744)
const Allowed = 0.1;

function compare(base, now) {
	const worse = [];
	for (const [group, numbers] of Object.entries(base)) {
		for (const [name, limit] of Object.entries(numbers)) {
			const value = now[group]?.[name];
			if (typeof value !== 'number') worse.push(`${group} ${name}: not measured`);
			else if (value > limit * (1 + Allowed)) {
				worse.push(`${group} ${name}: ${limit} -> ${value} (+${value - limit}, +${((value / limit - 1) * 100).toFixed(1)}%)`);
			}
		}
	}
	return worse;
}

module.exports = {compare, Allowed};
