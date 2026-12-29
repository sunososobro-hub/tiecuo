# 選角頁：可以自己換什麼（#427）

> 選角頁目前收起來了（#734）：不選角，直接進場。`Menu.tsx` 的 `FullPeople` 改 `true` 才會回來，下面的設定到時才有作用。

| 換什麼 | 怎麼換 | 建議尺寸 |
|---|---|---|
| 背景圖 `choose-bg.jpg` | Cloudflare 後台 R2 → `tiecuo-art` 上傳同名檔 | 2560×1440 JPG，500 KB 內。鋪滿整頁、置中裁切：直拿只看得到中間一條，重點放中間 |
| 右側面板底圖 `choose-panel.webp` | 同上 | 720×1440 WebP，300 KB 內。置中裁切（直拿時面板在下半部、是橫的），要暗一點、不放重點，上面要放字 |
| 圓台、人物的位置大小、背景壓暗 | `src/resources/config.json` 的 `tuning.choose`，合進 `main`（見 [`tuning.md`](tuning.md)） | |
| 右側面板寬度（百分比）、多暗（0–1） | 同上：`panelWidth`、`panelDark`（直拿時面板在下面，寬度不用） | |
| 人物模型 | 走模型清單（[`models.md`](models.md)），同一份 `config.json` 的 `models` 改路徑 | 照原模型的骨架和大小 |

- 圖約 5 分鐘生效，重新整理就看得到，不用改程式、不用部署。
- 沒上傳、拿掉、或 2 秒內讀不到：用原本的樣子。
- 這兩張是保留權利素材：只放 `tiecuo-art`，不進 meshmoor、partmoor。網站不附備援檔。
