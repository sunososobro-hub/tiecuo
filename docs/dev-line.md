# dev 測試線（#887）

定案（12-29）：工人的 PR 一律開到 `dev`；正式站只由 `dev` 過關後自動升，例外見「直達正式」。`dev` 和 `main` 都要通過 `lint-and-typecheck` 才能合併。

## 怎麼走
1. PR 開到 `dev`，只跑快的（#1104，見「PR 跑哪些」）。
2. `dev` 有推送：跑全部（全套測試、效能關卡），部署測試站 https://dev.tiecuo.pages.dev 。
3. `dev` 跟現在的 `main` 比一次，不能比線上版差（`not-worse`，#993，`docs/perf-gate.md` 最下面）。
4. 檢查、比較和部署都綠：`main` 快轉到這個 commit（不 force），部署正式。
5. 每次推送各跑各的，不等前一輪（#1278，見「同時跑幾輪」）。
6. 任何一項紅：`main` 不動。看 `dev` 上 `pr-validate` 那次執行的 `promote`，摘要列出卡住的 commit。修在 `dev`，下一次全綠就一起升。

## PR 跑哪些（#1104）
| | PR 到 `dev` | `dev` 推送、直接開到 `main` 的 PR |
|---|---|---|
| lint、typecheck | 跑 | 跑 |
| 測試 | 改到的程式碰得到的 | 全套 |
| 打包 | 跑，再開一次：首頁載完、進得了街上、用的是 WebGPU、沒有錯誤（`tools/smoke.mjs`） | 跑 |
| 下載大小（程式、其他檔案、partmoor） | 跑，跟 `perfgate views` 同一個上限（`tools/sizegate.mjs`，#1268） | 跑（在 `perfgate views` 裡） |
| 效能關卡 `perfgate` | 不跑 | 跑 |
| 跟線上版比 `not-worse` | 不跑 | 跑 |

- **再按路徑挑**：改了什麼、要跑哪些，寫在 `tools/checks-plan.js` 那張表，`pr-validate` 的第一個工作 `plan` 照它開工作，摘要寫出挑了什麼。
  - 表上只列確定進不了遊戲的（文件、測試、`functions/`、`tools/map/`、別的流程檔、各關卡自己的工具）。**沒列到的路徑一律全跑**，新資料夾不用登記。
  - 純文字什麼都不跑；伺服器、測試、地圖工具只跑 lint、typecheck、測試；關卡的工具多跑那一關。
  - `dev` 看的是跟現在 `main` 差的全部檔案，不是最後一個 commit：前面有改到遊戲的還沒升，就照樣全跑。
  - 該跑的沒跑、被取消，或 `plan` 自己壞掉，`lint-and-typecheck` 都是紅的。
- 重的關卡各用一台機器（#1104）：`build next`、`build live` 各打包一次，`perfgate views`／`walk`／`online` 和 `not-worse files`／`game`／`enter` 拿同一份來量。紅了只重跑那一個（Re-run failed jobs，三天內；打包結果留三天）。
- 測試怎麼挑：`tools/quick-tests-plan.js`。只改 `src/` 的 `.ts`、`.tsx` 才照 import 挑；改到 JSON、`tools/`、`partmoor/`、設定檔、刪檔，或認不得的，就跑全套。
- 下載大小在 PR 就擋：`dev` 本來就超過、這張沒有再加（不到上限基準的 1%）就放過，不讓別人弄紅的擋到它。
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

### 上線要等多久、卡在哪（#1268，2027-01-01 UTC+8 的 46 次併入）
| | 併入 `dev` 到正式站 |
|---|---|
| `dev` 都綠的時候（00:00～11:20，25 次） | 中位數 19 分，10～32 分 |
| `dev` 開始紅之後（11:20～15:21，21 次） | 中位數 54 分，最久 182 分 |

