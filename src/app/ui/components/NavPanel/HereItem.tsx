import React, {useContext, useState} from "react";
import styles from './NavPanel.scss';
import {ActionsContext} from "~/app/ui/UI";
import {describeViewpoint, hereHash, streetViewUrl} from "~/lib/game/streetView";

/** Where one is, the real street there, and a link back (#577) */
const HereItem: React.FC<{onStreetView: () => void}> = ({onStreetView}) => {
	const actions = useContext(ActionsContext);
	// taken as the menu opens
	const [view] = useState(() => actions.getStreetViewpoint());
	const [note, setNote] = useState('');

	if (!view) {
		return null;
	}

	const copy = async (text: string): Promise<void> => {
		try {
			await navigator.clipboard.writeText(text);
			setNote('已複製');
		} catch (e) {
			// an in-app browser may refuse: shown to be copied by hand
			setNote(text);
		}
	};

	return (
		<>
			<div className={styles.here}>
				<span>{describeViewpoint(view)}</span>
				<button data-stat='here-copy' onClick={(): void => {
					copy(describeViewpoint(view));
				}}>複製</button>
			</div>
			<a data-stat='here-street-view' className={styles['pm-street']} href={streetViewUrl(view)} target='_blank' rel='noopener noreferrer' onClick={onStreetView}>看真的街景</a>
			<button data-stat='here-link' onClick={(): void => {
				copy(location.origin + location.pathname + location.search + hereHash(view));
			}}>複製這裡的連結</button>
			{note && <div
				role='status'
				className={styles.here__note}
				// under the last button: not seen in a short menu (#688)
				ref={(element): void => element?.scrollIntoView({block: 'nearest'})}
			>{note}</div>}
		</>
	);
};

export default HereItem;
