# 上線流程

定案（2027-01-02，#1466）：只有一條線。**PR 開到 `main`，快檢過就自動合併，合併即上線。** 上線前只擋真的會壞的；變慢、變重每天看一次，不擋。

1. 分支 `item/<單號>` 從 `main` 開，PR 開到 `main`，開自動合併：
   `gh api -X PUT repos/sunososobro-hub/tin-apocalypse/pulls/<PR>/ccr/auto_merge -f merge_method=merge`
2. PR 跑快檢（下表），全綠就合併。必要檢查是 `lint-and-typecheck`，該跑的沒過它就紅。
3. 合進 `main`，`deploy.yml` 打包、再開一次遊戲（`tools/smoke.mjs`）。過了才換正式站（https://tin.jovenven.com ）；沒過就停在上一版，自動開一張 P0 單。
4. 同一份接著放上測試站 https://dev.tiecuo.pages.dev ：給人看最新素材用（它讀 meshmoor 最新的清單），不擋任何東西。沒有資料庫，排行榜和回報不能用。

| 改到 | 跑什麼 |
|---|---|
| 文件、圖 | 不跑 |
| 測試、`functions/`、地圖工具、其他流程檔 | lint、型別、快的測試（全部的九成，一台機器） |
| 其他全部 | 再加打包、進得了街上（`tools/smoke.mjs`）、下載大小（`tools/sizegate.mjs`，這張自己比 `main` 多超過一成才紅） |
| 模型、貼圖、3D 程式 | 再加手機記憶體上限 400 MB（`docs/perf-gate.md`） |
| 地圖副本、圖磚、室內、走路 | 再加慢的測試（4 台機器） |

- 哪個檔要跑什麼寫在 `tools/checks-plan.js`；沒列到的照「其他全部」。摘要在 `plan` 那個工作。
- 全帳號同時只有 20 台機器，所以一張 PR 平常只用 2 台。慢的測試列在 `tools/slow-tests.js`，沒碰到它們看的地方就不跑，每天全套跑一次，紅了自動開單。一個檔超過 10 秒就加進那張表。
- 只改文件的合併不部署。幾張連著合，只部署最新的那版，內容都在裡面。
- 不准改基準（`tools/perfgate-base.json`）或記憶體上限來過關。

## 退回
Actions → [rollback](https://github.com/sunososobro-hub/tin-apocalypse/actions/workflows/rollback.yml) → Run workflow，留空就是上一版。會停掉正在跑的部署，換版只要幾秒（機器都在忙時要先排隊）。**接著要開 PR 退掉弄壞的那張**，不然下一次合併又會上線。

零件庫（partmoor）換版不經過這裡，上面那顆退不到它：用 partmoor 的 [rollback](https://github.com/sunososobro-hub/partmoor/actions/workflows/rollback.yml)，留空就是上一版，約 5 分鐘內生效。

## 每天的比較
`daily.yml` 每天 04:23 拿正式站跟前一天比（`docs/perf-gate.md`）。連兩次都量到變差才開單，列出這段時間合進來的 PR；沒變差不出聲。
