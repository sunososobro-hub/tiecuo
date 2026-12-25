import React, {useContext, useEffect, useRef} from "react";
import '../../../../../partmoor/dash.js';
import Config from "~/app/Config";
import {ActionsContext} from "~/app/ui/UI";
import {
	arrow,
	distanceAndBearing,
	getCounts,
	nearest,
	overpassQuery,
	parsePlaces,
	Place,
	ResourceKinds
} from "~/lib/game/survival";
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
				...ResourceKinds.map(({kind, label}) => ({key: kind, label, value: '—'}))
			]
		});

		let places: Place[] = null;
		let failed = false;
		let askedAt: {lat: number; lon: number; time: number} = null;
		const abort = new AbortController();

		const load = async (lat: number, lon: number): Promise<void> => {
			askedAt = {lat, lon, time: Date.now()};

			try {
				const response = await fetch(Config.OverpassEndpoints[0].url, {
					method: 'POST',
					body: new URLSearchParams({data: overpassQuery(lat, lon, SearchRadius)}),
					signal: abort.signal
				});

				if (!response.ok) {
					throw new Error(`Overpass ${response.status}`);
				}

				places = parsePlaces(await response.json());
				failed = false;
			} catch (e) {
				failed = true;
				console.warn('No places with supplies', e);
			}
		};

		const update = (): void => {
			const {counts, sample} = getCounts();
			dash.set({...counts});
			dash.show('sample', sample);

			const view = actions.getViewpoint();

			for (const {kind} of ResourceKinds) {
				dash.show(kind, view !== null);
			}

			if (view === null) {
				return;
			}

			const {lat, lon, heading} = view;

			if (!askedAt || Date.now() - askedAt.time > MinRefetchInterval &&
				(failed || distanceAndBearing(askedAt.lat, askedAt.lon, lat, lon).distance > RefetchDistance)) {
				load(lat, lon);
			}

			for (const {kind} of ResourceKinds) {
				const found = places && nearest(places, kind, lat, lon);
				let text = failed ? '查不到' : '查詢中';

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
