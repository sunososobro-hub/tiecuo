# dev 測試線（#887）

目前狀態：流程已就位，**工人規則還沒切過來**，照舊開 PR 到 `main`（見下面「切換前要做的」）。

## 怎麼走
1. PR 開到 `dev`，跑和 `main` 一樣的檢查（`lint-and-typecheck`）。
2. `dev` 有推送：跑檢查，部署測試站 https://dev.tiecuo.pages.dev 。
3. 檢查和部署都綠：`main` 快轉到這個 commit（不 force），部署正式。
4. 任何一項紅：`main` 不動。看 `dev` 上 `pr-validate` 那次執行的 `promote`，摘要列出卡住的 commit。修在 `dev`，下一次全綠就一起升。

紅燈如果只是量測抖動（效能關卡的記憶體偶爾差一成），在 Actions 那次執行按 Re-run failed jobs，全綠會照樣升。重跑時 `main` 已經往前就會停，改成把 `main` 併進 `dev` 再推。

## 直達正式（開 PR 到 `main`，合併即上線）
- 緊急修正：玩家正在受影響，而 `dev` 卡紅或等不了。
- 改到 `.github/workflows/`、`tools/map/`：`promote` 會拒絕升這些（用 `GITHUB_TOKEN` 推不了流程檔，也觸發不了地圖流程）。
- 合進 `main` 之後，再開一個 `main` → `dev` 的 PR；沒併回去，`promote` 會停在「main has commits that dev does not」。

## 測試站的資料
Cloudflare Pages 的預覽環境沒有綁資料庫：遊玩數據、排行榜、問題回報都寫不進正式資料。所以測試站的排行榜和回報不能用。

## 切換前要做的
`dev` 沒有分支保護，開到 `dev` 的 PR 沒辦法開自動合併（檢查沒過也擋不住手動合併）。需要在 GitHub 的 Settings → Branches 加一條 `dev` 的保護規則：必須通過 `lint-and-typecheck`。加好後改 `CLAUDE.md`、`.agent/routine.md`，並處理還開著、目標是 `main` 的 PR。
