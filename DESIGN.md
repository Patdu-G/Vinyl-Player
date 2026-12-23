# Design: Now playing

## Direction
- Context: a spare monitor or tablet, read from across a room.
- Signature move: the record slides out of its sleeve, and the needle's position is the song progress.

## Rules that come from Spotify
- Never animate, crop, blur or cover album art. That is why the cover is a still sleeve and not the record label.
- Night dims everything except the cover, which stays unaltered.
- The progress bar can be dragged, at the user's request. Spotify's "information only" rule is listed under Spotify Free restrictions; this app needs Premium. When Spotify reports that seeking is blocked, the bar must stay plain: no slider, knob or hover effect. Keep the "Open Spotify" link.
Source: https://developer.spotify.com/personal/documentation/design

## Type
Libre Franklin (titles, interface) and Besley (artist, "Up next" label), after old jazz sleeves.

## Color
`js/palette.js` takes two hues from the cover. Each look in `css/styles.css` sets only lightness, so contrast holds for any cover (text 4.5:1 or better, controls 3:1).

| Look | Room |
|---|---|
| Morning | Pale tint, long window light |
| Afternoon | Full color, softer window light |
| Evening | Deep tint, warm lamp glow |
| Night | Near black, dim record, cover shown |

## Views
- The record and cover get the space: about two thirds of a laptop window. Up next is one line under the volume; the full queue opens from it.
- Turntable: walnut deck seen from above (drawn with an SVG noise filter), always light text on dark wood. The cover becomes a small still picture beside the title.
- Record label: one plain color from the cover, song title curved along the top and artist along the bottom. No patterns, so it never competes with the cover. Nothing playing: 'Side A' and '33⅓ rpm'.
- Vinyl colors use the cover's extracted hues, never the cover image itself.
- At rest (screensaver): a giant record runs off the left edge, with a small clock, a large still cover, and the title and artist below it on the right. On upright screens the record runs off the top. When the song changes the record slides out of view and the next slides in. Any input brings everything back.
- Search: a song row plays it; the plus button beside it adds it to the queue, turns into a check and keeps search open.
- Mini player: 360 x 150, still cover with the record peeking out. Styles in `css/mini.css`, colors shared with the page.
- Shelf and search show whole covers with 8px or 4px corners; names sit below or beside them.

## Motion
33⅓ rpm, eased start and stop. With reduced motion on, the record does not spin.

## Sample content
All songs and covers in `js/demo.js` are invented.
