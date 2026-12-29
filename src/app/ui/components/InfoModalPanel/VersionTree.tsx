import React, {useEffect, useState} from "react";
import styles from './InfoModalPanel.scss';
import ModelLibrary, {AssetVersion} from "~/app/world/ModelLibrary";
import changes from "~/changes.json";

const AssetsURL = 'https://github.com/sunososobro-hub/meshmoor';

export type VersionState = 'checking' | 'latest' | 'stale' | 'unknown';

const Labels: Record<VersionState, string> = {checking: '檢查中…', latest: '最新', stale: '有新版', unknown: '查不到'};

/** The worse of the two decides what the closed 版本 row says */
export const combine = (a: VersionState, b: VersionState): VersionState => {
	return (['stale', 'checking', 'unknown'] as VersionState[]).find(state => a === state || b === state) ?? 'latest';
};

const Status: React.FC<{state: VersionState}> = ({state}) => {
	if (state === 'stale') {
		return <button data-stat='about-update'
			className={`${styles.status} ${styles['status--stale']}`}
			title='重新整理'
			onClick={(e): void => {
				// not also opening or closing the row it sits in
				e.preventDefault();
				location.reload();
			}}
		>有新版 ↻</button>;
	}

	return <span className={`${styles.status} ${styles[`status--${state}`]}`}>{Labels[state]}</span>;
};

const Node: React.FC<{name: string; note?: string; state?: VersionState; children: React.ReactNode}> = (
	{name, note, state, children}
) => {
	return <details className={styles.node}>
		<summary>
			<span className={styles.node__name}>{name}</span>
			<span className={styles.node__note}>{note}</span>
			{state && <Status state={state}/>}
		</summary>
		<div className={styles.node__body}>{children}</div>
	</details>;
};

/** Day of an ISO time in Taiwan, as YYYY-MM-DD HH:mm */
const taiwanTime = (iso: string): string => {
	return new Date(Date.parse(iso) + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
};

/** 版本 → 程式 / 素材 → details, closed until pressed. It tells whether this open game is the newest (#452) */
const VersionTree: React.FC<{repositoryURL: string}> = ({repositoryURL}) => {
	const [code, setCode] = useState<VersionState>('checking');
	const [assets, setAssets] = useState<VersionState>('checking');
	const [loaded, setLoaded] = useState<AssetVersion>(ModelLibrary.loaded);

	useEffect(() => {
		let isShown = true;

		fetch('/version.json', {cache: 'no-store'})
			.then(response => response.json())
			.then(({commit}) => {
				if (isShown) {
					setCode(!commit ? 'unknown' : commit === COMMIT_SHA ? 'latest' : 'stale');
				}
			})
			.catch(() => isShown && setCode('unknown'));

		ModelLibrary.ready.then(async () => {
			const current = ModelLibrary.loaded;
			const newest = await ModelLibrary.fetchNewest().catch((): AssetVersion => null);

			if (isShown) {
				setLoaded(current);
				// bundled copies only, while the library answers now: loading again gets the real files
				setAssets(!newest?.ref ? 'unknown' : newest.ref === current?.ref ? 'latest' : 'stale');
			}
		});

		return (): void => {
			isShown = false;
		};
	}, []);

	const day = loaded?.date ? taiwanTime(loaded.date) : null;
	const missing = ModelLibrary.getMissingCount();
	const assetNote = loaded?.ref ?
		[day?.slice(5, 10), loaded.ref.slice(0, 7)].filter(Boolean).join(' · ') :
		'內建備份';

	return <div className={styles.versions}>
		<Node name='版本' state={combine(code, assets)}>
			<Node name='程式' note={`${BUILD_DATE.slice(5, 10)} · ${COMMIT_SHA.slice(0, 7)}`} state={code}>
				<p>建置時間：{BUILD_DATE}</p>
				<p>
					Commit：
					<a href={`${repositoryURL}/commit/${COMMIT_SHA}`} target='_blank'>{COMMIT_SHA.slice(0, 7)}</a>
					{' '}({COMMIT_BRANCH})
				</p>
				<Node name='這版多了什麼'>
					{changes.slice(0, 5).map(({date, lines}, i) => (
						<React.Fragment key={i}>
							<p>{date}</p>
							<ul>{lines.map((line, j) => <li key={j}>{line}</li>)}</ul>
						</React.Fragment>
					))}
				</Node>
			</Node>
			<Node name='素材' note={assetNote} state={assets}>
				{loaded?.ref ? <>
					<p>素材日期：{day ?? '清單沒有寫'}</p>
					<p>版本：<a href={`${AssetsURL}/commit/${loaded.ref}`} target='_blank'>{loaded.ref.slice(0, 7)}</a></p>
				</> : <p>素材庫沒連上，現在用的是遊戲內建的備份。</p>}
				{missing > 0 && <p>{missing} 個檔案不在素材庫，用內建備份。</p>}
			</Node>
		</Node>
	</div>;
};

export default React.memo(VersionTree);
