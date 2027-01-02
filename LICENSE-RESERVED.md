# 授權說明：程式開源，名字、劇情、角色、音樂、主視覺保留

決定：2026-12-26（#304）。本文以中文為準，英文是對照。這是專案的聲明，不是法律意見。

## 程式：MIT

程式維持 MIT，本文在 [`LICENSE`](LICENSE)，保留 Streets GL（© StrandedKitty）的聲明。

## 版權所有，不授權

下面這些版權所有、保留一切權利。`LICENSE` 的 MIT 不包括它們；沒有書面同意，不能複製、改作、散布，也不能用在別的遊戲或產品：

- 名稱《屍戰鬼島》（舊名《鐵皮末日》同樣保留）與 logo
- 劇情文字
- 招牌角色
- 音樂
- 主視覺

## 素材：照各自授權

[meshmoor](https://github.com/sunososobro-hub/meshmoor) 是 CC0；OpenStreetMap 資料是 ODbL（標示不能拿掉）；其他見 [`docs/licenses.md`](docs/licenses.md)。

保留權利的素材不放進 meshmoor（那邊整庫 CC0）。

## 從哪裡起適用

從**加入本檔的那個 commit** 起適用，它的前一個 commit 是 `8161c22b`。`8161c22b` 和更早、已經用 MIT 或 CC0 公開過的版本不追回，拿到的人照當時的授權繼續用。之後的版本裡，沿用舊內容的部分，只有舊版本那一份仍照舊授權。

## 現在倉庫裡屬於「保留」的東西

同一個檔案裡的程式仍是 MIT，保留的只是列出的文字或圖。測試、打包結果裡的同一段文字或圖也一樣保留。

| 類別 | 檔案 | 保留的部分 |
|---|---|---|
| 劇情文字 | `src/street/story.js` | 新聞（`EVENTS`）和鄰居台詞（`LINES`） |
| 劇情文字 | `src/lib/game/inspect.ts` | 查人的結果和對話 |
| 劇情文字 | `src/lib/game/hunger.ts` | 結局的句子 |
| 劇情文字 | `src/app/systems/PeopleSystem.ts` | 遊戲中跳出的事件訊息 |
| 劇情文字 | `src/street/street.js` | 樣品街的敘事句子（不含按鈕和操作說明） |
| 名稱 | README、網頁標題、載入畫面等處的《屍戰鬼島》 | 名稱本身 |
| logo | `src/resources/images/favicon.png` | 網站小圖（Gemini 生成，so 哥選定） |

| 主視覺 | `src/resources/reserved/home-bg.jpg` | 整張圖（首頁底圖，Gemini 生成） |
| 首頁各模式的背景 | `src/resources/reserved/home-dive.jpg`、`home-guess.jpg` | 整張圖（遊戲實機畫面） |
| logo | `src/resources/reserved/tin_sign_title.webp` | 整張圖（《屍戰鬼島》招牌） |
| 暫用素材 | `src/resources/reserved/temple/` | 整個資料夾（雲蓮島廟口的模型、圖和設定，授權還沒整理） |
| 暫用素材 | `src/resources/reserved/town/` | 整個資料夾（雲蓮島街區的模型、地面和擺放設定，授權同廟口） |

音樂：車上電台的 23 首歌不在倉庫裡，在 R2；可以怎麼用見 [`src/resources/reserved/README.md`](src/resources/reserved/README.md)。

招牌角色：倉庫裡目前沒有這類檔案。主角模型在 meshmoor，是 CC0；`src/app/world/people/characters.ts` 只寫路徑。音效是程式合成的，不是音樂。`shots/`、`docs/shots/` 是開發截圖，不是主視覺。

---

# License notice (English)

- **Code** stays under the MIT License in [`LICENSE`](LICENSE), including the Streets GL copyright notice.
- **All rights reserved** (not covered by the MIT License): the name 《屍戰鬼島》 (and the former name 《鐵皮末日》) and its logo, story text, signature characters, music and key visuals. The files concerned are listed in the table above; the code around that text remains MIT.
- **Assets** keep their own licenses: meshmoor is CC0, OpenStreetMap data is ODbL, others are listed in [`docs/licenses.md`](docs/licenses.md).
- **Effective** from the commit that adds this file (its parent is `8161c22b`). Versions already published under MIT or CC0 are not revoked.
