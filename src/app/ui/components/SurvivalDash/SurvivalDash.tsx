import React, {useContext, useEffect, useRef} from "react";
import '../../../../../partmoor/dash.js';
import Config from "~/app/Config";
import {ActionsContext} from "~/app/ui/UI";
import {
	arrow,
	distanceAndBearing,
	fetchPlaces,
	getCounts,
	nearest,
	overpassQuery,
	Place,
	ResourceKinds
} from "~/lib/game/survival";
import {formatArms, formatFood, gameSupplies, getTaiwanSupplies} from "~/lib/game/supplies";
import styles from './SurvivalDash.scss';

/** Places are asked for this far around the player, and again after going `RefetchDistance` from there */
const SearchRadius = 1500;
const RefetchDistance = 500;
const MinRefetchInterval = 30000;

/** People and supplies around the player, in the top left corner */
const SurvivalDash: React.FC = () => {
	const actions = useContext(ActionsContext);
	const container = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const dash = Partmoor.createDash({
			parent: container.current,
			x: 16,
			y: 76,
			className: styles.dash,
			items: [
				{key: 'title', value: '附近這一區'},
				{key: 'alive', label: '活人', value: 0},
				{key: 'infected', label: '感染', value: 0},
				{key: 'zombie', label: '殭屍', value: 0},
				{key: 'sample', value: '人數是示範值'},
				// two short lines, no more: the buttons sit right under this panel and the small map to its right
				{key: 'stock', value: ''},
				{key: 'arms', value: ''},
				...ResourceKinds.map(({kind, label}) => ({key: kind, label, value: '—'})),
				{key: 'noPlaces', value: '', hidden: true}
			]
		});

		// folded to its title until touched (SurvivalDash.scss)
		const toggle = (): void => {
			document.body.classList.toggle('dash-open');
		};
		container.current.querySelector('[data-key="title"]').addEventListener('click', toggle);

		let places: Place[] = null;
		let failed: string = null;
		let loading = false;
		let askedAt: {lat: number; lon: number; time: number} = null;
		const abort = new AbortController();

		const load = async (lat: number, lon: number): Promise<void> => {
			askedAt = {lat, lon, time: Date.now()};
			loading = true;

			try {
				const urls = Config.OverpassEndpoints.filter(endpoint => endpoint.isEnabled).map(endpoint => endpoint.url);
				places = await fetchPlaces(urls, overpassQuery(lat, lon, SearchRadius), abort.signal);
				failed = null;
			} catch (e) {
				failed = (e as Error).message;
			}

			loading = false;
		};

		const update = (): void => {
			const {counts, sample} = getCounts();
			dash.set({...counts});
			dash.show('sample', sample);
			const supplies = getTaiwanSupplies(gameSupplies);
			dash.set({stock: `全台食物${formatFood(supplies)}`, arms: formatArms(supplies)});

			const view = actions.getViewpoint();

			// no answer at all: one line that says why, not three that say the same (#180)
			const noPlaces = !places && failed !== null;

			for (const {kind} of ResourceKinds) {
				dash.show(kind, view !== null && !noPlaces);
			}

			dash.show('noPlaces', view !== null && noPlaces);

			if (view === null) {
				return;
			}

			const {lat, lon, heading} = view;

			if (!askedAt || !loading && Date.now() - askedAt.time > MinRefetchInterval &&
				(failed || distanceAndBearing(askedAt.lat, askedAt.lon, lat, lon).distance > RefetchDistance)) {
				load(lat, lon);
			}

			// a failed question says so, with why: not the same as nothing around
			if (noPlaces) {
				dash.set({noPlaces: `店家查不到（${/^\d+$/.test(failed) ? `伺服器 ${failed}` : failed}）`});
				return;
			}

			for (const {kind} of ResourceKinds) {
				const found = places && nearest(places, kind, lat, lon);
				let text = '查詢中';

				if (places) {
					text = found
						? `${arrow(found.bearing, heading)} ${Math.round(found.distance / 10) * 10} m`
						: '附近沒有';
				}

				dash.set({[kind]: text});
			}
		};

		update();
		const timer = window.setInterval(update, 250);

		return () => {
			window.clearInterval(timer);
			abort.abort();
			dash.destroy();
		};
	}, []);

	return <div ref={container}/>;
}

export default SurvivalDash;
