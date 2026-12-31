import React, {useContext, useState} from "react";
import classes from './LoadingScreen.scss';
import {AtomsContext} from "~/app/ui/UI";
import {useRecoilValue} from "recoil";
import Menu from "~/app/menu/menuState";
import {getCoverName} from '~/app/title';

const IssuesURL = 'https://github.com/sunososobro-hub/tiecuo/issues';

const LoadingScreen: React.FC = () => {
	const atoms = useContext(AtomsContext);
	const loadingProgress = useRecoilValue(atoms.resourcesLoadingProgress);
	const [showSelf, setShowSelf] = useState<boolean>(true);

	// the home page shows the progress itself
	if (!showSelf || Menu.open) {
		return null;
	}

	let containerClassNames = classes.loadingScreenOuter;

	if (loadingProgress >= 1) {
		containerClassNames += ' ' + classes['loadingScreenOuter--hidden'];
	}

	return <div
		className={containerClassNames}
		onTransitionEnd={(): void => setShowSelf(false)}
	>
		<div className={classes.loadingScreen}>
			<div className={classes.loadingScreen__title}>{getCoverName()}</div>
			<div className={classes.loadingScreen__progressBar}>
				<div className={classes.loadingScreen__progressBar__inner} style={{width: `${loadingProgress * 100}%`}}/>
			</div>
			<div className={classes.loadingScreen__filePath}>先進場，細節邊看邊補</div>
			<div className={classes.loadingScreen__info}>
				<a href={IssuesURL} target={'_blank'}>
					回報問題
				</a>
			</div>
		</div>
	</div>;
}

export default React.memo(LoadingScreen);