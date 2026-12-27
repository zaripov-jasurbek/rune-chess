# Рунные шахматы

Шахматы для двоих в браузере: каждый со своего телефона, без своего сервера.

- `src/game.ts`: правила и сверка партий
- `src/link.ts`: ссылка-приглашение и ход ссылкой
- `src/net.ts`: связь: WebRTC (Trystero), запасной канал через реле
- `src/home.ts`: главный экран, кадры зала в `src/menu/` сняты в `/tools/poster.html`
- `src/deal.ts`: окно сдачи и ничьей; сами правила в `src/game.ts`, по сети и в ссылке идут вместе с ходами
- `public/icon-*.png`, `public/preview.jpg`: значок и картинка для ссылки в чатах, нарисованы в `/tools/icon.html`. Адрес сайта для картинки записан в `index.html`
- `src/hud.ts`: таблички игроков, взятые фигуры и список ходов
- `src/end.ts`: экран конца партии и реванш
- `src/relay.ts`: зашифрованный запасной канал через публичные реле Nostr
- `src/scene/`: 3D-сцена (Three.js): `table.ts` доска, `hall.ts` зал вокруг, `statues.ts` фигуры, `acts.ts` бои, `traces.ts` следы ударов и тени под фигурами, `grade.ts` цвет кадра
- `src/sound.ts`: звуки, собраны из настоящих записей (`tools/sounds/`); послушать: `/tools/sounds.html` при `npm run dev`
- `src/board.ts`: плоская доска, запасной вариант (`?flat`)

Команды: `npm run dev`, `npm test`, `npm run build`.
Адрес с `?relay` отключает прямую связь, чтобы проверить запасной канал.

Публикация: GitHub Pages, источник "GitHub Actions" (`.github/workflows/pages.yml`).
