# Swing Pong

Table tennis in the browser. Your phone is the paddle.

- Live: https://netizenny.github.io/swing-pong/
- Code: https://github.com/netizenny/swing-pong

## Play
1. Open the live link on a laptop or TV.
2. Scan the QR code with your phone, tap **Connect**, then **Allow**.
3. Do the two practice swings: a forehand, then an upward brush. They teach the game your grip.
4. Click **OK** and swing to serve. A second phone gives split screen. Hold the phone tight.

Brush up for topspin, chop down for slice, twist your wrist to curve.

Keyboard test: player 1 `F` / `D`, hold `W` / `S` for spin and `A` / `G` to curve. Player 2: `J` / `K`, `I` / `M`, `H` / `L`.

## Files
| File | What it does |
|---|---|
| `index.html`, `screen.js` | Big screen |
| `world.js` | Arena and crowd |
| `character.js` | Players and swing animations |
| `phone.html` | Phone paddle |
| `logic.js` | Swing detection, ball, scoring |
| `test.js` | Tests: `node test.js` |

## Run on this computer
```powershell
python -m http.server 5173
```
Phones cannot use this local address: motion sensors need HTTPS. Use the live link.

To publish a change, commit and `git push` to `main`.

## Status (2026-12-14)
- **Open problem:** a real phone stayed on "Connecting". Likely the phone and laptop cannot reach each other directly. Not confirmed.
  - Try: same Wi-Fi, VPN off, reload the laptop page, scan the new QR code.
  - If still stuck: add a relay that works across networks.
- Swing feel and delay are untested on a real phone.
- Swinging nonstop probably returns every ball. Tune `WINDOW` in `logic.js`.
