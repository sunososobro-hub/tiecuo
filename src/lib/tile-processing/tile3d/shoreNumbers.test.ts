import getMapmoor from "~/lib/mapmoor";
import {DitchFlag, NarrowRiverFlag, RiverLevelFlag, SeaLevelFlag, StripeMark} from "~/lib/tile-processing/tile3d/shoreNumbers";

test('the marks of the shore that the shaders read are those of mapmoor', () => {
	expect(getMapmoor().getShoreMarks()).toMatchObject({seaLevel: SeaLevelFlag, stripe: StripeMark, ditch: DitchFlag, riverLevel: RiverLevelFlag, narrowRiverLevel: NarrowRiverFlag});
});
