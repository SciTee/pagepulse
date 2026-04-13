# PagePulse

Turn any web page into an RSS feed by watching it for changes.

A lot of pages change quietly — a price drops, an out-of-stock item comes back,
a new job shows up on a board, opening hours get edited — but they never offer a
feed or a notification to tell you. So you end up reloading the page by hand.

PagePulse does that for you: point it at a URL, tell it which part of the page
matters (via a CSS selector), and it emits an RSS/Atom feed entry whenever that
part actually changes.

> Early work in progress — the CLI and the config format are still taking shape.

## Status

- [x] Project scaffold
- [ ] Config format
- [ ] Fetch + extract by selector
- [ ] Change detection
- [ ] Feed output

## License

MIT
