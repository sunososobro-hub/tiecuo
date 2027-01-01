# 五張沿線地面貼圖的替換建議

您好，很喜歡這個路線場景。我做了五張貼圖供您參考，檔名、格式、長寬比都和原本相同，直接覆蓋 `textures/沿線/` 即可，程式和場景檔不用改。

| 檔案 | 改了什麼 | 大小（原 → 新，KB） | 素材出處（CC0） |
|---|---|---|---|
| 混凝土長面.jpg | 加入真實細紋和淡水痕 | 221 → 236 | [ambientCG Concrete048](https://ambientcg.com/view?id=Concrete048) |
| 草地.png | 看得出草的質感，鋪開不再有重複色塊 | 121 → 217 | [ambientCG Grass004](https://ambientcg.com/view?id=Grass004) |
| 道碴.png | 看得出一顆顆碎石 | 109 → 203 | 石面取自 [ambientCG Rock023](https://ambientcg.com/view?id=Rock023)，外形由程式產生 |
| 道碴枕木.png | 只換道碴；枕木、扣件、鐵鏽帶位置照原圖 | 109 → 195 | 同上 |
| 道路.png | 只換柏油底；白線、黃線位置與顏色照原圖 | 38 → 177 | 程式產生的柏油顆粒（CC0） |

- 對照（左原本、右新的）：[單張](compare/overview.jpg)、[鋪 3×3](compare/tiled_3x3.jpg)。目前只比對過貼圖本身，還沒在您的場景畫面裡比對。
- 網頁匯出估計增加約 0.34 MB（依 `web_export.py` 的 WebP 設定推算，未實際匯出）。
- 重跑產圖程式會把新圖蓋回去：`tools/make_line_textures.py`（混凝土長面、道路）、`tools/scene_gen/gnd.py`（草地）、`tools/scene_gen/near.py`（道碴、道碴枕木）、`tools/scene_gen/tex.py`（道碴）。

五張各自獨立，不喜歡哪張只收其他幾張即可。
