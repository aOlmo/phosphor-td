# Phosphor

A vector-style tower defense game for the browser. Build lasers, rockets, lightning and prisms beside the lane, match
their colours to the coming shapes, and survive 40 waves on six maps.

**[Play it here](https://aolmo.github.io/phosphor-td/)**, or download `docs/index.html` and open it. It is one file with everything inside, works offline, and takes a mouse, touch or
keyboard. The keys are listed in Settings.

## Build and test

Needs Node, and no packages except Playwright for the browser test.

    node build.js            # joins src into docs/index.html
    node test/rules.js       # replays recorded games to check the rules
    node test/browser.js     # plays it in Chromium and saves pictures to test/screens

| File | What it holds |
| --- | --- |
| `src/engine.js` | Towers, maps, enemies, waves and the simulation. All the numbers to tune are here |
| `src/art.js` | Drawings of towers, enemies, maps and the boss |
| `src/game.js` | Every screen, input, effects and saving |
| `src/sound.js` | Sound effects, made in code |

GitHub Pages can host it: in the repository's Settings, under Pages, deploy from the `main` branch and the `/docs` folder.

## License

The code, artwork and sounds are under the MIT License, see `LICENSE`. The Oxanium typeface is under the SIL Open Font
License, see `FONT-LICENSE.txt`.
