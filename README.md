# Date Planner

**Open it: https://amevorv.github.io/date-planner/**

Pick a date idea from A to Z, see places across Ghana, filter by price, and save a day and time.
Everything is stored in the app: no map service, no key, and no internet needed once it has loaded.
(Links that open Google Maps or a venue's website still need internet.)

    npm install
    npm run dev                          # while working on it
    npm run build && npm run preview     # the real, offline-ready version

Every push to `main` is tested, built and published to GitHub Pages. Offline use needs https or localhost.
Saved dates stay in the browser they were made in.

## The places

`src/data/ghana.json` is built from two sources:

- **OpenStreetMap**, via the [Geofabrik Ghana extract](https://download.geofabrik.de/africa/ghana.html).
  Data © OpenStreetMap contributors, under the ODbL licence. Keep the credit line in the app.
- **`scripts/curated.json`**, a hand-checked list with a source link for each entry. Add your own finds here.

"Match" means the place is that kind of venue. "Similar" means it is only close, such as a bar for karaoke.
Prices are estimates from the type of place, unless a note gives a figure.

To refresh (about a 120 MB download; needs Python 3.9 or newer):

    curl -L -o ghana-latest.osm.pbf https://download.geofabrik.de/africa/ghana-latest.osm.pbf
    python3 -m venv .venv && .venv/bin/pip install osmium
    .venv/bin/python scripts/build_places.py ghana-latest.osm.pbf YYYY-MM-DD
    npm test

The date is the day the map data was published, which the app shows to visitors.

## Access codes and saved dates

The site works without this. When `src/config.ts` has a service address, two more things turn on:

- **Owner sign-in** (`#/owner`): a master password opens the page that creates and cancels six-letter codes.
- **Guest codes** (`#/join`): someone with a code can send the owner a date. They can't read anything back.

`worker/` is the small Cloudflare service that checks codes. Dates live in `dates.json` in a separate private repo.
Codes are stored only as keyed hashes, wrong tries are limited, and cancelling a code works at once.

To set it up, run `worker/setup.sh` in a terminal. The master password and GitHub key go straight to Cloudflare
and are never saved in this repo. To change either one later, run it again. A new password signs out every device.
