import '../../../partmoor/loader.js';

/** The version of `outdoor` when nobody says another one: the one partmoor/outdoor.js is a copy of (partmoor/VERSION) */
export const OutdoorPin = '43c889447f9414410fc4d5ff2265a2de1d555753';

export type Outdoor = Pick<typeof Partmoor, 'OUTDOOR_KEYS' | 'createOutdoorLight'>;

/**
 * partmoor's `outdoor`, from the CDN in the version its versions.json names for this game (line `tiecuo`, else `default`):
 * a newer or an older one needs no deploy. Without that, `OutdoorPin`; without the CDN, the copy that comes with the site.
 */
export default async function loadOutdoor(): Promise<Outdoor> {
	const {createOutdoorLight, OUTDOOR_KEYS} = await loadPartmoor('tiecuo', {
		parts: ['outdoor'],
		// the other parts are bundled and have to stay
		keep: true,
		pin: OutdoorPin,
		local: './partmoor/'
	});

	return {createOutdoorLight, OUTDOOR_KEYS};
}
