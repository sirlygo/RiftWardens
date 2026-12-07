# Rift Wardens: Hollow Deep

A one-screen, hot-seat fantasy dungeon crawler for 1–4 heroes. Descend through three floors, keep the torch burning, and face a final boss chosen by how you played.

**Play online:** https://sirlygo.github.io/RiftWardens/

## Play

Open [`dist/index.html`](dist/index.html) in a browser. The distribution page contains the game code and artwork in one file.

## Develop

Open `index.html` from this folder to use the editable `data.js`, `game.js`, and `assets/` files. Run `node build-dist.js` after changes to regenerate the standalone page.

The painted title scene, floor texture, Warden portraits, bestiary, and raid boss atlas were generated for this project with OpenAI image generation.

## Daily Endless Run

Daily runs use a shared UTC seed and continue past floor three. Choose 1–4 heroes; each party size has its own leaderboard. Play as many attempts as you like during the UTC day. Clear floors and bank your score at Camp or play until the party falls. Only your best attempt in each party size counts. The highest floor wins, with fewer rounds and then more kills breaking ties.

After the day closes at 00:00 UTC, the top three players in each bracket earn 100, 60, and 30 Rift Seals. Seals are stored with a Warden Key; save that key to restore your balance on another device. A cosmetic shop is planned but is not available yet.

The shared leaderboard runs on a Cloudflare Worker and D1 at `riftwardens-leaderboard.hilliardvictor.workers.dev`. The game stays on GitHub Pages. To update the backend, run `npx wrangler d1 migrations apply riftwardens-leaderboard --remote` from `leaderboard/` for any new migrations, then `npx wrangler deploy`. Run `node build-dist.js` at the repository root after game changes.

The game currently calculates scores in the browser, so a modified client can submit a false score. Add server verified runs or a review process before Rift Seals can buy valuable cosmetics.
