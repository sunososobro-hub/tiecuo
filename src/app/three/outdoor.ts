import '../../../partmoor/outdoor.js';

export type Outdoor = Pick<typeof Partmoor, 'OUTDOOR_KEYS' | 'createOutdoorLight'>;

/** The map's bootstrap has already selected one complete release, including outdoor. */
export default async function loadOutdoor(): Promise<Outdoor> {
	const {createOutdoorLight, OUTDOOR_KEYS} = Partmoor;
	return {createOutdoorLight, OUTDOOR_KEYS};
}
