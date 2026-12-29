import React, {useContext, useEffect, useState} from "react";
import styles from './FlightPanel.scss';
import {ActionsContext, AtomsContext} from "~/app/ui/UI";
import {useRecoilValue} from "recoil";
import devTools from "~/app/ui/devTools";
import {isHudHidden} from "~/app/firstVersion";
import FoldingHint from "./FoldingHint";
import {IoAirplane, IoCamera} from "react-icons/io5";
import {pressed} from '~/app/playStats';

const SpeedPresets: number[] = [10, 40, 120, 400, 1200];

const VerticalButton: React.FC<{text: string; label: string; direction: number}> = ({text, label, direction}) => {
	const actions = useContext(ActionsContext);
	const stop = (): void => actions.setFlightVerticalInput(0);

	return <button data-stat={'flight-' + (direction > 0 ? 'up' : 'down')}
		className={styles.button + ' ' + styles['button--touch']}
		aria-label={label}
		onPointerDown={(e): void => {
			e.currentTarget.setPointerCapture(e.pointerId);
			pressed(direction > 0 ? 'flight-up' : 'flight-down');
			actions.setFlightVerticalInput(direction);
		}}
		onPointerUp={stop}
		onPointerCancel={stop}
		onContextMenu={(e): void => e.preventDefault()}
	>{text}</button>;
};

/** Phones have no key to hold: one tap crouches, the next stands up. Only there while walking */
const CrouchButton: React.FC = () => {
	const actions = useContext(ActionsContext);
	const [isCrouching, setCrouching] = useState(false);

	return <button data-stat='crouch'
		className={styles.button + ' ' + styles.touchOnly}
		data-crouch
		aria-pressed={isCrouching}
		onClick={(): void => {
			actions.setCrouchToggled(!isCrouching);
			setCrouching(!isCrouching);
		}}
	>{isCrouching ? '站起來' : '蹲下'}</button>;
};

const FlightPanel: React.FC = () => {
	const atoms = useContext(AtomsContext);
	const actions = useContext(ActionsContext);
	const isFlying = useRecoilValue(atoms.isFlying);
	const speed = useRecoilValue(atoms.flightSpeed);
	const walkState = useRecoilValue(atoms.walkState);

	// On a phone held upright the screen is tidied while walking (#115): the other panels look for these classes
	useEffect(() => {
		document.body.classList.toggle('walking', walkState === 'walking');

		if (walkState !== 'walking') {
			document.body.classList.remove('dash-open');
		}
	}, [walkState]);

	const nextSpeed = (): void => {
		actions.setFlightSpeed(SpeedPresets.find(preset => preset > speed + 1) ?? SpeedPresets[0]);
	};

	// the first version: a phone has its own buttons (PhoneHudSystem.ts), crouching among them
	if (isHudHidden) {
		return null;
	}

	return <>
		<div className={styles.flightPanel}>
			{devTools && isFlying && walkState === 'off' && <button className={styles.button} onClick={nextSpeed}>速度 {speed}</button>}
			{/* one button for the map mode and the little person (#180): in the air it opens the map, where a click stands you on the spot (#63) */}
			<button data-stat='flight-mode' className={styles.button} onClick={(): void => {
				if (isFlying && walkState !== 'off') {
					actions.toggleWalk();
				} else {
					actions.toggleFlight();
				}
			}}>
				{isFlying && walkState === 'off' ? '🧍 小黃人' : walkState === 'placing' ? '收起小黃人' : <>
					<IoAirplane className={styles.deskOnly}/>回飛行
					{walkState === 'walking' && <kbd className={styles.deskOnly}>F</kbd>}
				</>}
			</button>
			{walkState === 'walking' && <CrouchButton/>}
			{walkState === 'walking' && <button data-stat='view'
				className={styles.button}
				onClick={(e): void => {
					// Keep the keys for walking: a focused button would take Space and Enter
					e.currentTarget.blur();
					actions.toggleThirdPerson();
				}}
			>
				<IoCamera className={styles.deskOnly}/>換視角<kbd className={styles.deskOnly}>V</kbd>
			</button>}
			<FoldingHint key={`${walkState}-${isFlying}`} text={
				walkState === 'placing' ? '點地面，就站到那裡' :
				walkState === 'landing' ? '載入中，馬上落地…' :
				walkState === 'walking' ? '點畫面用滑鼠轉頭，WASD 走，Shift 跑，左鍵射，右鍵瞄準，R 換彈，E 開門上下車，按住 C 蹲，V 換視角' :
				isFlying ?
					'點畫面用滑鼠轉頭，WASD 飛，空白上升，Q 下降，滾輪調速度，Shift 加速' :
					'點地面站過去；左鍵拖地面，右鍵轉，滾輪縮放'
			}/>
			<div className={styles.touchHint + (walkState === 'walking' ? ' ' + styles['touchHint--fade'] : '')}>
				{
					!isFlying ? '點地面，就站到那裡' :
					walkState === 'placing' ? '點地面，就站到那裡' :
					walkState === 'landing' ? '載入中，馬上落地…' :
					walkState === 'walking' ? '左半邊拖＝走（推遠＝跑），右半邊拖＝轉頭' :
					'左半邊拖＝飛，右半邊拖＝轉頭'
				}
			</div>
		</div>
		{
			isFlying && walkState !== 'walking' && walkState !== 'landing' && <div className={styles.vertical}>
				<VerticalButton text='升' label='上升' direction={1}/>
				<VerticalButton text='降' label='下降' direction={-1}/>
			</div>
		}
	</>;
};

export default React.memo(FlightPanel);
