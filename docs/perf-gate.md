# 效能關卡（#744）

PR 上量固定場景，任一項比 `tools/perfgate-base.json` 高超過一成就紅燈，並寫出哪一項多多少。

- 量什麼：街上、低空、高空三個視角的繪製次數、三角形數、著色器程式數；下載大小（程式 gzip、其他檔案、partmoor 零件 gzip）。
- 怎麼跑：`npm run build && node tools/perfgate.mjs`。
- 要放寬：`node tools/perfgate.mjs --update`（用 CI 紀錄裡的數字），PR 寫原因。
- partmoor 換版：partmoor 改 `versions.json` 的 PR 會用新版跑同一組（那邊的 `perf` 工作）。
- 量不到：真手機、幀率、顯卡時間、填色成本、記憶體；WebGPU 路徑（CI 走 WebGL2）；meshmoor 線上素材（量的是內附備份）；落地走路和打殭屍的畫面。
