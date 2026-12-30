import React, {useEffect, useState} from "react";
import classes from './Menu.scss';
import {cleanCode} from '../../../../../../partmoor/net/room.js';
import session from "~/app/duel/session";
import sideways from "~/app/sideways/sideways";
import {isAppBrowser} from "~/app/playStats";
import {describeClosed, Role} from "../../../../../lib/game/duel";

/** The code of an invitation in the address, '' without one */
export const invitedTo = (search: string): string => cleanCode(new URLSearchParams(search).get('room') ?? '');

/** Two players (#890): open a room as one side, or come in with a code. The round starts by itself when both are in */
const DuelPanel: React.FC<{onClose: () => void; onAlone: () => void}> = ({onClose, onAlone}) => {
	const [, redraw] = useState(0);
	const [typed, setTyped] = useState(() => invitedTo(location.search));
	const [note, setNote] = useState('');
	const {state, code, why} = session;

	useEffect(() => session.listen(() => redraw(n => n + 1)), []);

	const close = (): void => {
		session.leave();
		onClose();
	};
	const open = (role: Role): void => {
		// the browser allows it only during a tap
		sideways.start();
		setNote('');
		session.open(role);
	};
	const join = (): void => {
		const wanted = cleanCode(typed);

		if (!wanted) {
			setNote('房號是 5 個英文字母或數字');
			return;
		}

		sideways.start();
		setNote('');
		session.join(wanted);
	};
	const copy = async (room: string, done: string): Promise<void> => {
		const link = `${location.origin}${location.pathname}${room ? `?room=${room}` : '?duel'}`;
		setNote(await Partmoor.copyText(link) ? done : link);
	};
	const invite = (): Promise<void> => copy(code, '複製好了，貼給朋友');
	// a browser inside another app (Threads, LINE ...): may not be able to play (#960)
	const inApp = isAppBrowser(navigator.userAgent);
	const isHost = session.room?.isHost;
	const isDown = state === 'waiting' && session.room?.online === false;
	const isHostAway = state === 'waiting' && !isHost && session.isOtherThere !== true;

	return <div className={classes.confirm} role={'dialog'} aria-modal={true} aria-label={'雙人連線'}>
		{state === 'off' ? <div className={classes.duel}>
			<p>測試中，可能會斷線。一人當殭屍、一人當倖存者。</p>
			{inApp && <>
				<p>現在是 App 裡的瀏覽器，可能玩不了。建議從右上角選單改用 Safari 或 Chrome 開。</p>
				<button onClick={(): Promise<void> => copy(cleanCode(typed), '複製好了，貼到 Safari 或 Chrome')}>複製網址</button>
			</>}
			{why && <p role={'alert'}>{describeClosed(why)}。{why === 'none' && '請開房的人回到遊戲畫面，再按一次加入。'}</p>}
			<div>
				<button className={classes.pick} onClick={(): void => open('zombie')}>開房當殭屍</button>
				<button className={classes.pick} onClick={(): void => open('survivor')}>開房當倖存者</button>
			</div>
			<form onSubmit={(e): void => {
				e.preventDefault();
				join();
			}}>
				<input
					value={typed} onChange={(e): void => setTyped(e.target.value.toUpperCase())} maxLength={12}
					placeholder={'輸入房號'} aria-label={'房號'} autoCapitalize={'characters'} autoComplete={'off'} spellCheck={false}
				/>
				<button type={'submit'}>加入</button>
			</form>
			{note && <p role={'status'}>{note}</p>}
			<div>
				{why && <button onClick={(): void => {
					session.leave();
					onAlone();
				}}>先自己玩</button>}
				<button onClick={close}>返回</button>
			</div>
		</div> : <div className={classes.duel}>
			{state === 'connecting' ? <p>連線中…</p> : <>
				<p>房號<strong>{code}</strong>{isDown ? '連線中斷，重連中…' : isHost ? '等朋友進來，人到就開始。切出去貼連結後，回到這頁就好' :
					isHostAway ? '開房的人暫時離線，請他回到遊戲畫面' : '進房了，準備開始'}</p>
				<button className={classes.pick} onClick={invite}>複製邀請連結</button>
			</>}
			{note && <p role={'status'}>{note}</p>}
			<button onClick={close}>取消</button>
		</div>}
	</div>;
};

export default DuelPanel;
