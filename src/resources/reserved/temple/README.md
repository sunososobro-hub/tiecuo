# 雲蓮島廟口（#1033、#1188）

建築和道具是模型庫的（meshmoor #440），照真實尺寸擺成三合院：山門、正殿、左右護龍、四面圍牆。四尊還是本資料夾的立牌，觀音的蓮座也是。

本資料夾的素材（立牌、蓮座、舊的暫用大殿和小物）授權還沒整理：**不在 `LICENSE` 的 MIT 裡，也不是 CC0**，不放進 meshmoor，也不要拿去別處用。

## 怎麼改

只改 [`temple.json`](temple.json)：
- `files`：代號 → 模型庫的件寫 `slot`（`modelSlots.json` 的代號，換模型改 `config.json` 的路徑），本資料夾的件寫 `file`；`height` 等比縮到多高；`small` 遠看不畫。
- `place`：每一件擺哪。座標公尺，原點在正殿台基中心的地面，+x 面向正面時的右手邊、+y 上、+z 是正面；`ry` 繞直立軸轉幾弧度，`scale` 一個數字或 `[x, y, z]`。
- `statues`：`standee` 用立牌，`model` 換成模型庫的立體神像和蓮座（擺位已經寫好，`when` 區分）。
- `floors`：踩得到的面（台階也是一塊一塊的面）。`colliders`：擋人的方塊（`x0 z0 x1 z1`）和圓（`x z r`）。`hall`、`yard`：正殿內、圍牆內。
- `turn`：立牌最多轉幾度跟著看的人。轉太多，相鄰兩尊從側面看會互相蓋住。
- `lod`：離廟中心幾公尺內畫近景、中景，再遠畫遠景。

## 現況

- 畫法：`src/app/three/temple.ts` 只在風景模式、走近 600 公尺內才載。同一種材質的件併成一個網格（`src/lib/scenery/templeMerge.ts`），相同貼圖只留一份；香插好了那一尊才畫線香。
- 落點是 `site`：島上座標（公尺，x 東、z 南），正面朝東對著港口。
- 四尊同一排、同一個比例（原本的 0.38 倍），眼睛高度差 0.2 公尺內；從屋內四尊都看得到，站在屋外只看得到中間兩尊（門扇擋住兩旁）。
- `hall`、`altarTable`、`cushion`、`lotTable`、`lotTube`、`jiaoBlock` 已經沒人擺，#1188 第 3 段連檔一起刪。立牌和蓮座要留。

## 拜拜（第 3 段）

- 跪墊前按 E（手機按右邊的鈕）：上香、跪拜、擲筊、抽籤、離開，電腦也可按 1～5。四尊都能拜，沒有順序、金錢、排名；推搖桿或走路鍵就是離開。
- 數值在 `temple.json` 的 `worship`：神號、多近能拜、聲音檔和音量、香煙多久。聲音走模型庫（本地副本列在 `libraryFiles.json`）；鐘聲目前用鑼聲放慢代替（meshmoor #456）。
- `fortunes.json`：觀音一百籤的傳統籤詩，只有詩文，沒有解說。
- 程式：規則在 `src/lib/scenery/worship.ts`，畫面在 `src/app/three/templeWorship.ts`、`templeSmoke.ts`，按鈕和籤詩卡在 `src/app/world/temple/WorshipPanel.ts`。
