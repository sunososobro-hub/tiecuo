import React, {useContext} from "react";
import {useRecoilValue} from "recoil";
import styles from './DebugInfo.scss';
import {AtomsContext} from "~/app/ui/UI";

const DebugInfo: React.FC = () => {
	const atoms = useContext(AtomsContext);
	const fps = useRecoilValue(atoms.fps);
	const frameTime = useRecoilValue(atoms.frameTime);

	return (
		<div className={styles.debugInfo}>
			<div className={styles.debugInfo__item}>{Math.round(fps)} FPS</div>
			<div className={styles.debugInfo__item}>{frameTime.toFixed(1)} ms</div>
		</div>
	);
};

export default React.memo(DebugInfo);