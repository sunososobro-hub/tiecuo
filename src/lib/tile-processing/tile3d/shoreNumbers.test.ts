import type {ShoreMarks} from "../../../../mapmoor/shore";
import getMapmoor from "~/lib/mapmoor";
import {DitchFlag} from "~/lib/tile-processing/tile3d/handlers/DitchHandler";
import {StripeMark} from "~/lib/tile-processing/tile3d/quayWalls";
import {SeaLevelFlag} from "~/lib/tile-processing/tile3d/seaSurface";

test('the marks of the shore that the shaders read are those of mapmoor', () => {
	const {getShoreMarks} = getMapmoor() as unknown as {getShoreMarks(): ShoreMarks};

	expect(getShoreMarks()).toMatchObject({seaLevel: SeaLevelFlag, stripe: StripeMark, ditch: DitchFlag});
});
