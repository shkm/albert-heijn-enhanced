# Feature options

How [Refined GitHub](https://github.com/refined-github/refined-github) lets users turn features
on and off, and what to copy from it.

## How Refined GitHub does it

- One file per feature in `source/features/`. The file name is the feature id.
- The readme lists every feature as id, one-line description and screenshot. A build step turns
  that list into the data the options page shows.
- Options are stored as `feature:<id>`, default `true`, through `webext-options-sync`. A feature
  is skipped only when its option is exactly `false`, so new features start enabled.
- The options page has a checkbox per feature, a search box and "toggle all".
- A feature manager loads the options once, skips disabled features and gives each enabled one
  `init(signal)`. On every in-page navigation it aborts the `AbortController` and runs `init`
  again.
- Extras: a remote "hotfix" list that disables broken features without a release, a "bisect"
  tool that finds which feature causes a bug, custom CSS, migrations for renamed features, and
  "reload without the extension".

## What to copy

Keep it plain JS without a build step.

- One feature list in a single file (id, description), used by the options page and the
  content scripts.
- A plain `options.html` with a checkbox per feature, saved to `chrome.storage.sync`, all on by
  default.
- One shared helper that checks whether a feature is on and re-runs it when the URL changes.
  Each content script now repeats its own `lastUrl` + `MutationObserver` code.

Skip hotfixes, bisect, custom CSS and migrations until there are many features or users.