- 41 輪跑完的有 17 輪紅。兩段：11:37～14:10 是幾何記憶體（`perfgate walk`、`not-worse game`，進了 `dev` 才量得到）；15:20 起是下載大小（先 `assetsKB`，後 `codeKB`），只看打包結果就知道，現在 PR 就擋。
- 另外有兩輪（06:35Z、08:38Z）只因為四百多個線上模型有一個沒下載到就紅：`tools/preview.mjs` 現在會再試兩次，真的沒有那個檔（404）照樣紅。
- 一輪 10～30 分、中位數 17 分。當時同時只跑一輪，併入時有別輪在跑就要先等它，所以綠的時候也會到 32 分（#1278 改成各跑各的）。
- 用當天的紅燈試跑 `unblock.mjs --dry`：`codeKB` 那次三張可疑，1 分 35 秒量出是 #1255，數字跟 CI 一樣（1949 → 2098）；幾何記憶體那次（三張可疑，當時紅了兩個多小時）6 分鐘量出是 #1213。

### 同時跑幾輪（#1278，2027-01-01 起）
`dev` 每次併入都有自己的一輪，不等、也不取消別輪。誰先全綠誰先升，`main` 和正式站不會退回舊版：
- **`main`**：`promote` 不強推。舊的晚到，`main` 已經有那個 commit，就直接結束、不部署；兩輪同時推，輸的重看一次再決定，不會假紅。
- **正式站**：一次只部署一個，抓的是當下最新的 `main`，不是那一輪的 commit。等著的被更新的取代時，那輪會顯示「取消」，內容由後面那次一起上線。
- **測試站**：一個一個照順序部署，等著的不會被取消（`queue: max`）；被取消的話，那輪其他全綠也升不上去。
- **跟線上版比**：比的是那一輪開始時的 `main`。中途有別輪升上去，不重比；跟以前幾張併成一輪時一樣，下一輪就跟新的比。門檻沒變。
- 一輪最多同時用 8 台機器，同時能開的機器有上限（GitHub 免費方案 20 台，PR 的檢查也算在內）：兩輪大致不互相等，三輪以上會開始排隊。
- `dev` 紅著的時候，每次併入都各有一輪紅，所以「連三次沒上線」的煞車會比以前早踩；看最新跑完的那一輪就好。

怎麼量（只讀，要完整的 checkout 和 `gh`；算的是併入 `dev` 到 `main` 往前，還在等的算到現在；到正式站再加約 2 分）：
```
node tools/line-times.mjs 2027-01-01T@@+08:00 2027-01-02T@@+08:00
```

| 併入的時間（UTC+8） | 張數 | 中位數 | 20 分內 | 最久 |
|---|---|---|---|---|
| 改前：12/31 00:00～1/1 11:33 | 114 | 22 分 | 39% | 143 分 |
| 改前：1/1 14:03～17:01（`dev` 常紅） | 26 | 91 分 | 15% | 133 分 |
@@ROW

先試一天：拿改後 24 小時跟第一列比，中位數或最久的變慢，就把 `pr-validate.yml` 的 `concurrency.group` 改回 `pr-validate-${{ github.ref }}`（`test-site` 的 `queue` 和 `promote.yml` 不用動）。有一段 `dev` 一直紅的話，那段分開看：那是紅燈，不是排隊。

## 分層：誰要過哪些關（#1228）
`main` 的門檻不放寬：會影響 3D 的改動照樣過全部關卡。分的是誰要過哪些關、誰擋誰。混合的 PR 算最重的那一層；判斷不了就全跑。

| 層 | 哪些檔 | 要過的關 | 怎麼上線 |
|---|---|---|---|
| 文字、伺服器、工具 | `tools/checks-plan.js` 表上的 | 表上寫的 | 照現在 |
| 介面 | 在遊戲裡打開才看得到的面板（`InGame`） | lint、typecheck、全套測試（分 8 批）、打包開得起來 | PR 直接開到 `main` |
| 介面，在進場路上 | 其他 `src/app/ui/`、介面零件（`modelist`、`homepage`、`menu`、`titlesign`） | 上面加 `not-worse enter` | PR 直接開到 `main` |
| 其他全部 | 3D、地圖、人物、玩法、認不得的 | 全部 | 走 `dev` |

