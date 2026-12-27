# Звуки

`public/sounds/bank.aac` (все удары и ходы), `public/sounds/hall.aac` (гул и огонь) и `src/sound.json` (где что лежит) собраны из записей с OpenGameArt. Все записи под CC0: можно использовать как угодно, указывать авторов не обязательно.

| Набор | Автор |
|---|---|
| [Medieval sound effects - Weapon impacts, часть 1](https://opengameart.org/content/medieval-sound-effects-weapon-impacts) | Ben Jaszczak, Brian Nelson (Still North Media) |
| [Fireplace Sound loop](https://opengameart.org/content/fireplace-sound-loop) | PagDev |
| [Loopable Dungeon Ambience](https://opengameart.org/content/loopable-dungeon-ambience) | JaggedStone |
| [100 CC0 SFX #2](https://opengameart.org/content/100-cc0-sfx-2), [80 CC0 RPG SFX](https://opengameart.org/content/80-cc0-rpg-sfx), [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx), [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | rubberduck |
| [Scrapes](https://opengameart.org/content/scrapes) | AntumDeluge |

Пересобрать:

1. Скачать наборы и распаковать каждый в `<папка>/<имя архива без расширения>/out/`, одиночные файлы положить туда же.
2. `node tools/sounds/server.mjs <папка> tools/sounds` и открыть http://localhost:5188 в Chrome.
3. В консоли подключить `/save/lib.js`, затем `M = await import('/save/mix.js')`, `P = M.pack(await M.buildAll(), await M.hallLoop())`, сжать `M.encode([P.all], 96000)` и `M.encode(P.loop, 96000)`, `P.index` это `src/sound.json`.
4. Если файлы изменились, увеличить `?v=` в `src/sound.ts`.

Рецепты слоёв: `mix.js`. Послушать и измерить: `/tools/sounds.html` при `npm run dev`.
