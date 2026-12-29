import React, {useState} from "react";
import {getHelp, HelpLimits, setHelp} from "~/app/helpChoice";
import {Help, isUsualHelp} from "~/lib/game/help";
import Setting from "./Setting";
import styles from "./Setting.scss";
import radioStyles from "./RadioSetting.scss";

const Rows: [keyof Help, string, string][] = [['percent', '同伴幫忙程度', '%'], ['leaveMe', '最後留給我幾人', ' 人']];

/** How much the others of the dead help while playing one of them (#878) */
const HelpSetting: React.FC = () => {
	const [help, setValues] = useState(getHelp);

	return <>
		{Rows.map(([key, name, unit]) => <Setting key={key} name={name}>
			<div className={styles.range}>
				<div className={styles.range__value}>{help[key]}{unit}</div>
				<input
					className={styles.range__input}
					type={'range'}
					min={HelpLimits[key].least}
					max={HelpLimits[key].most}
					step={HelpLimits[key].step}
					value={help[key]}
					aria-label={name}
					onChange={(e): void => {
						setHelp({[key]: Number(e.target.value)});
						setValues(getHelp());
					}}
				/>
			</div>
		</Setting>)}
		<div className={radioStyles.note}>
			{isUsualHelp(help) ? `當殭屍：幫忙 ${help.percent}% 大約是十口有九口讓同伴咬。改過的局不列入排行榜。` : '已改過：這樣玩的局不列入排行榜。'}
		</div>
	</>;
}

export default React.memo(HelpSetting);
