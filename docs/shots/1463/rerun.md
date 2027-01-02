# #1463 放鬆模式海水 B 版重跑說明

以 Tin dev `5c863b0e584fdc67a08f498c9728e39ffa7f5d0d` 為基線。在隔離 checkout 套用 `capture-only.patch.gz`。這個 patch 只供取證，海面色票由測試瀏覽器在同一個 shader 切換。A 為原本的 `#59695a`、`#26474a`、2.6、13。B 為已核准的 `#71efcb`、`#149eaa`、7、40。

同一次拍攝的 A、B 共用地圖圖磚、光照、波形幾何與相同的水面取樣時間。綠島腳本從石朗出生點抬高 10 個場景單位，取五個固定步進機位，合計側移 4.8 個場景單位，俯角 15°，朝向從 310° 到約 312.7°。夕陽讀取正午的鏡頭軌跡。渲染時鐘為遊戲內 12:00／18:00。輸出使用 Chromium WebGL2 SwiftShader、低畫質 768×432；並排影片每秒 5 張取樣影格。

## 重跑

把本目錄移到獨立的 `1463-sea-qa` 目錄，並在同一層準備 checkout 到上述 SHA 的 `tin-apocalypse`。在該 checkout 執行：

```sh
gzip -dc ../1463-sea-qa/capture-only.patch.gz | git apply
npm ci --cache ../1463-sea-qa/npm-cache
npm run dev -- --host 127.0.0.1 --port 3101
```

在同層的 `1463-sea-qa` 目錄執行。需要 Python、Playwright、Chromium、Pillow、curl、ffmpeg。Chromium 路徑可用 `CHROME` 指定。

```sh
python capture.py --scene noon --out noon
python capture.py --scene sunset --track-from noon/run.json --out sunset
python compare.py noon
python compare.py sunset
python capture.py --scene estuary --out estuary-close
python compare.py estuary-close --allow-identical
```

每場的 `run.json` 記錄鏡頭、渲染時鐘、圖磚數、來源網址與瀏覽器版本。Mapmoor 和 Partmoor 使用 checkout 隨附副本。
