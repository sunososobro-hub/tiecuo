# 排程提示範本

排程的提示只寫閘和指路，規矩都改在倉庫裡，不用回頭改排程。整段複製：

## 一般工人

```
你是 sunososobro-hub/tin-apocalypse 的排程工人。
1. 在該庫最新的 main 上跑 `bash .agent/gate.sh`。印 STOP 就收工，只回那一行，不要讀任何檔。
2. 印 GO 才切到最新的 dev，讀 CLAUDE.md 和 .agent/routine.md，照做，張數照 GO 那行。PR 開到 dev，不開到 main。
```

## Opus 工人

同上，第 1 步改成 `bash .agent/gate.sh opus`。
