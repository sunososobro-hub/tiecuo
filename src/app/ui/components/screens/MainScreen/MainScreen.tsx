import React, {useCallback, useContext, useEffect, useState} from "react";
import LegalAttributionPanel from "~/app/ui/components/LegalAttributionPanel";
import {useRecoilValue} from "recoil";
import DebugInfo from "~/app/ui/components/DebugInfo";
import {ActionsContext, AtomsContext} from "~/app/ui/UI";
import RenderGraphViewer from "~/app/ui/components/RenderGraphViewer";
import SearchPanel from "~/app/ui/components/SearchPanel";
import TimePanel from "~/app/ui/components/TimePanel";
import NavPanel from "~/app/ui/components/NavPanel";
import InfoModalPanel from "~/app/ui/components/InfoModalPanel";
import RecordsModalPanel from "~/app/ui/components/RecordsModalPanel";
import SettingsModalPanel from "~/app/ui/components/SettingsModalPanel";
import styles from './MainScreen.scss';
import SavedPlacesModalPanel from "~/app/ui/components/SavedPlacesModalPanel";
import FlightPanel from "~/app/ui/components/FlightPanel";
import DataTimestamp from "~/app/ui/components/DataTimestamp";
import SurvivalDash from "~/app/ui/components/SurvivalDash";
import Minimap from "~/app/ui/components/Minimap";
import ShotReport from "~/app/ui/components/ShotReport";
import devTools from "~/app/ui/devTools";
import DebugPanel from "~/app/ui/components/DebugPanel";
import {isDebugMode} from "~/app/debug";
import {isHudHidden} from "~/app/firstVersion";

const MainScreen: React.FC = () => {
	const atoms = useContext(AtomsContext);
	const actions = useContext(ActionsContext);

	const [isRenderGraphVisible, setIsRenderGraphVisible] = useState<boolean>(false);
	const loadingProgress = useRecoilValue(atoms.resourcesLoadingProgress);
	const [activeModalWindow, setActiveModalWindow] = useState<string>('');
	const [isUIVisible, setIsUIVisible] = useState<boolean>(true);

	const showRenderGraph = useCallback((): void => setIsRenderGraphVisible(true), []);
	const hideRenderGraph = useCallback((): void => setIsRenderGraphVisible(false), []);

	const closeModal = useCallback((): void => setActiveModalWindow(''), []);

	useEffect(() => {
		const handler = (e: KeyboardEvent): void => {
			if (e.code === 'KeyU' && (e.ctrlKey || e.metaKey)) {
				e.preventDefault();
				setIsUIVisible(!isUIVisible);
			}

			if (e.code === 'Escape') {
				closeModal();
			}
		}

		window.addEventListener('keydown', handler);
		return () => {
			window.removeEventListener('keydown', handler)
		};
	}, [isUIVisible]);

	let containerClassNames = styles.mainScreen;

	if (!isUIVisible || loadingProgress < 1.) {
		containerClassNames += ' ' + styles['mainScreen--hidden'];
	}

	return (
		<div className={containerClassNames}>
			{!isHudHidden && <SearchPanel/>}
			<NavPanel
				setActiveModalWindow={setActiveModalWindow}
				activeModalWindow={activeModalWindow}
			/>
			{
				activeModalWindow === 'info' && <InfoModalPanel onClose={closeModal}/>
			}
			{
				activeModalWindow === 'settings' && <SettingsModalPanel onClose={closeModal}/>
			}
			{
				activeModalWindow === 'records' && <RecordsModalPanel onClose={closeModal}/>
			}
			{
				activeModalWindow === 'savedPlaces' && <SavedPlacesModalPanel onClose={closeModal}/>
			}
			{devTools && <DebugInfo showRenderGraph={showRenderGraph}/>}
			{devTools && <DataTimestamp/>}
			{devTools && <TimePanel/>}
			<LegalAttributionPanel/>
			<FlightPanel/>
			{!isHudHidden && <SurvivalDash/>}
			{isDebugMode && <DebugPanel/>}
			{/* it puts itself away: the first version has no small map but while playing the first of the dead (#807) */}
			<Minimap/>
			<ShotReport/>
			{
				isRenderGraphVisible && (
					<RenderGraphViewer
						update={actions.updateRenderGraph}
						close={hideRenderGraph}
					/>
				)
			}
		</div>
	);
}

export default MainScreen;
