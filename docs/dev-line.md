# dev 測試線（#887）

定案（12-29）：工人的 PR 一律開到 `dev`；正式站只由 `dev` 過關後自動升，例外見「直達正式」。`dev` 和 `main` 都要通過 `lint-and-typecheck` 才能合併。

## 怎麼走
1. PR 開到 `dev`，跑和 `main` 一樣的檢查（`lint-and-typecheck`）。
2. `dev` 有推送：跑檢查，部署測試站 https://dev.tiecuo.pages.dev 。
3. `dev` 跟現在的 `main` 比一次，不能比線上版差（`not-worse`，#993，`docs/perf-gate.md` 最下面）。
4. 檢查、比較和部署都綠：`main` 快轉到這個 commit（不 force），部署正式。
5. 任何一項紅：`main` 不動。看 `dev` 上 `pr-validate` 那次執行的 `promote`，摘要列出卡住的 commit。修在 `dev`，下一次全綠就一起升。

紅燈如果只是量測抖動（效能關卡的記憶體偶爾差一成），在 Actions 那次執行按 Re-run failed jobs，全綠會照樣升。重跑時 `main` 已經往前就會停，改成把 `main` 併進 `dev` 再推。

## 直達正式（開 PR 到 `main`，合併即上線）
只有下面兩種可以用。分支從 `main` 開，檢查照樣要綠（也會跟線上版比），PR 寫明為什麼不走 `dev`。
- 緊急修正：玩家正在受影響，而 `dev` 卡紅或等不了。
- 改到 `.github/workflows/`、`tools/map/`：`promote` 會拒絕升這些（用 `GITHUB_TOKEN` 推不了流程檔，也觸發不了地圖流程）。
- 合進 `main` 之後，再開一個 `main` → `dev` 的 PR；沒併回去，`promote` 會停在「main has commits that dev does not」。

## 測試站的資料
Cloudflare Pages 的預覽環境沒有綁資料庫：遊玩數據、排行榜、問題回報都寫不進正式資料。所以測試站的排行榜和回報不能用。

## 退回舊做法
`dev` 這條路壞掉、短時間修不好時：把 `CLAUDE.md`、`.agent/routine.md` 的 base 改回 `main`（PR 直接開到 `main`）。直達 `main` 的部署一直都在，不用改流程檔。
