// Fiction, what is counted and kept, and whom to write to: in 關於, and in the settings of the home page, which has no 關於
import React from "react";
import {getContact} from "~/lib/game/credit";

const AboutNotes: React.FC = () => <>
	<p style={{margin: 0, fontSize: 12, lineHeight: 1.8}}>純屬虛構</p>
	<p style={{margin: 0, fontSize: 12, lineHeight: 1.8}}>
		有收匿名統計：造訪、手機或電腦、新舊訪客、遊玩時間、走到哪一步和花多久、按過哪些按鈕、畫面順不順、來源網站、語言、國家。
		不記 IP 和暱稱，不用 cookie；瀏覽器裡存一個亂數代號分辨是不是同一台裝置。網址加 ?nostats=1 可關。
	</p>
	<p style={{margin: 0, fontSize: 12, lineHeight: 1.8}}>
		排行榜：當殭屍咬到人後，結束、重新開始或回首頁時會自動送出成績（測試模式、雙人、改過同伴設定的不送）。伺服器存一個亂數代號、感染人數、時間、上榜時刻和你自願填的名字，不存 IP。
		前 20 名的名字（沒填是「匿名」）、人數和時間大家都看得到。沒有刪除期限；要刪除，用「回報問題」寫下榜上的名字和成績。
	</p>
	{getContact() && <p style={{margin: 0, fontSize: 12, lineHeight: 1.8}}>
		聯絡：<a href={`mailto:${getContact()}`}>{getContact()}</a>
	</p>}
	<p style={{margin: 0, fontSize: 12, lineHeight: 1.8}}>
		隱私：回報不會自己送。按「回報問題」才送出列出的欄位和你打的那句話，遊戲中右上角齒輪選單「更多」裡的「截圖回報」按一下會另外送出當下的遊戲畫面（只有畫面，不含按鈕；遊戲不讀手機位置）。都不公開、不存 IP，保存 60 天後刪除。
	</p>
</>;

export default React.memo(AboutNotes);
