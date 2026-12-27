import React, {useContext, useEffect, useRef, useState} from "react";
import styles from './NavPanel.scss';
import {ActionsContext} from "~/app/ui/UI";
import findLatLon from "~/app/ui/components/SearchPanel/findLatLon";

// milliseconds before it says that the map is still on its way
const SlowAfter = 5000;

/** Paste coordinates, stand there (#542). First in the menu, at the top of the screen, so that no phone keyboard covers it */
const GoToPlace: React.FC<{onArrive: () => void}> = ({onArrive}) => {
	const actions = useContext(ActionsContext);
	const inputRef = useRef<HTMLInputElement>(null);
	const isShown = useRef(true);
	const [isGoing, setGoing] = useState(false);
	const [error, setError] = useState('');
	const [isSlow, setSlow] = useState(false);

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

	const go = async (): Promise<void> => {
		const place = findLatLon(inputRef.current.value);

		if (!place) {
			setError('看不懂這個座標，要像 25.0330, 121.5654');
			return;
		}

		// the keyboard of a phone goes away, and the keys walk again
		inputRef.current.blur();
		setError('');
		setGoing(true);
		const problem = await actions.goToLatLon(...place);

		// the menu may have been closed on the way
		if (!isShown.current) {
			return;
		}

		setGoing(false);

		if (problem) {
			setError(problem);
		} else {
			onArrive();
		}
	};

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
					placeholder='貼上座標'
					disabled={isGoing}
					// typing is not walking
					onKeyDown={(e): void => {
						e.stopPropagation();
						if (e.key === 'Escape') {
							inputRef.current.blur();
						}
					}}
				/>
				<button type='submit' disabled={isGoing}>{isGoing ? '過去中…' : '過去'}</button>
			</div>
			<div role='status' className={styles.goto__error}>{isGoing && isSlow ? '地圖還在載，請再等一下…' : error}</div>
		</form>
	);
};

export default GoToPlace;
