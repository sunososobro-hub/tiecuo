import React, {useState} from "react";
import '../../../../../../partmoor/share.js';
import classes from './Menu.scss';
import sideways from "~/app/sideways/sideways";

const Key = 'tiecuo-computer-hint';

/** Said once: copying the address or having played is enough (#574) */
export function dropComputerHint(): void {
	try {
		localStorage.setItem(Key, '1');
	} catch (e) {
		// not kept here: it is said again next time
	}
}

const isDropped = (): boolean => {
	try {
		return localStorage.getItem(Key) !== null;
	} catch (e) {
		return false;
	}
};

/** One small line for phones under the entries of the home page. In nobody's way */
const ComputerHint: React.FC = () => {
	const [isShown] = useState(() => sideways.isPhone && !isDropped());
	const [note, setNote] = useState('複製網址');

	if (!isShown) {
		return null;
	}

	return <div className={classes.computerHint}>
		<span>用電腦玩，畫面和操作更好</span>
		<button onClick={async (): Promise<void> => {
			const isCopied = await Partmoor.copyText(location.origin);
			setNote(isCopied ? '已複製' : location.host);

			if (isCopied) {
				dropComputerHint();
			}
		}}>{note}</button>
	</div>;
};

export default ComputerHint;
