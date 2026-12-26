import {float, floor, fract, If, mix, mod, select, smoothstep, step, vec2, vec3} from 'three/tsl';
import {groundHash} from "~/app/three/groundNodes";

/** What lights itself in a street at night: rooms, shop signs, traffic lights (issue #91). All colors are linear light */

/** Lamps of a room: daylight tubes and warm bulbs, about half each */
const Tube = [0.8, 0.95, 1];
const Bulb = [1, 0.66, 0.33];
/** A lit room beside the street lamps: bright, but its color still shows */
const RoomLight = [0.22, 0.62];
/** Share of the shops that leave their sign on */
const LitSigns = 0.8;
const SignLight = 0.85;

/** Light of a room behind a window. @param dice a number of its own for each window, 0 to 1 */
export function getRoomLight(dice: any): any {
	const color = mix(vec3(...Tube), vec3(...Bulb), step(0.45, fract(dice.mul(37))));

	return color.mul(mix(RoomLight[0], RoomLight[1], fract(dice.mul(10))));
}

/** Which rooms have somebody up: the same number that says so on the drawn buildings. @param evening 0 to 1 */
export const isRoomLit = (dice: any, evening: any): any => step(evening.mul(0.5).oneMinus(), dice);

/** A number for the room behind this place of a townhouse: one to a floor at the front, one at the back */
export function getRoomDice(position: any, seed: any): any {
	return groundHash(vec2(
		floor(position.y.sub(0.3).div(3.3)).add(select(position.z.lessThan(-6), 40, 0)), floor(seed.mul(9973))
	));
}

/** The tube under the ceiling of an arcade, meters in the model: height, how deep inside, and half its length */
const ArcadeTube = {y: 3.12, z: -1.7, half: 0.6};
/** From the street wall to the shutter, and up to the floor above */
const ArcadeRoom = {depth: 3.35, height: 3.4};
const LitArcades = 0.62;
const ArcadeLight = 1.5;

/** What the tube of an arcade throws on the walls, the floor and the ceiling around it */
export function getArcadeLight(position: any, normal: any, seed: any, night: any): any {
	const isInside = position.z.greaterThan(-ArcadeRoom.depth).and(position.z.lessThan(0.25)).and(position.y.lessThan(ArcadeRoom.height))
		.and(position.y.greaterThan(0));
	const way = vec3(position.x.clamp(-ArcadeTube.half, ArcadeTube.half), ArcadeTube.y, ArcadeTube.z).sub(position).toVar();
	const near = way.dot(way).add(0.35).toVar();
	const facing = way.div(near.sqrt()).dot(normal).max(0);
	const dice = fract(seed.mul(53));

	// What comes back from the other walls reaches everywhere
	return vec3(...Tube).mul(facing.div(near).add(float(0.09).div(near.sqrt()))).mul(select(isInside, 1, 0))
		.mul(step(dice, LitArcades)).mul(night).mul(ArcadeLight);
}

/** A sign is a box of colored plastic with tubes inside. @param color of the sign, linear */
export function getSignGlow(color: any, seed: any, night: any): any {
	return color.mul(step(seed, LitSigns)).mul(night).mul(SignLight);
}

/** Where the lamps are in traffic_light.glb, meters: across the arm for cars (red, amber, green), up the post for people */
const CarLamps = [-4.42, -3.98, -3.54];
const CarLampHeight = 5.47;
const LampRadius = 0.16;
const WalkLamps = {stop: [2.88, 3.15], go: [2.56, 2.82]};
const Red = [1, 0.06, 0.03], Amber = [1, 0.42, 0.03], Green = [0.05, 0.9, 0.42];
/** Seconds: green, then amber, then red as long as the crossing road needs for the same */
const GreenTime = 26, AmberTime = 4;
const Cycle = (GreenTime + AmberTime) * 2;
const LampLight = 3;

/**
 * Light of the lamps. Roads that cross take turns: which turn a post has comes from the way it faces.
 * @param position in the model
 * @param isLens 1 on the glass of the lamps, by its color
 * @param turn of the post, radians
 * @param time in seconds
 */
export function getSignalGlow(position: any, isLens: any, turn: any, time: any): any {
	const isSecond = step(0, turn.mul(2).cos());
	const phase = mod(time.add(isSecond.mul(Cycle / 2)), Cycle).toVar();
	const isGreen = phase.lessThan(GreenTime);
	const isAmber = phase.lessThan(GreenTime + AmberTime);
	const glow = vec3(0).toVar();

	If(isLens.greaterThan(0.5), () => {
		const lamp = select(isGreen, CarLamps[2], select(isAmber, CarLamps[1], CarLamps[0]));
		const color = select(isGreen, vec3(...Green), select(isAmber, vec3(...Amber), vec3(...Red)));
		const distance = vec2(position.x.sub(lamp), position.y.sub(CarLampHeight)).length();

		glow.assign(color.mul(smoothstep(LampRadius, LampRadius * 0.6, distance)));

		If(position.x.greaterThan(-1), () => {
			// People walk along with the cars beside them; both lamps of a post look at its two crossings
			const isGo = position.y.lessThan((WalkLamps.go[1] + WalkLamps.stop[0]) / 2);
			const isTurn = select(isGo, isGreen, isGreen.not());

			glow.assign(select(isGo, vec3(...Green), vec3(...Red)).mul(select(isTurn, float(0.6), float(0))));
		});
	});

	return glow.mul(LampLight);
}
