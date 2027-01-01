import React from "react";
import styles from './InfoModalPanel.scss';
import ModalPanel from "~/app/ui/components/ModalPanel";
import {IoLogoGithub} from "react-icons/io5";
import ModalCategoryContainer from "~/app/ui/components/ModalPanel/ModalCategoryContainer";
import ModalCategory from "~/app/ui/components/ModalPanel/ModalCategory";
import ModalPar from "~/app/ui/components/ModalPanel/ModalPar";
import ModalButton from "~/app/ui/components/ModalButton";
import VersionTree from "./VersionTree";
import {Credits} from "~/app/ui/components/LegalAttributionPanel/LegalAttributionPanel";
import AboutNotes from "~/app/ui/components/AboutNotes/AboutNotes";
import {GameName} from '~/app/title';

const OriginalURL = 'https://github.com/StrandedKitty/streets-gl';

const InfoModalPanel: React.FC<{
	onClose: () => void;
}> = (
	{
		onClose
	}
) => {
	return <ModalPanel title={'關於'} onClose={onClose}>
		<ModalCategoryContainer>
			<ModalCategory>
				<ModalPar isSmall={true}>{GameName}　更新日期 {BUILD_DATE.slice(0, 10)}</ModalPar>
				<VersionTree/>
				<ModalPar>
					<div className={styles.links}>
						<a
							className={styles.anchor}
							href={OriginalURL}
							target={'_blank'}
							rel={'noopener noreferrer'}
						>
							<ModalButton
								text={'Based on Streets GL (MIT)'}
								icon={<IoLogoGithub size={16}/>}
							/>
						</a>
					</div>
				</ModalPar>
			</ModalCategory>
		</ModalCategoryContainer>
		<ModalCategoryContainer>
			<ModalCategory label={'玩法'}>
				<ModalPar>你是第一個殭屍。把附近的活人都咬成同伴就贏；他們會逃、會躲，跑得比你快。</ModalPar>
			</ModalCategory>
		</ModalCategoryContainer>
		<ModalCategoryContainer>
			<ModalCategory label={'地圖資料'}>
				<ModalPar><Credits/></ModalPar>
			</ModalCategory>
		</ModalCategoryContainer>
		<ModalCategoryContainer>
			<ModalCategory>
				<AboutNotes/>
			</ModalCategory>
		</ModalCategoryContainer>
	</ModalPanel>;
}

export default React.memo(InfoModalPanel);