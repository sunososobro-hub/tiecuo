# 鐵皮台灣 (tiecuo): 3D map of Taiwan on OpenStreetMap data, forked from Streets GL (MIT, keep the notice). Private for now.
<<<<<<< Updated upstream
What to do next is in `docs/next.md`: take the first open row. Read `README.md` for how to run, add models and deploy. Read `docs/map-rules.md` before changing what grows on the map, and `docs/zombie-town.md` before any work on the zombie game.
=======
Read `README.md` for how to run, add models and deploy. Read `docs/map-rules.md` before changing what grows on the map, `docs/map-data.md` before touching the map tiles, and `docs/zombie-town.md` before any work on the zombie game.
>>>>>>> Stashed changes
Check pictures, not only numbers: after a visual change, render it and look at it. Models go into the meshmoor repo, never into R2 by hand and never other people's.
- Shared parts first: before building anything, read https://github.com/sunososobro-hub/partmoor/blob/main/PARTS.md (code parts, and how to find models, textures and sounds in meshmoor). Use what is there; if it falls short, extend it there and come back; if other games could use it, make it a shared part. Only what this game alone needs is written here; when it is the same kind of thing as a shared part, leave one line in the PR or commit: `自己寫 <part>：<why>`. Do not rewrite old working code for this.
  This map has its own WebGL2 renderer, not three.js: the parts that need three.js (listed in PARTS.md) do not fit here; the others and all models do.
