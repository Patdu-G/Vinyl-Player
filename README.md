# Vinyl Player

Live: https://patdu-g.github.io/Vinyl-Player/

A full-screen record player that shows what's playing on Spotify. Until you connect an account, it plays five invented demo songs without sound.

## Run it
Double-click `start.bat` (needs Python). It opens http://127.0.0.1:8803/. Close the black window to stop.

## Connect Spotify (needs Premium)
1. Create an app at https://developer.spotify.com/dashboard and choose Web API.
2. Add the redirect URI `http://127.0.0.1:8803/`, exactly like that, including the last slash.
3. Click **Connect Spotify** on the page, paste the Client ID and log in.

The client secret is never needed. The login is stored only in this browser. Sound still comes from your normal Spotify app or speaker; this page only shows and controls it.

If you connected before the record shelf existed, log in once more: the shelf needs Spotify's permission to see what you played recently.

## What it does
- **Mini player**: a small window that stays on top of other windows (Chrome and Edge). Keep the main page open behind it.
- **Install**: the online version can be installed from Chrome or Edge, with its own window and taskbar icon.
- **Volume and devices**: scroll the mouse wheel, use the slider, or pick another device.
- **Lamp menu**: light, turntable view, record color (black, clear, marbled, match the cover), and the screensaver (giant record, clock, cover and song) after 3 quiet minutes.
- **Record shelf**: albums from your last 50 plays. Click one to put it on.
- **Search**: finds songs and albums. Enter plays the first result.
- **Move within a song**: drag or click the progress bar, or use the 15-second buttons.
- **Queue**: the plus button beside a song in search adds it to your Spotify queue. Up next shows the queue, and its **Add songs** button opens search. Spotify does not let apps queue whole albums, or remove or reorder songs.

## Keys
| Key | Does |
|---|---|
| Space | Play or pause |
| Left, right | Previous, next |
| Shift + left, right | Back, forward 15 seconds |
| Up, down | Volume |
| / | Search |
| S | Record shelf |
| M | Mini player |
| I | Start the screensaver now |
| N | Night on or off |
| F | Full screen |

## Looks
Morning 6:00, afternoon 11:00, evening 17:00, night 22:00. Change the hours in `lookForHour` in `js/app.js`.

## On an Android phone or tablet
1. Add `https://patdu-g.github.io/Vinyl-Player/`, including the last slash, as a second redirect URI in the Spotify app.
2. Open that address in Chrome, then menu > Add to Home screen > Install. It opens full screen with its own icon.
3. Tap Connect, paste the Client ID and log in. Each device logs in separately.

Personal Spotify apps allow the owner plus five people you add.
