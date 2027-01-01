# 雲蓮島街區：怎麼搬一區（#1194）

把原本的靜態場景照區域轉成 GLB 和擺放設定。來源不在這個庫，也不搬進來；工具只認「頁面提供什麼」。

## 座標和高度

- x、z 跟原本一樣；**高度一律加 4 公尺**（原本的海面是 -4，這裡是 0，跟大島高度檔同一個基準）。山頂廟埕在 18 公尺，老街口 4 公尺，剛好接上環島路
- 地圖的 x 是北、z 是東，所以整組轉 -90 度（`three/town.ts` 的 `Turn`）

## 步驟

1. **擷取**：在無頭瀏覽器開來源頁，等它把近處的模型都換好（約一分鐘，效能檔位鎖最高），在頁面裡呼叫 `tools/scenery/capture.js` 的 `captureScene({THREE, scene, takes}, boxes)`，再補上 `props`、`solids`（格式在 `area.py` 開頭），存成一個 JSON
   - `takes` 要排掉：人和動物、光暈貼片、地形、引導圈、還沒淡入的替身
   - 模型庫的東西不擷取，只記位置（`props`）；招牌的字是畫在貼圖上的，頁面的字型要先載好
   - `solids` 的 `lo`、`hi` 是它四周地面的最低、最高；牆才擋得住兩邊
2. **設定**：`tools/scenery/areas/<區>.json`。`drop` 是不要的範圍（遊戲自己擺的、別段才搬的），`inside` 是室內，`slots` 是模型庫代號，`floors` 照原本的高度寫
3. **轉檔**（都要 `pip install numpy scipy pillow meshoptimizer`）：
   ```
   python3 tools/scenery/convert.py <擷取檔> src/resources/reserved/town <區> tools/scenery/areas/<區>.json
   python3 tools/scenery/area.py <擷取檔> tools/scenery/areas/<區>.json src/resources/reserved/town <區>
   node tools/scenery/land.mjs
   ```
4. 新的一區加進 `src/lib/scenery/town.ts` 的 `Areas`；模型庫的新代號照 `CLAUDE.md` 補齊
5. 測試：`town.test.ts`（檔案、地面不高過石板）、`controls/townWalk.test.ts`（用真的檔走一遍，加這區的路線）。看圖：`docs/map-data.md`「雲蓮島」那行，加 `SMALL=1 WAIT=120000`，這台機器一次只跑一個

## 遊戲裡

- `three/town.ts`：大件 600 公尺內載、小件和室內 150 公尺內載、90 公尺內才畫，走遠 1.3 倍放掉。只有放鬆模式
- 建築先出來，裡面的小物和神像才顯示（`standing`），慢的手機不會看到東西浮在空中
- 擋人和地面：`controls/townGround.ts`，高度是海拔，不跟著地形飄
- 細地形：大島高度檔只有 9.6 公尺一格，街區的 `land.bin` 整份交給切圖磚的工人（`ownLand`），近處地面 2.2 公尺一格都照它。有石板的地方地面壓低，`island.test.ts` 用真的圖磚核對畫出來的地面不高過石板

## 大小和刪減（山頂廟埕）

| | 三角形 | 材質 | 檔案 |
|---|---|---|---|
| 大件 `summit_far` | 16,403 | 21 | 697 KB |
| 小件、室內 `summit_near` | 57,961 | 13 | 1,472 KB |
| 模型庫的東西 206 件 20 種 | 105,335 | 每種 1～3 | 1,108 KB |

- 整個畫面（電腦最高畫質，含樹林、地形、陰影）：廟埕 259 draw calls、120 萬三角形，大殿裡 210、133 萬。搬之前在碼頭旁的廟前是 356、62 萬；山頂旁邊就是樹林，三角形主要多在那裡。真機未實測
- 純色材質併成頂點顏色；不重複的圖（匾、對聯、門神、牌位）併成一張；圓柱、燈籠減面，誤差 1.8 公分（大件 3 公分）以內
- 原本石材、木頭、屋瓦上的細紋理是執行期疊的，沒有搬，只留底色
- 還沒搬：山坡上的松樹、東南角的瀑布（第 3 段）、人（第 5 段）、各種玩法（第 6 段）
