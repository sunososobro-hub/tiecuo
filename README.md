# 給 pondahai/train_sim 的貼圖（只準備，未送出）

對照版本：`e351abc65cb5f2d96231be94eace1915939c15e5`。只換 `textures/concreate_wall.jpg`。

## 出處
- meshmoor `base/textures/terrain/concrete_c.webp`（commit `d34eb78`），由 meshmoor `tools/pbr_rebake.py` 程式生成（不含照片），整庫 CC0。
- 處理：裁成原圖比例（512×321，裁掉的列混回上緣，上下左右可接）、加強大塊斑紋、平均色對齊原圖、調對比、存 JPEG。

## 大小
| | 前 | 後 |
|---|---|---|
| concreate_wall.jpg（bytes） | 20,212（322×202） | 29,127（512×321） |
| web_export scene.txt | 33,970,100 | 33,965,408 |
| web_export 橋墩_民權西路至士林.txt | 1,254,070 | 1,249,410 |

## 對比圖（左前右後，對方的 web_export 網頁檢視器，同機位；軟體繪圖）
- `compare/pier_near.jpg`、`pier_far.jpg`：橋墩子場景
- `compare/zs_near.jpg`、`zs_far.jpg`：芝山站的屋簷小梁、整站

## 看圖結論
- 好處：原圖重複時的接縫（橋墩中段的橫線）消失。
- 代價：斑駁感比原圖弱，近看較素。
- 影響範圍小：`scene.txt` 沒有 import 橋墩子場景（75 處用量在那裡）；車站只有小梁等少數地方看得到。

## 沒挑的
- `brick_wall.jpg`：只有 `scene3.txt` 用 3 處。
- `metal.png`：只有 `scene6.txt` 用 1 處。
- `grass.png`：沒有場景在用。
- `草埔.png`：只有海科館八斗子一個場景用，像是在地實景照，換成俯拍草地貼圖不會比較好。
