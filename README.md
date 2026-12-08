# Rift Wardens

**Dice of the Deep** is the main game: roll around a board, fight monsters, defeat bosses, and use your Embers to rebuild the village. The original single-file source is [`dice/index.html`](dice/index.html).

**Play online:** https://sirlygo.github.io/RiftWardens/

**Hollow Deep:** https://sirlygo.github.io/RiftWardens/hollow-deep/

Hollow Deep is the hot-seat fantasy dungeon crawler for 1–4 heroes, with daily endless leaderboards. Its editable source is `index.html`, `data.js`, and `game.js`.

Dice of the Deep now has a separate solo Daily Endless Run. Its ring layout and rolls use the shared UTC seed, and each player can replay as often as they like. Bosses cleared rank first, then fewer rolls and more kills. The top three receive 100, 60, and 30 Rift Seals at the UTC day close. After the fifth boss, the daily run cycles through harder versions of the five stages. Dice daily scores and awards are separate from Hollow Deep's 1–4 hero brackets; both use the same Warden Key and Rift Seal balance.

## Build

Run `node build-dist.js` to regenerate the standalone Pages files. It publishes Dice of the Deep at `dist/index.html` and Hollow Deep at `dist/hollow-deep/index.html`.

The painted title scene, floor texture, Warden portraits, bestiary, and raid boss atlas were generated for this project with OpenAI image generation.

## Daily Endless Run

Daily runs use a shared UTC seed and continue past floor three. Choose 1–4 heroes; each party size has its own leaderboard. Play as many attempts as you like during the UTC day. Clear floors and bank your score at Camp or play until the party falls. Only your best attempt in each party size counts. The highest floor wins, with fewer rounds and then more kills breaking ties.

After the day closes at 00:00 UTC, the top three players in each bracket earn 100, 60, and 30 Rift Seals. Seals are stored with a Warden Key; save that key to restore your balance on another device. A cosmetic shop is planned but is not available yet.

The shared leaderboard runs on a Cloudflare Worker and D1 at `riftwardens-leaderboard.hilliardvictor.workers.dev`. The games stay on GitHub Pages. To update the backend, run `npx wrangler d1 migrations apply riftwardens-leaderboard --remote` from `leaderboard/` for any new migrations, then `npx wrangler deploy`. Run `node build-dist.js` at the repository root after game changes.

The game currently calculates scores in the browser, so a modified client can submit a false score. Add server verified runs or a review process before Rift Seals can buy valuable cosmetics.
