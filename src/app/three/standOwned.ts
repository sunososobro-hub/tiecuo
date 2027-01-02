import {ThreeContext} from "~/app/three/parts";
import {Owned} from "~/app/systems/RideSystem";
import ControlsSystem from "~/app/systems/ControlsSystem";
import TerrainSystem from "~/app/systems/TerrainSystem";
import getStance from "~/app/world/street/stance";

export interface OwnedStance {
	y: number;
	/** Of the ground under both wheels, radians: nose down, as three.js turns about x */
	slope: number;
	/** And what braking and the throttle do to it on top of that */
	dive: number;
	/** To the right */
	lean: number;
}

/** To each side the ground is felt for so far, metres */
const Aside = 0.6;

/**
 * How a two-wheeler somebody has been on stands (#529), on the ground or on the bridge it came up to (#686). Null where the ground is not there yet
 * @param lying of one that has fallen over: radians, and how far its middle line is above the ground then, metres
 */
export default function standOwned(
	{systemManager}: ThreeContext, {pose, spec, tip}: Owned, isRidden: boolean, scale: number, lying: {angle: number; lift: number}
): OwnedStance | null {
	const heights = systemManager.getSystem(TerrainSystem).terrainHeightProvider;
	const {collision} = systemManager.getSystem(ControlsSystem);
	const {x, z} = pose;
	const ground = heights.getHeightGlobalInterpolated(x, z, true);
	const under = ground === null ? null : collision.followDeck(pose, x, z, ground);
	const stance = getStance(
		(px, pz) => {
			const land = heights.getHeightGlobalInterpolated(px, pz, true);

			return under === null ? land : collision.getWheelHeight(px, pz, under, land);
		},
		{...pose, pitch: 0}, spec.length, scale
	);
	const share = tip ? tip.share * tip.share : 0;
	// on a hillside it lies on the slope: level, its wheels would be up in the air (#1408)
	const aside = Aside * scale;
	const [sideX, sideZ] = [Math.cos(pose.heading) * aside, -Math.sin(pose.heading) * aside];
	const height = (px: number, pz: number): number => collision.getWheelHeight(px, pz, under, heights.getHeightGlobalInterpolated(px, pz, true) ?? under);
	const bank = share > 0 && under !== null ? Math.atan2(height(x + sideX, z + sideZ) - height(x - sideX, z - sideZ), 2 * aside) : 0;

	return stance && {
		y: stance.y + lying.lift * share * scale, slope: stance.pitch, dive: isRidden ? pose.pitch ?? 0 : 0,
		lean: isRidden ? pose.lean : ((tip?.side ?? 0) * lying.angle + bank) * share
	};
}
