import React, {useContext, useEffect, useState} from "react";
import {ActionsContext} from "~/app/ui/UI";
import type {DebugTools} from "~/app/systems/PeopleSystem";
import {ArmKinds, ArmLabels} from "~/lib/game/arms";
import {DebugDays} from "~/lib/game/debug";
import GroundPick from './GroundPick';
import styles from './DebugPanel.scss';

const RefreshInterval = 250;
const DayNames = ['一', '二', '三'];

/** The panel of ?debug (#338). Its title stays on the screen, so that a picture shows it is not a real game */
const DebugPanel: React.FC = () => {
	const actions = useContext(ActionsContext);
	const [isOpen, setIsOpen] = useState(false);
	const [state, setState] = useState<ReturnType<DebugTools['state']>>(null);

	const refresh = (): void => {
		const next = actions.getDebugTools()?.state() ?? null;
		setState(last => JSON.stringify(last) === JSON.stringify(next) ? last : next);
	};

	useEffect(() => {
		const timer = window.setInterval(refresh, RefreshInterval);
		return () => window.clearInterval(timer);
	}, []);

	const button = (label: string, run: (tools: DebugTools) => void, isOn: boolean = false, isOff: boolean = false): JSX.Element => (
		<button
			key={label}
			className={isOn ? styles.on : ''}
			aria-pressed={isOn}
			disabled={!state || isOff}
			onClick={(e): void => {
				// the keys of the game must not press it again
				e.currentTarget.blur();
				const tools = actions.getDebugTools();

				if (tools) {
					run(tools);
					refresh();
				}
			}}
		>
			{label}
		</button>
	);
	const {day = 0, night = false, immortal = false, held = null} = state ?? {};

	return <div className={styles.debug}>
		<button
			className={styles.title}
			aria-expanded={isOpen}
			onClick={(e): void => {
				e.currentTarget.blur();
				setIsOpen(!isOpen);
			}}
		>
			測試模式 {isOpen ? '▴' : '▾'}
		</button>
		{/* its button only with the panel open: closed it covered the walking buttons (#772) */}
		<GroundPick isShown={isOpen}/>
		{isOpen && <div className={styles.panel}>
			<div>
				{DebugDays.map(n => button(`第${DayNames[n - 1]}天`, tools => tools.setTime(n, n > 1 && night), day === n))}
				{button('白天', tools => tools.setTime(day, false), state && !night)}
				{button('晚上', tools => tools.setTime(day, true), night, day === 1)}
			</div>
			<div>{ArmKinds.map(kind => button(ArmLabels[kind], tools => tools.give(kind), held === kind))}</div>
			<div>
				{button('飽足滿', tools => tools.fill())}
				{button('體力滿', tools => tools.rest())}
				{button('傷口清掉', tools => tools.heal())}
				{button('不會死', tools => tools.setImmortal(!immortal), immortal)}
			</div>
			<div>
				{button('去派出所', tools => tools.goTo('police'))}
				{button('營區', tools => tools.goTo('military'))}
				{button('超商', tools => tools.goTo('convenience'))}
				{button('回家', tools => tools.goTo('home'))}
				{button('重機', tools => tools.drive('moto'))}
			</div>
			<div>
				{button('叫 5 隻殭屍', tools => tools.bringDead(5))}
				{button('清掉附近的', tools => tools.clearDead())}
				{button('重來', tools => tools.restart())}
			</div>
		</div>}
	</div>;
};

export default DebugPanel;
