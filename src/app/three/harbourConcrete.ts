// The old concrete of harbours (#1334): quays, the tops of breakwaters, the wall down to the water and the wall against the sea. Its picture has the
// stones and the small cracks (meshmoor `concrete_aged`), partmoor `concrete` the stains, worn places, joints, water, streaks and moss. All numbers
// are "materials.quay", "breakwater", "quayWall" and "seaWall" of config.json (docs/tuning.md). Concrete before houses is not drawn here
import * as TSL from 'three/tsl';
import {float, select, smoothstep, vec2, vec3} from 'three/tsl';
import {GroundPlace, groundNoise, groundTexture} from "~/app/three/groundNodes";
import {isPhone} from "~/app/three/engineChoice";
import {MaterialScale} from "~/app/three/materialScale";

/** One repeat of the picture. Meters */
const PictureSize = 3;

interface Concrete {
	/** sRGB, like the picture */
	color: any;
	roughness: any;
	/** What the picture and the joints add to the normal: along x and z of the ground, or along a wall and up */
	bump: any;
}

interface Pictures {
	texture: any;
	/** The layers of its color, normal and mask */
	layers: number[];
}

const kit = (): any => Partmoor.concreteNodes(TSL, Partmoor.groundNodes(TSL));
/** The light of a phone has no glow and nothing thrown back from sunlit ground (`MapLight.draw`): the same grey came out blue there. Measured at 10:30 */
const PhoneTint = [1.05, 1, 0.945];
const colour = ({red, green, blue}: {red: any; green: any; blue: any}): any => (
	isPhone() ? vec3(red, green, blue).mul(vec3(...PhoneTint)) : vec3(red, green, blue)
);
/** A phone draws fewer sizes of each pattern and leaves out the finest layers */
const getQuality = (): 'low' | 'high' => isPhone() ? 'low' : 'high';

/** What the material has read already, once and with the UV of the map */
export interface PlainPicture {
	normal: any;
	mask: any;
}

/**
 * Sampled twice each (`groundTexture`): a crack of the picture does not come back every three meters. On a phone only the color, where one would
 * see it; the rest is what has been read anyway, or for a wall, whose UV is stretched, nothing
 */
function readPictures(
	{texture, layers: [color, normal, mask]}: Pictures, place: GroundPlace, plain?: PlainPicture
): {color: any; bump: any; roughness: any} {
	const phone = isPhone();

	return {
		color: groundTexture(texture, color, place, PictureSize).rgb,
		bump: phone ? plain?.normal.xy ?? vec2(0) : groundTexture(texture, normal, place, PictureSize).xy.mul(2).sub(1),
		roughness: phone ? plain?.mask.x ?? float(0.86) : groundTexture(texture, mask, place, PictureSize).x
	};
}

/** Lying concrete. May stand inside an If(), as long as `place` is made outside. wetness: `view.wetness`, as on the roads; isSea: on top of a sea wall */
export function getHarbourFloor(pictures: Pictures, place: GroundPlace, isBreakwater: any, wetness: any, plain: PlainPicture, isSea: any = false): Concrete {
	const {quay, breakwater, seaWall} = MaterialScale;
	const phone = isPhone();
	const picture = readPictures(pictures, place, plain);
	const only = (share: any): any => isBreakwater === false ? 1 : select(isBreakwater, share, 1);
	const {color, roughness, slope, water} = kit().concreteFloor({at: place.at, pixel: place.pixel, wetness}, {
		quality: getQuality(), roughness: picture.roughness, tone: quay.tone,
		stain: quay.stain.mul(only(breakwater.stain)).min(1), stainSize: quay.stainSize, stainShare: quay.stainShare,
		standing: quay.standing,
		// with these a phone would take longer than with the old concrete
		worn: phone ? 0 : quay.worn.mul(only(breakwater.worn)).min(1),
		ring: phone ? 0 : quay.ring, salt: phone ? 0 : quay.salt, patch: phone ? 0 : quay.patch,
		seam: phone ? 0 : quay.seam, seamEvery: [quay.seamX, quay.seamZ], turn: quay.turn
	});

	return {
		color: picture.color.mul(isSea === false ? colour(quay) : select(isSea, colour(seaWall), colour(quay))).mul(only(breakwater.shade)).mul(color),
		roughness,
		bump: picture.bump.mul(quay.normal).mul(water.oneMinus()).sub(slope)
	};
}

/**
 * Standing concrete. place: meters along the wall and up, 0 at its upper edge. above: meters above the water, or above the foot of a wall on land;
 * isSea: the wall against the sea, or else the one of a quay
 */
export function getHarbourWall(pictures: Pictures, place: GroundPlace, above: any, isSea: any, wetness: any): Concrete {
	const {quayWall, seaWall} = MaterialScale;
	const picture = readPictures(pictures, place);
	const pick = (name: keyof typeof quayWall): any => select(isSea, seaWall[name], quayWall[name]);
	// moss only where it stays damp: along the foot of a wall on land some stretches have none
	const damp = smoothstep(0.42, 0.62, groundNoise(vec2(place.at.x.div(5.3).add(31), 4.5)));
	const moss = vec3(pick('mossRed'), pick('mossGreen'), pick('mossBlue')).toVar();
	const {color, roughness, slope} = kit().concreteWall({at: place.at, pixel: place.pixel, wetness, above, below: place.at.y.negate()}, {
		quality: getQuality(), roughness: picture.roughness, tone: pick('tone'),
		// on a low wall they end before its foot too
		streak: pick('streak'), streakShare: pick('streakShare'), streakLength: pick('streakLength').min(above.sub(place.at.y).mul(0.8)),
		moss: pick('moss').mul(select(isSea, damp, 1)), mossHeight: pick('mossHeight'),
		mossColor: moss, mossDeep: moss.mul(0.5),
		form: isPhone() ? 0 : pick('form'), formHeight: pick('formHeight')
	});

	return {
		color: picture.color.mul(select(isSea, colour(seaWall), colour(quayWall))).mul(color),
		roughness,
		bump: picture.bump.mul(MaterialScale.quay.normal).sub(slope)
	};
}
