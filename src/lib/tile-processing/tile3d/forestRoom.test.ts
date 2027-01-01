import getMapmoor from "~/lib/mapmoor";
import {RoomLowest, RoomReach, RoomSize} from "./forestRoom";

test('the numbers that are written here too are those of mapmoor', () => {
	expect(getMapmoor().getForestRoomGrid()).toMatchObject({size: RoomSize, reach: RoomReach, lowest: RoomLowest});
});
