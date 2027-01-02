# 保留權利的素材

版權所有、保留一切權利。**不在 `LICENSE` 的 MIT 裡，也不是 CC0**：沒有書面同意，不能複製、改作、散布，也不能用在別的遊戲或產品。見 [`../../../LICENSE-RESERVED.md`](../../../LICENSE-RESERVED.md)。

All rights reserved. Not covered by the MIT License and not CC0.

- `home-bg.jpg`：首頁主視覺（AI 生成，so 哥提供，2026-12-26 換新）
- `home-dive.jpg`：首頁選到放鬆模式、浮潛時的背景；`home-guess.jpg`：選到看點猜點時的背景（#1404）。都是遊戲自己的實機畫面，怎麼拍見 [`../../../docs/tuning.md`](../../../docs/tuning.md)「首頁 home」。`home-guess.jpg` 裡的路來自 OpenStreetMap（© OpenStreetMap 貢獻者，ODbL）

首頁招牌不再是圖（#767）：遊戲名寫在 [`../config.json`](../config.json) 的 `title`，打包時用字型畫成招牌。想換成特製招牌圖時，把檔名寫進 `title.image`，圖放這裡和 `tiecuo-art`。名字和字樣仍保留權利。

## 線上的圖從哪來（#424）

- 首頁先讀專用 R2 bucket `tiecuo-art`（https://art.jovenven.com/ 加同樣的檔名），讀不到才用這個資料夾隨網站出貨的那份。
- **換圖**：Cloudflare 後台 R2 → `tiecuo-art` 上傳同名檔，約 5 分鐘生效，不用改程式、不用部署。
- 之後的保留素材（音樂等）也放那裡；一律不准進 meshmoor、partmoor。
- 選角頁的 `choose-bg.jpg`、`choose-panel.webp` 也從那裡讀，但網站不附備援檔（#427，見 [`../../../docs/choose-page.md`](../../../docs/choose-page.md)）。

## 車上電台的歌（#565）

23 首歌在 `tiecuo-art` 的 `radio/`（https://art.jovenven.com/radio/<檔名>），歌名和長度在 [`src/lib/game/radioSongs.ts`](../../lib/game/radioSongs.ts)。檔案約 95 MB，**不隨網站附備援檔**，讀不到就沒有電台；mp3 不准 commit 進任何倉庫。

- 著作權屬於 so 哥，保留一切權利，不是 CC，也不在 MIT、CC0 範圍。
- 可以下載，可以在這個專案和它的分支裡播。
- 不能說成自己的作品，也不能拿去別處登記或認領。
- 歌曲已登記 YouTube Content ID：錄影或直播上傳可能會被認領，不想要就先關電台。

The songs of the car radio are the owner's own work, all rights reserved: not Creative Commons, not MIT, not CC0. You may download them and play them in this project and its forks. You may not claim them as your own or register them anywhere. They are registered with YouTube Content ID.
