# KTV 包廂點歌（#1480，試做）

風景模式雲蓮島的熱炒店 KTV 大包廂（#1194 第 7A 段）裡，按 E（手機按「點歌」）打開點歌本：打字搜尋、排歌單、切歌，用 YouTube 官方播放器播。**只有網址帶 `?ktv=1` 才有**，其他人不多載任何東西。

- 直接開啟（站在包廂裡）：<https://tin.jovenven.com/?mode=relax&ktv=1&nostats=1#22.35005,120.4391005,0,316,5>。包廂照熱炒店的時段開（17～2 點），風景模式預設是傍晚六點，所以進去就能點
- 位置、時段、上限、白名單都在 `src/resources/ktv.json`

## 程式在哪
| 檔 | 做什麼 |
|---|---|
| `functions/api/ktv.js` | 搜尋後端：白名單、快取、每日上限。測試 `src/app/world/ktv/ktvApi.test.ts` |
| `src/lib/ktv/songs.ts` | 整理要搜尋的字、歌單規則 |
| `src/app/world/ktv/KtvPanel.ts`、`youtube.ts` | 畫面和官方播放器，打開點歌本才下載 |
| `src/app/three/islandKtv.ts` | 人在不在包廂裡、按鈕、走出去就收掉 |

## 搜尋和配額
官方文件（[配額](https://developers.google.com/youtube/v3/determine_quota_cost)，2027-01-02 查）：`search.list` 自成一格，一把金鑰預設**一天 100 次**，太平洋時間午夜重置；`videos.list` 一次 1 單位，在另外的 10,000 單位裡。

- 一次搜尋 = 1 次 `search.list` + 1 次 `videos.list`（看長度、能不能嵌入、台灣能不能播）
- 全站一天最多 `searchesPerDay`（40）次，留 60 次給可能共用同一把金鑰的站。次數記在 D1 `tin-board` 的 `pm_day`（`tiecuo/ktv-youtube`），一步扣掉，不會超過
- 同一個詞（大小寫、全形、標點不分）存 `freshDays`（14）天，在 D1 的 `ktv_search`。YouTube 不回應或次數用完時給舊的；超過 29 天就刪（YouTube 規定最多放 30 天）
- YouTube 說額度用完就停問一小時，其他失敗停一分鐘
- 同一個 IP 一分鐘 15 次、全站一天 3,000 次（partmoor `guard`）；別的網站的頁面不能用

## 頻道白名單
`ktv.json` 的 `channels`，每個都開過 YouTube 頻道頁，對過名稱和 id（2027-01-02）。加一個：開頻道頁查證，填 `id`（`UC` 開頭 24 字）和 `name`。存的是整批搜尋結果，出去前才過濾，所以加頻道不用重新搜尋。

## 播放器的規矩
[最低功能要求](https://developers.google.com/youtube/terms/required-minimum-functionality)、[開發者政策](https://developers.google.com/youtube/terms/developer-policies)：

- 至少 200×200、有控制列、前面不蓋任何東西：點歌本是一整頁，播放器自己一格，不貼在 3D 螢幕上
- 看不到就不播：關掉點歌本就暫停，走出包廂就收掉
- 不抽聲音、不錄音、不改標題；不要加 `Referrer-Policy: no-referrer`，播放器要認得出是哪個站
- 有 YouTube 服務條款和 Google 隱私權政策的連結

## 金鑰
Cloudflare Pages 專案 `tiecuo` 的加密變數 `YT_API_KEY`。沒有設時點歌本打得開，搜尋會說「點歌機還沒接上」。YouTube 政策規定一個站用自己的一個 Google Cloud 專案，所以建議另開一把，額度也就不用分。

## 看起來
左：包廂裡（電腦）。右：手機橫拿點歌；綠色那塊是測試用的假播放器，拍圖的地方連不到 YouTube。

![包廂和點歌本](shots/1480/room.jpg)
