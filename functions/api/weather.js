// The real wind, waves and air of a place on the map (#1336, for the sea of #1293). Cloudflare Pages Function on D1 (binding BOARD, the list's database,
// tables pm_weather and pm_day). Asking outside, keeping the numbers and the day's share are partmoor's (_lib/partmoor-weather.js, a copy of partmoor
// server/weather.js: do not edit it here). What goes in and comes out: docs/weather.md
import {weather} from '../_lib/partmoor-weather.js';
import {guard} from '../_lib/partmoor-guard.js';
import {FujiBounds} from '../../src/lib/tile-processing/vector/providers/fuji';

/** What the map covers: Taiwan with its islands as tools/map/area.json of mapmoor cuts it, and the land around Mount Fuji. Degrees */
const Taiwan = {west: 118, south: 21.7, east: 122.2, north: 26.5};
/** allow() is asked about the middle of a square of .05 degrees: at the edge of Fuji's small map it may lie half of one outside */
const Half = .025 + 1e-9;

const isIn = ({west, south, east, north}, lat, lon, more = 0) =>
	lat >= south - more && lat <= north + more && lon >= west - more && lon <= east + more;

export const isOnMap = (lat, lon, kind) => isIn(Taiwan, lat, lon) || (kind === 'land' && isIn(FujiBounds, lat, lon, Half));

export async function onRequest({request, env}) {
	const no = await guard(request, env.BOARD, {game: 'tiecuo', what: 'weather', perMinute: 30, perDay: 5000});

	if (no) return no;

	// calls outside: the part's own share of a day (WEATHER_LIMITS), not raised here
	return weather(request, env.BOARD, {game: 'tiecuo', allow: isOnMap});
}
