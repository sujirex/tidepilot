# TidePilot

Tide times, tide charts, tide tables, tidal windows and tidal currents for about 8,400 stations worldwide, calculated in the browser from published harmonic constants.

Live: https://tidepilot.sujikumar.com

## Pages

| Path | What it does |
|---|---|
| `/` | Today at your station: live level and gauge, next high and low water, 1/3/7-day curve, 7-day table, springs and neaps, sun and moon, CSV and calendar exports |
| `/station/<slug>/` | One static page per tide station (~5,900), with datums, constituents, regime, source and nearby stations |
| `/stations/`, `/stations/<cc>/` | Stations by continent and country |
| `/map/` | World map (canvas), coloured by tide type, range, or tide/current |
| `/tables/` | Month and year tide tables, printable, CSV |
| `/planner/` | Tidal windows: under-keel clearance with squat, air draft under bridges, custom levels, daylight only |
| `/compare/` | Up to four stations on one time axis |
| `/currents/` | Tidal currents: max flood and ebb, slack water, directions |
| `/learn/` | How tides work, with interactive harmonic synthesis, nodal cycle and rule of twelfths |
| `/guide/` | Data sources, methods, validation against NOAA, references |

Neer, the tide assistant (button at bottom right, or `?`), is a chat panel that answers plain questions such as "high tide Dahej tomorrow" or "live Chennai" in the browser, with a small chart and follow-ups ("and Friday?"). `/` opens station search.

The India page (`/india/`) shows Dahej now, the live IOC gauges against the prediction, and how accurate each Indian station is.

## Data

`scripts/build-data.mjs` runs before every build. It reads `@neaps/tide-database` and writes:

- `public/data/index.json`
- `public/data/s/<shard>.json` — one file per country, and per state or province for the US and Canada
- `public/data/land.json` — Natural Earth land via world-atlas
- `src/generated/*`

Only stations whose licence allows commercial use are kept: public domain, MIT and CC BY 4.0. Dahej, Mundra, Mormugao and Chennai use constants fitted by TidePilot (`src/lib/fit.ts`) and stored in `src/data/india-fitted.json`: Dahej and Mundra to the ports' 2026 tide tables, Mormugao and Chennai to 30 days of IOC gauge data. The remaining six TidePilot v1 estimated ports come from `src/data/legacy-india.json` and are flagged unverified.

`functions/api/gauge.js` is a Cloudflare Pages Function that relays the last two days of six Indian IOC gauges with a five-minute cache.

Predictions use `@neaps/tide-predictor`, with Schureman nodal corrections for NOAA stations and IHO for the rest. Sun and Moon use `suncalc`.

## Develop

```
npm ci
npm test        # predictions vs NOAA official high/low waters and currents (fixtures in tests/)
npm run build   # data + astro check + build + CSP headers and sitemap
```

Cloudflare Pages settings:

- Build command: `npm run build`
- Output directory: `dist`
- Environment variable: `NODE_VERSION=22`

## Licences and attribution

- Each station's attribution and licence is shown on its page.
- The database is from the Neaps tide database (MIT code; station data under each station's licence: NOAA public domain, TICON-4 CC BY 4.0 and others).
- Map data is from Natural Earth (public domain).

Not for navigation.
