// A game of the survival story (#1148) kept while the player's house stood somewhere else (W7): `home` of outbreak.json has been
// changed since. Nobody is left standing half way, and nothing of the old street is looked for in the new one. Pure numbers
import MathUtils from "~/lib/math/MathUtils";
import type {Game} from "../save";
import {getDoorstep, getHouseFrame, getHouseMiddle, getParking} from "./house";
import type {Outbreak} from "./scenario";
import {createStreet} from "./streetDead";
import {sumTrunks} from "./trunk";

/** Metres: the house is where it was */
const Same = 5;

/** The same game at the door of the house as it stands now, with the car beside it; `null` when nothing has to be changed */
export function moveHome(game: Game | null, {home, fuel}: Pick<Outbreak, 'home' | 'fuel'>): Game | null {
	const frame = getHouseFrame(home);
	const middle = getHouseMiddle(frame);

	if (!game?.survival || Math.hypot(game.home.x - middle.x, game.home.z - middle.z) < Same * frame.scale) {
		return null;
	}

	const {car, at, survival: {roadblock, street, tank, cars, ...survival}, ...rest} = game;
	const own = cars?.find(({isOwn}) => isOwn);
	const {lat, lon, yaw} = getDoorstep(home);
	const door = MathUtils.degrees2meters(lat, lon);

	return {
		...rest, home: middle, at: {x: door.x, z: door.y, yaw: MathUtils.toRad(yaw)},
		survival: {
			...survival,
			// enough to get to the shops and back, wherever it was left
			...(tank === undefined ? {} : {tank: Math.max(tank, fuel.start)}),
			// one car in the yard, with everything that was in the boots of all of them (W8)
			...(own ? {cars: [{...own, ...getParking(home), tank: Math.max(own.tank, fuel.start), trunk: sumTrunks(cars.map(({trunk}) => trunk))}]} : {}),
			// those who have come already stay counted, and whoever is down stays down
			...(street ? {street: {...street, door: createStreet().door, strays: street.strays.filter(({isDown}) => isDown)}} : {})
		}
	};
}
