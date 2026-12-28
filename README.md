# CanKeeper

Scan your canned goods, see what expires in the next 30 days, and find recipes that use those cans up. It is an installable web app for iPhone (iOS 16.4 or later) and Android, and it works offline.

- **Cans**: scan a barcode, enter the date printed on the can, done. Product names come from Open Food Facts, and each barcode is remembered. The same product can have several dates.
- **Expiring**: everything dated within the next 30 days, soonest first, with past-date cans listed separately.
- **Recipes**: 28 built-in recipes, ranked by how many different expiring cans each one uses. You can also search TheMealDB online.

Barcodes don't contain expiration dates, so the date is always entered by hand.

## Put it online

The camera needs an `https` address. GitHub Pages is free and provides one:

1. Create a repository on GitHub and upload everything in this folder, with `index.html` at the top level.
2. Open **Settings > Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
3. After a minute or two, open the address GitHub shows.

On a free GitHub plan the repository has to be public for Pages. Your can list is never in the repository. It stays on your phone.

## Install it

- **iPhone**: open the address in Safari, tap **Share**, then **Add to Home Screen**. Do this before adding cans, because the installed app keeps a separate list from Safari.
- **Android**: open the address in Chrome and tap **Install**.

Each phone has its own list. **Settings > Save a backup** and **Restore a backup** move a list between phones. Restoring replaces the list on that phone.

## Change it

There is no build step. Edit the files and publish. **After every change, raise `VERSION` in `sw.js`**, then close and reopen the app to get the update.

| File | What it holds |
|---|---|
| `js/config.js` | The 30-day window and the TheMealDB key |
| `js/recipe-data.js` | Built-in recipes |
| `js/ingredients.js` | Which product names count as which ingredient |
| `js/match.js` | How recipes are ranked |
| `js/scanner.js` | Camera and barcode reading |

Run it on a computer with `npm start`, then open `http://localhost:8080`. Run the logic tests with `npm test`.

## Credits

- Product data: [Open Food Facts](https://world.openfoodfacts.org), Open Database License
- Online recipes: [TheMealDB](https://www.themealdb.com). The included key `1` is for development and education. Get your own key before releasing in an app store.
- Barcode reading: [zxing-wasm](https://github.com/Sec-ant/zxing-wasm), MIT (`vendor/ZXING-WASM-LICENSE`), built on ZXing-C++, Apache 2.0
- Barlow typeface, SIL Open Font License (`fonts/OFL-LICENSE`)
