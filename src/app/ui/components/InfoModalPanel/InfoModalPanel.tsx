import React from "react";
import styles from './InfoModalPanel.scss';
import ModalPanel from "~/app/ui/components/ModalPanel";
import {IoLogoGithub} from "react-icons/io5";
import ModalCategoryContainer from "~/app/ui/components/ModalPanel/ModalCategoryContainer";
import ModalCategory from "~/app/ui/components/ModalPanel/ModalCategory";
import ModalPar from "~/app/ui/components/ModalPanel/ModalPar";
import ModalParAnchor from "~/app/ui/components/ModalPanel/ModalParAnchor";
import ModalButton from "~/app/ui/components/ModalButton";

const RepositoryURL = 'https://github.com/sunososobro-hub/tiecuo';
const OriginalURL = 'https://github.com/StrandedKitty/streets-gl';

const Key: React.FC<{text: string}> = ({text}) => {
	return <kbd className={styles.keyboardKey}>{text}</kbd>;
};

const KeysConfig: {keys: JSX.Element; desc: string}[] = [
	{
		keys: <><Key text='W'/> <Key text='A'/> <Key text='S'/> <Key text='D'/></>,
		desc: '往看的方向飛'
	}, {
		keys: <>點一下畫面，<Key text='Esc'/> 放開</>,
		desc: '用滑鼠轉頭'
	}, {
		keys: <><Key text='空白'/> <Key text='E'/> / <Key text='Q'/> <Key text='C'/></>,
		desc: '上升 / 下降'
	}, {
		keys: <>滾輪，<Key text='Shift'/> 加速 4 倍</>,
		desc: '調整速度'
	}, {
		keys: <><Key text='F'/> 或 <Key text='Tab'/></>,
		desc: '切換飛行 / 地圖模式'
	}, {
		keys: <>左鍵拖地面，右鍵轉，滾輪縮放</>,
		desc: '地圖模式'
	}, {
		keys: <><Key text='Ctrl'/> + <Key text='U'/></>,
		desc: '藏起所有按鈕'
	}
];

const InfoModalPanel: React.FC<{
	onClose: () => void;
}> = (
	{
		onClose
	}
) => {
	return <ModalPanel title={'說明'} onClose={onClose}>
		<ModalCategoryContainer>
			<ModalCategory>
				<ModalPar isSmall={true}>
					鐵皮末日 v{VERSION}
					{' '}
					<ModalParAnchor
						href={`${RepositoryURL}/commit/${COMMIT_SHA}`}
					>
						{COMMIT_SHA.slice(0, 7)}
					</ModalParAnchor>
					{' '}
					{COMMIT_BRANCH}
				</ModalPar>
				<ModalPar>
					<div className={styles.links}>
						<a
							className={styles.anchor}
							href={RepositoryURL}
							target={'_blank'}
						>
							<ModalButton
								text={'GitHub repository'}
								icon={<IoLogoGithub size={16}/>}
							/>
						</a>
						<a
							className={styles.anchor}
							href={OriginalURL}
							target={'_blank'}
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
			<ModalCategory label={'操作'}>
				<div className={styles.controls}>
					{
						KeysConfig.map(({keys, desc}, i) => (
							<div className={styles.controlsRow} key={i}>
								<div className={styles.controlsRow__desc}>{desc}</div>
								<div className={styles.controlsRow__keys}>{keys}</div>
							</div>
						))
					}
				</div>
			</ModalCategory>
		</ModalCategoryContainer>
	</ModalPanel>;
}

export default React.memo(InfoModalPanel);