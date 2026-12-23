# ¿Puedes pararlo? / Can you stop him?

A free 3D goalkeeper game for the browser. You are the keeper, Fredy Montero shoots, and you have three lives.

**Play it: https://fredymontero.com/puedes-pararlo/**

![The game, seen from the goalkeeper's eyes](public/share.jpg)

- Wait for the shot, then swipe to the side the ball is going, and up if it is high. On a computer, use the arrow keys.
- Every third shot is one of Fredy's real goals, rebuilt in 3D.
- After a game you can watch the real goals in 3D from the stands, behind the net or through the keeper's eyes. There are twelve: two were measured from the TV pictures, ten were rebuilt by eye.
- In Spanish and English, on phones and computers. No account and nothing to install.

## Run it

```
npm install
npm run dev
```

The game is at `/save.html` and the 3D replays are at `/`.

| Command | What it does |
|---|---|
| `npm test` | Checks the rules: every shot can be saved, and guessing does not work |
| `npm run build` | Normal build, in `dist/` |
| `npm run build:site` | Build for fredymontero.com/puedes-pararlo/, in `dist-site/` |

## Where things are

| File | What it holds |
|---|---|
| `src/shots.js` | Every shot, the ten rebuilt goals and the shot speed |
| `src/save-rules.js` | What counts as a save, points and lives |
| `src/save.js` | The game |
| `src/save-text.js` | The words, in both languages |
| `src/main.js`, `src/replays.js` | The 3D replay page |
| `src/people.js`, `src/stadium.js`, `src/world.js` | Players, stadium and pitch |
| `tools/` | Blender and Python helpers. `add_fredy.py` and `clean_shirt.py` need the original character file, which is not in this repo |

Built with [Three.js](https://threejs.org), Vite and Claude Code.

## Credits

- Player and crowd models, running and idle motion: [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), MIT License. Kicking motion: [CMU Motion Capture Database](https://mocap.cs.cmu.edu). Full text in `public/players/CREDITS.txt`.
- Font: Sofia Sans Condensed, SIL Open Font License, in `public/fonts/OFL.txt`.

## Use

You are welcome to read the code and learn from it. No open source license is given yet. Fredy Montero's name, likeness and 3D character may not be reused.
