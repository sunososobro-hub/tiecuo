import React, {useContext, useEffect, useRef, useState} from "react";
import styles from './NavPanel.scss';
import {ActionsContext} from "~/app/ui/UI";
import findLatLon from "~/app/ui/components/SearchPanel/findLatLon";
import searchPlaces, {Place} from "~/app/ui/components/SearchPanel/searchPlaces";
import Config from "~/app/Config";

// milliseconds before it says that the map is still on its way
const SlowAfter = 5000;

/** Coordinates or the name of a place, stand there (#542, #560). In the menu of the gear */
const GoToPlace: React.FC<{
	onArrive: () => void;
	/** On the way: what holds the game still lets go of it */
	onStart?: () => void;
	/** Not there after all */
	onFail?: () => void;
	/** Set to the way there, for the places offered beside this box (partmoor#152) */
	travelRef?: React.MutableRefObject<((lat: number, lon: number) => Promise<void>) | null>;
}> = ({onArrive, onStart, onFail, travelRef}) => {
	const actions = useContext(ActionsContext);
	const inputRef = useRef<HTMLInputElement>(null);
	const isShown = useRef(true);
	const [isGoing, setGoing] = useState(false);
	const [error, setError] = useState('');
	const [isSlow, setSlow] = useState(false);
	const [isSearching, setSearching] = useState(false);
	const [places, setPlaces] = useState<Place[]>([]);

	useEffect(() => {
		setSlow(false);

		if (!isGoing) {
			return undefined;
		}

		const timer = setTimeout(() => setSlow(true), SlowAfter);

		return () => clearTimeout(timer);
	}, [isGoing]);

	useEffect(() => {
		isShown.current = true;

		return () => {
			isShown.current = false;
		};
	}, []);

	const travel = async (lat: number, lon: number): Promise<void> => {
		setPlaces([]);
		setError('');
		setGoing(true);
		onStart?.();
		const problem = await actions.goToLatLon(lat, lon);

		// the menu may have been closed on the way
		if (!isShown.current) {
			return;
		}

		setGoing(false);

		if (problem) {
			setError(problem);
			onFail?.();
		} else {
			onArrive();
		}
	};

	if (travelRef) {
		travelRef.current = async (lat, lon): Promise<void> => {
			if (!isGoing && !isSearching) {
				await travel(lat, lon);
			}
		};
	}

	const go = async (): Promise<void> => {
		const text = inputRef.current.value.trim();
		const place = findLatLon(text);

		if (!text) {
			setError('打地名，或貼上座標');
			return;
		}

		// the keyboard of a phone goes away, and the keys walk again
		inputRef.current.blur();

		if (place) {
			await travel(...place);
			return;
		}

		if (!Config.NominatimEnabled) {
			setError('地名查詢暫停中，請貼座標，像 25.0330, 121.5654');
			return;
		}

		setPlaces([]);
		setError('');
		setSearching(true);
		let found: Place[] = null;

		try {
			found = await searchPlaces(text);
		} catch (e) {
			console.warn('The place cannot be looked up', e);
		}

		if (!isShown.current) {
			return;
		}

		setSearching(false);

		if (!found) {
			setError('現在查不到地名，等一下再試，或改貼座標');
		} else if (found.length === 0) {
			setError('找不到這個地方，換個名稱試試');
		} else if (found.length === 1) {
			await travel(found[0].lat, found[0].lon);
		} else {
			setPlaces(found);
		}
	};

	const isBusy = isGoing || isSearching;

	return (
		<form
			className={styles.goto}
			onSubmit={(e): void => {
				e.preventDefault();
				go();
			}}
		>
			<label htmlFor='go-to-place'>去哪裡</label>
			<div className={styles.goto__row}>
				<input
					id='go-to-place'
					ref={inputRef}
					type='text'
					autoComplete='off'
					enterKeyHint='go'
					placeholder='地名或座標'
					disabled={isBusy}
					// typing is not walking
					onKeyDown={(e): void => {
						e.stopPropagation();
						if (e.key === 'Escape') {
							inputRef.current.blur();
						}
					}}
				/>
				<button data-stat='goto-go' type='submit' disabled={isBusy}>{isGoing ? '過去中…' : isSearching ? '查詢中…' : '過去'}</button>
			</div>
			<div role='status' className={styles.goto__error}>{isGoing && isSlow ? '地圖還在載，請再等一下…' : error}</div>
			{places.length > 0 && <div className={styles.goto__places}>
				<small>地名資料 © OpenStreetMap</small>
				{places.map(({id, lat, lon, name}) => (
					<button data-stat='goto-place' key={id} type='button' onClick={(): void => {
						travel(lat, lon);
					}}>{name}</button>
				))}
			</div>}
		</form>
	);
};

export default GoToPlace;
