# Cannibal Check

Find the pages of a site that compete for the same Google searches, and decide which to merge.

**[Try it online](https://anaselha.github.io/cannibal-check/)**

![Pairs of competing pages with advice](screenshot.png)

## What it does

- Finds searches where two or more pages each get at least 10% of the impressions
- Groups them by pair of pages, so many searches become one decision
- Advises a merge when most searches of the weaker page also show the other one
- Counts jump links (`#section`) as the same page
- Exports the pairs and the searches as CSV

## Good to know

You need the search and the page **on the same line**. The normal Search Console export does not have that. Looker Studio, a Google Sheets add-on or the Search Console API do.

Two pages on one search are not always a problem. Read both pages before you merge them.

## Run it

Download the repo and open `index.html`. There is nothing to install or build, and nothing you enter leaves your browser. Your work is saved there, so a reload does not lose it. The typefaces load from the web; offline, your system font takes over.

## Develop

- `core.js` holds the logic and does not touch the page
- `app.js` is the interface, `ui.js` its shared helpers
- `npm test` runs the tests (Node 20 or later, no dependencies)

## License

MIT
