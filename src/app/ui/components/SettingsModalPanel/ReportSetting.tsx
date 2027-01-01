import React, {useEffect, useRef} from "react";
import lossRecord from "~/app/lossRecord";
import timing from "~/app/three/timing";
import {createReportForm} from "~/app/reportForm";

const ButtonStyle = 'font:inherit;color:var(--ui-accent-text);background:var(--ui-accent);border:0;border-radius:var(--ui-radius);' +
	'padding:8px 24px;min-height:44px;cursor:pointer;';

/** "回報問題" in the settings (#826): the same form as on the page that says the picture is gone */
const ReportSetting: React.FC = () => {
	const box = useRef<HTMLDivElement>(null);

	useEffect(() => {
		box.current.replaceChildren(createReportForm(() => lossRecord.facts(), ButtonStyle, () => timing.text()));
	}, []);

	return <div ref={box} style={{display: 'flex', justifyContent: 'center', textAlign: 'center'}}/>;
};

export default React.memo(ReportSetting);
