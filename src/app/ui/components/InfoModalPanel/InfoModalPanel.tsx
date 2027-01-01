import React from "react";
import styles from './InfoModalPanel.scss';
import ModalPanel from "~/app/ui/components/ModalPanel";
import {IoLogoGithub} from "react-icons/io5";
import ModalCategoryContainer from "~/app/ui/components/ModalPanel/ModalCategoryContainer";
import ModalCategory from "~/app/ui/components/ModalPanel/ModalCategory";
import ModalPar from "~/app/ui/components/ModalPanel/ModalPar";
import ModalParAnchor from "~/app/ui/components/ModalPanel/ModalParAnchor";
import ModalButton from "~/app/ui/components/ModalButton";
import VersionTree from "./VersionTree";
import {Credits} from "~/app/ui/components/LegalAttributionPanel/LegalAttributionPanel";
import {canFly} from "~/app/firstVersion";
import Menu from "~/app/menu/menuState";
import {GameName} from '~/app/title';

const RepositoryURL = 'https://github.com/sunososobro-hub/tiecuo';
const OriginalURL = 'https://github.com/StrandedKitty/streets-gl';

const Key: React.FC<{text: string}> = ({text}) => {
	return <kbd className={styles.keyboardKey}>{text}</kbd>;
};

const FlightKeys: {keys: JSX.Element; desc: string}[] = [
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

const walkKeys = (survival: boolean): typeof FlightKeys => [
	{
		keys: <><Key text='W'/> <Key text='A'/> <Key text='S'/> <Key text='D'/>，<Key text='Shift'/></>,
		desc: '走路 / 跑'
	}, {
		keys: <>點一下畫面，<Key text='Esc'/> 放開</>,
		desc: '用滑鼠轉頭'
	}, {
		keys: <><Key text='C'/> / <Key text='V'/></>,
		desc: '蹲下 / 換視角'
	}, {
		keys: <Key text='E'/>,
		desc: survival ? '開門 / 上下車' : '開門'
	}, survival ? {
		keys: <>左鍵 / 右鍵 / <Key text='R'/></>,
		desc: '射 / 瞄準 / 換彈'
	} : {
		keys: <>左鍵</>,
		desc: '咬'
	}
];

const InfoModalPanel: React.FC<{
	onClose: () => void;
}> = (
	{
		onClose
	}
) => {
	// by the game being played
	const keys = canFly ? FlightKeys : walkKeys(Menu.mode === 'zombie');

	return <ModalPanel title={'說明'} onClose={onClose}>
		<ModalCategoryContainer>
			<ModalCategory>
				<ModalPar isSmall={true}>{GameName}　更新日期 {BUILD_DATE.slice(0, 10)}</ModalPar>
				<VersionTree repositoryURL={RepositoryURL}/>
				<ModalPar>
					<div className={styles.links}>
						<a
							className={styles.anchor}
							href={RepositoryURL}
							target={'_blank'}
							rel={'noopener noreferrer'}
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
			<ModalCategory label={'操作'}>
				<div className={styles.controls}>
					{
						keys.map(({keys, desc}, i) => (
							<div className={styles.controlsRow} key={i}>
								<div className={styles.controlsRow__desc}>{desc}</div>
								<div className={styles.controlsRow__keys}>{keys}</div>
							</div>
						))
					}
				</div>
			</ModalCategory>
		</ModalCategoryContainer>
		<ModalCategoryContainer>
			<ModalCategory label={'地圖資料'}>
				<ModalPar><Credits/></ModalPar>
			</ModalCategory>
		</ModalCategoryContainer>
	</ModalPanel>;
}

export default React.memo(InfoModalPanel);