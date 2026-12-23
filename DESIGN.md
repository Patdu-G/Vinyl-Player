# Design: Now playing

## Direction
- Context: a spare monitor or tablet, read from across a room.
- Signature move: the record slides out of its sleeve, and the needle's position is the song progress.

## Rules that come from Spotify
- Never animate, crop, blur or cover album art. That is why the cover is a still sleeve and not the record label.
- Night dims everything except the cover, which stays unaltered.
- The progress bar is display only. Keep the "Open Spotify" link.
Source: https://developer.spotify.com/personal/documentation/design

## Type
Libre Franklin (titles, interface) and Besley (artist, "Up next"), after old jazz sleeves.

## Color
`js/palette.js` takes two hues from the cover. Each look in `css/styles.css` sets only lightness, so contrast holds for any cover (text 4.5:1 or better, controls 3:1).

| Look | Room |
|---|---|
| Morning | Pale tint, long window light |
| Afternoon | Full color, softer window light |
| Evening | Deep tint, warm lamp glow |
| Night | Near black, dim record, cover shown |

## Motion
33⅓ rpm, eased start and stop. With reduced motion on, the record does not spin.

## Sample content
All songs and covers in `js/demo.js` are invented.
