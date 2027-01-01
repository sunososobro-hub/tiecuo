import React, {useContext, useEffect, useRef, useState} from "react";
import {ActionsContext} from "~/app/ui/UI";
import type {GroundInfo} from "~/app/three/ThreeRenderSystem";
import styles from './DebugPanel.scss';

const Choices = {object: '這個物件自己指定的（config）', surface: 'surface 標籤', default: '共用的預設'};

/** How far a finger or the mouse may move and still be a click. Pixels */
const Slop = 8;

/**
 * ?debug (#458): click or tap the ground to see its material, and all ground of it lights up in pink. Off until asked for (#1207): on from the
 * start, any tap while testing left the roads pink, which looked like a missing picture
 */
const GroundPick: React.FC<{isShown: boolean}> = ({isShown}) => {
	const actions = useContext(ActionsContext);
	const [info, setInfo] = useState<GroundInfo>(null);
	const [isOn, setIsOn] = useState(false);
	const press = useRef<{id: number; x: number; y: number}>(null);

	useEffect(() => {
		const down = (e: PointerEvent): void => {
			const onMap = e.target instanceof HTMLCanvasElement && e.button === 0 && !document.pointerLockElement;

			// A second finger makes it a gesture
			press.current = onMap && !press.current ? {id: e.pointerId, x: e.clientX, y: e.clientY} : null;
		};
		const up = (e: PointerEvent): void => {
			const start = press.current;
			press.current = null;

			if (!start || start.id !== e.pointerId || Math.hypot(e.clientX - start.x, e.clientY - start.y) > Slop) {
				return;
			}

			if (actions.isGroundPicking()) {
				const found = actions.pickGround(e.clientX, e.clientY);

				if (found) {
					setInfo(found);
				}
			}
		};
		const cancel = (): void => {
			press.current = null;
		};

		window.addEventListener('pointerdown', down, true);
		window.addEventListener('pointerup', up, true);
		window.addEventListener('pointercancel', cancel, true);

		return () => {
			window.removeEventListener('pointerdown', down, true);
			window.removeEventListener('pointerup', up, true);
			window.removeEventListener('pointercancel', cancel, true);
		};
	}, []);

	const close = (): void => {
		setInfo(null);
		actions.clearGroundPick();
	};

	return <>
		{isShown && <button
				className={isOn ? styles.on : ''}
				aria-pressed={isOn}
				onClick={(e): void => {
					e.currentTarget.blur();
					actions.setGroundPicking(!isOn);
					setIsOn(!isOn);
					close();
				}}
			>
				點地面看材質：{isOn ? '開' : '關'}
			</button>}
		{info && <div className={styles.pick} role="status">
			<button onClick={close} aria-label="關閉">✕</button>
			<strong>{info.name}</strong>
			<p>OSM 物件：{info.source.object ?? '沒有（遊戲自己鋪的）'}</p>
			<p>怎麼選的：{Choices[info.source.choice]}</p>
			<p>用在：{info.places.join('、')}</p>
			{info.textures.length === 0 && <p>沒有貼圖檔</p>}
			<ul>
				{info.textures.map(({texture, file, others}) => <li key={texture}>
					{file.replace('base/textures/', '')}
					{others.length > 0 && <span>也用在：{others.join('、')}</span>}
				</li>)}
			</ul>
		</div>}
	</>;
};

export default GroundPick;
