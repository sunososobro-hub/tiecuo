// Whole townhouses, described as lists of parts. The tile worker only needs the numbers; the models are built in HouseModels.ts

/** One lot in meters: the front wall is z = 0 and faces +z, the back is z = -HouseDepth */
export const HouseWidth = 4.5;
export const HouseDepth = 12;
export const HouseGroundFloor = 3.6;
export const HouseUpperFloor = 3.3;

/** The open walkway in front of the ground floor, and its floor above the ground, as in the parts */
export const ArcadeDepth = 3.2;
export const HouseCurb = 0.15;
/** Where one comes in through the front of a townhouse: the whole roll-up shutter opens, and the rooms are laid out around this part of it. Along the front, seen from the street; `top` is above the floor */
export const HouseDoorway = {left: -1.75, right: -0.55, top: 2.1};

export const HouseNearDistance = 70;
export const HouseMidDistance = 420;
export const HouseFarDistance = 5000;

export type HouseFront = 'wide' | 'two' | 'balcony';
export type HouseTop = 'tin' | 'tank' | 'room';

export interface HouseRecipe {
	/** Upper floors, from the bottom up */
	floors: HouseFront[];
	top: HouseTop;
	wall: number;
	tin: number;
	shutterColor: number;
	cage: number;
	shutter: 'shutter' | 'shutter_half';
}

const recipe = (
	floors: HouseFront[], top: HouseTop, wall: number, tin: number, shutterColor: number, cage: number,
	shutter: HouseRecipe['shutter'] = 'shutter'
): HouseRecipe => ({floors, top, wall, tin, shutterColor, cage, shutter});

const Blue = 0x4F7FA8, Green = 0x5B8F78, Red = 0xA65A4A, Zinc = 0xB9C0C4;

export const HouseRecipes: HouseRecipe[] = [
	recipe(['wide'], 'tin', 0xE6DBB4, Blue, 0xCDD0CF, 0xDCDEDB),
	recipe(['two'], 'tank', 0xD8C8AE, Green, 0xD8D2C0, 0x8A9A94),
	recipe(['balcony'], 'tin', 0xDDBFB2, Red, 0xA9B7B9, 0xC9C4B5),
	recipe(['wide', 'two'], 'tin', 0xE9E4DA, Zinc, 0xCDD0CF, 0x8A9A94),
	recipe(['two', 'wide'], 'room', 0xB98D78, Red, 0xD8D2C0, 0xDCDEDB),
	recipe(['balcony', 'two'], 'tin', 0xC9B7A0, Blue, 0x7F9C8F, 0xDCDEDB, 'shutter_half'),
	recipe(['wide', 'wide'], 'tank', 0xCFD6D2, Green, 0xCDD0CF, 0xC9C4B5),
	recipe(['two', 'balcony'], 'room', 0xE9E4DA, Green, 0xA9B7B9, 0x8A9A94),
	recipe(['wide', 'balcony', 'wide'], 'tin', 0xD8C8AE, Zinc, 0xC4BCA8, 0xDCDEDB),
	recipe(['two', 'wide', 'two'], 'tank', 0xBFC1BE, Blue, 0xCDD0CF, 0x8A9A94),
	recipe(['balcony', 'wide', 'wide'], 'tin', 0xE9E4DA, Blue, 0xD8D2C0, 0xC9C4B5, 'shutter_half'),
	recipe(['two', 'balcony', 'two'], 'room', 0xDDBFB2, Red, 0xA9B7B9, 0xDCDEDB)
];

export const getHouseHeight = (house: HouseRecipe): number => HouseGroundFloor + house.floors.length * HouseUpperFloor;