- `src/app/ui/` 裡被遊戲或系統匯入的檔（`SharedUi`，例如進場蓋幕、小島地圖、介面狀態）不算介面層。有人加減了這種匯入，`src/app/checkLayers.test.ts` 會紅，照它找到的改清單。
- partmoor 換版：`plan` 讀前後兩個 `Pin` 的 `dist/`（版本號不算），遊戲載入的零件只有介面零件不同、`partmoorRelease.ts` 只改 `Pin`、`partmoorLocal.ts` 只加減介面零件、內附副本也只動介面零件，才算介面層。讀不到就全跑。

## 直達正式（開 PR 到 `main`，合併即上線）
只有下面三種可以用。分支從 `main` 開，檢查照樣要綠（也會跟線上版比），PR 寫明為什麼不走 `dev`。
- 緊急修正：玩家正在受影響，而 `dev` 卡紅或等不了。
- 改到 `.github/workflows/`、`tools/map/`：`promote` 會拒絕升這些（用 `GITHUB_TOKEN` 推不了流程檔，也觸發不了地圖流程）。
- 整張 PR 都是介面層（上表兩列）。看 `plan` 的摘要確認：沒有 `perfgate`、`not-worse game` 才是。開了自動合併就行。

### 併回 `dev`（直達正式的收尾，一定要做）
合進 `main` 之後，馬上開 `main` → `dev` 的 PR 並開自動合併：
```
gh api repos/sunososobro-hub/tin-apocalypse/pulls -f title='[CF-Pages-Skip] main 併回 dev' -f head=main -f base=dev -f body='直達正式之後併回。' --jq .number
gh api -X PUT repos/sunososobro-hub/tin-apocalypse/pulls/<PR>/ccr/auto_merge -f merge_method=merge
```
沒併回去，`promote` 會停在「main has commits that dev does not」，`.agent/gate.sh` 開工時也會提醒。沒做成自動：用 `GITHUB_TOKEN` 推的 commit 或開的 PR 不會觸發 `dev` 必要的檢查。衝突就另開分支從 `dev` 併 `main`。

## `dev` 紅燈（#1228）
`promote` 的摘要寫出哪個工作紅、從哪個 commit 開始紅、上次綠之後併進了哪些 PR（`tools/held.mjs`）。
1. 跑 `node tools/unblock.mjs`（#1268；切到最新的 `dev`，`--dry` 只看不做）。總工頭每小時、工人開工（`gate.sh` 提醒）都會跑，重複跑沒關係。它做這些：
   - `main` 還沒併回 `dev`（直達正式之後）：開併回的 PR。
   - 只紅過一次：重跑紅的工作，排除抖動；已經有較新的一輪在量就等它。下載大小、型別同一份程式答案都一樣，不重跑。
   - 確定是紅的：從紀錄找出那一項「最後一次綠」到「第一次紅」之間併進來的 PR。超過一張就在本機對半量（打包＋那一項關卡），找出第一張變紅的。
   - 退掉那張：開 `revert/<PR 號>` 到 `dev`、開自動合併，在原單寫紅在哪並重開；沒有原單就開一張。
   - 有人在手動退（PR 標題寫「退回 #N」）就不插手。
2. 它印「需要人看」才手動處理：退的時候衝突、在本機量不出來、沒有一張 PR 碰得到（素材庫或機器）、退了還是紅。照它列的 PR 開 PR 到 `dev` 退掉（`git revert -m 1 <merge commit>`），原單重開、寫上紅在哪，修好再進。
3. 不准改基準（`tools/perfgate-base.json`）或放行表（`tools/promotegate-accept.json`）來過關。
4. 已經有人在查那個紅燈時，先在那張單上說要退哪張，不搶著改。

## 測試站的資料
Cloudflare Pages 的預覽環境沒有綁資料庫：遊玩數據、排行榜、問題回報都寫不進正式資料。所以測試站的排行榜和回報不能用。

## 退回舊做法
`dev` 這條路壞掉、短時間修不好時：把 `CLAUDE.md`、`.agent/routine.md` 的 base 改回 `main`（PR 直接開到 `main`）。直達 `main` 的部署一直都在，不用改流程檔。
