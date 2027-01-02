import React, {useContext, useMemo, useRef, useState} from "react";
import ModalPanel from "~/app/ui/components/ModalPanel";
import styles from './SettingsModalPanel.scss';
import {useRecoilValue} from "recoil";
import {ActionsContext, AtomsContext} from "~/app/ui/UI";
import ModalCategory from "~/app/ui/components/ModalPanel/ModalCategory";
import ModalCategoryContainer from "~/app/ui/components/ModalPanel/ModalCategoryContainer";
import Endpoints from "~/app/ui/components/ModalPanel/Endpoints";
import SettingGroup, {SettingsGroupStructure} from "~/app/ui/components/SettingsModalPanel/SettingGroup";
import ModalButtonRow from "~/app/ui/components/ModalPanel/ModalButtonRow";
import SoundVolumes, {resetVolumes} from "~/app/ui/components/SettingsModalPanel/SoundVolumes";
import HelpSetting from "~/app/ui/components/SettingsModalPanel/HelpSetting";
import RideHelpSetting from "~/app/ui/components/SettingsModalPanel/RideHelpSetting";
import {setRideHelpChoice} from "~/app/rideHelpChoice";
import {setHelp} from "~/app/helpChoice";
import FireSetting from "~/app/ui/components/SettingsModalPanel/FireSetting";
import TurnSetting from "~/app/ui/components/SettingsModalPanel/TurnSetting";
import {setFireOnly} from "~/app/phoneChoice";
import sideways from "~/app/sideways";
import ReportSetting from "~/app/ui/components/SettingsModalPanel/ReportSetting";
import RadioSetting, {resetRadioVolume} from "~/app/ui/components/SettingsModalPanel/RadioSetting";
import {AiOutlinePlus, AiOutlineUndo} from "react-icons/ai";
import {Credits} from "~/app/ui/components/LegalAttributionPanel/LegalAttributionPanel";

import {isPaced} from "~/app/framePace";
import Menu from "~/app/menu/menuState";
import {isIslandShown} from "~/lib/scenery/island";
import GoogleMapLink from "~/app/ui/components/Minimap/GoogleMapLink";
import AboutNotes from "~/app/ui/components/AboutNotes/AboutNotes";

const SettingsModalPanel: React.FC<{
	onClose: () => void;
	/** Opened from the home page, where there is no pause menu and no 關於 */
	isHome?: boolean;
}> = ({onClose, isHome}) => {
	const atoms = useContext(AtomsContext);
	const actions = useContext(ActionsContext);
	const schema = useRecoilValue(atoms.settingsSchema);
	const endpoints = useRecoilValue(atoms.overpassEndpoints);
	const setEndpoints = actions.setOverpassEndpoints;
	const endpointsRef = useRef(null);
	// the sliders read their kept values again after a reset
	const [volumeResets, setVolumeResets] = useState(0);

	const categorizedGroups = useMemo(() => {
		const categories: Record<string, SettingsGroupStructure[]> = {};

		for (const [key, schemaEntry] of Object.entries(schema)) {
			// The map draws no text (#187), so its switch is not offered; the ground always has its heights (#539)
			if (schemaEntry.parent || key === 'labels' || key === 'terrainHeight') {
				continue;
			}

			// a computer draws as often as its screen (#1006)
			if (key === 'smooth' && !isPaced) {
				continue;
			}

			// its clock stands still, everywhere else there is another (#1194)
			if (key === 'sceneryHour' && !isIslandShown()) {
				continue;
			}

			// in the game the pause menu switches the picture quality (#1239)
			if (key === 'quality' && !isHome) {
				continue;
			}

			const category = schemaEntry.category;
			const children = Array.from(Object.entries(schema))
				.filter(([_, e]) => e.parent === key)
				.map(el => el[0]);

			const group: SettingsGroupStructure = {
				parent: key,
				children
			};

			if (!categories[category]) {
				categories[category] = [];
			}

			categories[category].push(group);
		}

		return categories;
	}, [schema, isHome]);

	return <ModalPanel title={'設定'} onClose={onClose}>
		<div className={styles.panelBodyContainer}>
			<ModalCategoryContainer>
				<ModalCategory label={'一般'}>
					{
						categorizedGroups.general.map(group => {
							return <SettingGroup key={group.parent} group={group}/>
						})
					}
					<HelpSetting key={`help${volumeResets}`}/>
					<RideHelpSetting key={`ride${volumeResets}`}/>
					<TurnSetting/>
					{sideways.fullscreenRefused && <p style={{margin: 0, fontSize: 12, lineHeight: 1.8}}>
						加入主畫面就沒有網址列
					</p>}
					<FireSetting key={`fire${volumeResets}`}/>
				</ModalCategory>
				<ModalCategory label={'聲音'}>
					<SoundVolumes key={volumeResets}/>
					<RadioSetting key={`radio${volumeResets}`}/>
				</ModalCategory>
				<ModalCategory label={'畫面'}>
					{
						categorizedGroups.graphics?.map(group => {
							return <SettingGroup key={group.parent} group={group}/>
						})
					}
				</ModalCategory>
				{/* on the home page one stands nowhere yet */}
				{(!isHome || Menu.paused) && Menu.mode !== 'guess' && <ModalCategory label={'真實世界'}>
					<GoogleMapLink className={styles.mapLink}/>
				</ModalCategory>}
				<ModalCategory label={'回報問題'}>
					<ReportSetting/>
				</ModalCategory>
				{/* the home page has no credit line of its own (#532) and no 關於: both are here. In the game they are in 關於 */}
				{isHome && <ModalCategory label={'關於'}>
					<p style={{margin: 0, fontSize: 12, lineHeight: 1.8}}><Credits/></p>
					<AboutNotes/>
				</ModalCategory>}
				<ModalButtonRow
					labels={['恢復預設值']}
					icons={[<AiOutlineUndo size={16} />]}
					onClicks={[
						(): void => {
							actions.resetSettings();
							resetVolumes();
							resetRadioVolume();
							setFireOnly(false);
							setHelp(null);
							setRideHelpChoice(null);
							setVolumeResets(volumeResets + 1);
						}
					]}
				/>
			</ModalCategoryContainer>
			{/*<ModalCategoryContainer>
				<ModalCategory label={'Overpass endpoints'}>
					<Endpoints
						ref={endpointsRef}
						endpoints={endpoints}
						setEndpoints={setEndpoints}
					/>
				</ModalCategory>
				<ModalButtonRow
					labels={['Add endpoint', 'Reset to defaults']}
					icons={[
						<AiOutlinePlus size={16} />,
						<AiOutlineUndo size={16} />
					]}
					onClicks={[
						(): void => endpointsRef.current.createNewEndpoint(),
						(): void => {
							endpointsRef.current.stopEditing();
							actions.resetOverpassEndpoints();
						}
					]}
				/>
			</ModalCategoryContainer>*/}
		</div>
	</ModalPanel>;
}

export default React.memo(SettingsModalPanel);
