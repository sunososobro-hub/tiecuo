// PROBE for tools/preview.mjs: the systems of the game, by what they can do. The built names are short, so they are caught as the game asks for them
window.gameSystems = {};
{
	const known = {ride: 'driveNow', controls: 'getLatLon', street: 'nearLanes', terrain: 'terrainHeightProvider', tiles: 'updateTilesDistancesToCamera'}, get = Map.prototype.get;
	Map.prototype.get = function (key) {
		const value = get.call(this, key);
		if (typeof key === 'function' && value && typeof value === 'object' && value.systemManager) {
			for (const [name, has] of Object.entries(known)) if (!window.gameSystems[name] && has in value) window.gameSystems[name] = value;
			if (Object.keys(known).every(name => window.gameSystems[name])) Map.prototype.get = get;
		}
		return value;
	};
}
