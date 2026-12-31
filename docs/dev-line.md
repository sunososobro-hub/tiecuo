# dev 測試線（#887）

定案（12-29）：工人的 PR 一律開到 `dev`；正式站只由 `dev` 過關後自動升，例外見「直達正式」。`dev` 和 `main` 都要通過 `lint-and-typecheck` 才能合併。

## 怎麼走
1. PR 開到 `dev`，只跑快的（#1104，見「PR 跑哪些」）。
2. `dev` 有推送：跑全部（全套測試、效能關卡），部署測試站 https://dev.tiecuo.pages.dev 。
3. `dev` 跟現在的 `main` 比一次，不能比線上版差（`not-worse`，#993，`docs/perf-gate.md` 最下面）。
4. 檢查、比較和部署都綠：`main` 快轉到這個 commit（不 force），部署正式。
5. 任何一項紅：`main` 不動。看 `dev` 上 `pr-validate` 那次執行的 `promote`，摘要列出卡住的 commit。修在 `dev`，下一次全綠就一起升。

## PR 跑哪些（#1104）
| | PR 到 `dev` | `dev` 推送、直接開到 `main` 的 PR |
|---|---|---|
| lint、typecheck | 跑 | 跑 |
| 測試 | 改到的程式碰得到的 | 全套 |
| 打包 | 跑，再開一次：首頁載完、進得了街上、用的是 WebGPU、沒有錯誤（`tools/smoke.mjs`） | 跑 |
| 效能關卡 `perfgate` | 不跑 | 跑 |
| 跟線上版比 `not-worse` | 不跑 | 跑 |

- **再按路徑挑**：改了什麼、要跑哪些，寫在 `tools/checks-plan.js` 那張表，`pr-validate` 的第一個工作 `plan` 照它開工作，摘要寫出挑了什麼。
  - 表上只列確定進不了遊戲的（文件、測試、`functions/`、`tools/map/`、別的流程檔、各關卡自己的工具）。**沒列到的路徑一律全跑**，新資料夾不用登記。
  - 純文字什麼都不跑；伺服器、測試、地圖工具只跑 lint、typecheck、測試；關卡的工具多跑那一關。
  - `dev` 看的是跟現在 `main` 差的全部檔案，不是最後一個 commit：前面有改到遊戲的還沒升，就照樣全跑。
  - 該跑的沒跑、被取消，或 `plan` 自己壞掉，`lint-and-typecheck` 都是紅的。
- 重的關卡各用一台機器（#1104）：`build next`、`build live` 各打包一次，`perfgate views`／`walk`／`online` 和 `not-worse files`／`game`／`enter` 拿同一份來量。紅了只重跑那一個（Re-run failed jobs，三天內；打包結果留三天）。
- 測試怎麼挑：`tools/quick-tests-plan.js`。只改 `src/` 的 `.ts`、`.tsx` 才照 import 挑；改到 JSON、`tools/`、`partmoor/`、設定檔、刪檔，或認不得的，就跑全套。
- 代價：效能變差和少數測試要進了 `dev` 才紅。這時 `main` 不動，玩家不受影響；誰弄紅的誰先修。
- PR 開好後把 base 從 `dev` 改成 `main`，舊的綠燈還在，但那是快的那套：一定要再推一次，等全部跑完。
- 測試不看型別（`jest.config.ts` 的 `isolatedModules`），型別只在 `lint, typecheck` 查一次。
- 打包自己也會跑一次 ESLint；`build, smoke` 用 `NO_LINT=1` 關掉，因為 `lint, typecheck` 同時在跑同一份。部署和本機的打包照舊會跑。
- PR 到 `dev` 分 8 批（有人在等；抽到慢機器時，三個重的測試擠一台會拖到 80 多秒），`dev` 分 4 批（關卡比較久）。
- 測試分批照每個檔的秒數分（`tools/jest-sequencer.js`）；有檔變很慢就更新裡面的表。
- 一個檔裡的測試是一個接一個跑，所以最久的檔決定整批多久：超過約 60 秒就拆檔（`upstairsCases.ts`、`indoorsCases.ts` 那樣，案例共用、檔名分開），先量它慢在哪，常常是同一個函式。

紅燈如果只是量測抖動（效能關卡的記憶體偶爾差一成），在 Actions 那次執行按 Re-run failed jobs，全綠會照樣升。重跑時 `main` 已經往前就會停，改成把 `main` 併進 `dev` 再推。

### 現在多久（2026-12-31 CI，從第一個工作開始算）
| | 改前 | 改後 |
|---|---|---|
| PR 到 `dev`，只改 `src/` 的程式 | 9.3 分 | 1 分 47 秒、1 分 48 秒 |
| PR 到 `dev`，跑全套測試 | 9.3 分 | 1 分 51 秒、2 分 9 秒（第二次抽到慢機器） |
| PR 到 `dev`，只改文字 | 9.3 分 | 約 15 秒 |
| `dev` 動到遊戲，到 `main` 往前 | 26～40 分 | 中位數 12 分 27 秒（13 次，8 分 32 秒～15 分 17 秒） |
| `dev` 沒動到遊戲，到 `main` 往前 | 26～40 分 | 約 2 分，其中部署測試站佔大半 |

- 部署到正式站再加約 2 分。
- PR 現在是打包加 smoke 和最久的一批測試差不多久，剩下的差別在機器：同一個檔在慢機器上會慢將近一倍。
- `dev` 最久的是 `not-worse game`（7～13 分，看機器快慢），大半是真的在畫（`docs/perf-gate.md` 最下面）。
- Playwright 的 Chromium 沒做快取：下載加解開 6～10 秒，還原快取也要好幾秒。smoke 用機器內建的 Chrome，不用下載。

## 直達正式（開 PR 到 `main`，合併即上線）
只有下面兩種可以用。分支從 `main` 開，檢查照樣要綠（也會跟線上版比），PR 寫明為什麼不走 `dev`。
- 緊急修正：玩家正在受影響，而 `dev` 卡紅或等不了。
- 改到 `.github/workflows/`、`tools/map/`：`promote` 會拒絕升這些（用 `GITHUB_TOKEN` 推不了流程檔，也觸發不了地圖流程）。
- 合進 `main` 之後，再開一個 `main` → `dev` 的 PR；沒併回去，`promote` 會停在「main has commits that dev does not」。

## 測試站的資料
Cloudflare Pages 的預覽環境沒有綁資料庫：遊玩數據、排行榜、問題回報都寫不進正式資料。所以測試站的排行榜和回報不能用。

## 退回舊做法
`dev` 這條路壞掉、短時間修不好時：把 `CLAUDE.md`、`.agent/routine.md` 的 base 改回 `main`（PR 直接開到 `main`）。直達 `main` 的部署一直都在，不用改流程檔。
