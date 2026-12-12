# Cal Poly San Luis Obispo in 3D

![The Robert E. Kennedy Library in the 3D campus model, with hills behind](docs/hero.jpg)

A model of the Cal Poly SLO campus and the hills around it that you can explore in your web browser.
It is built from real map, elevation and aerial photo data.

## Quickstart

You run it on your own computer. No programming experience is needed.

### 1. Install Node.js

Download the "LTS" version from [nodejs.org](https://nodejs.org) and install it.

### 2. Download this project

On the [GitHub page](https://github.com/socratic-irony/cal-poly-simulation), click the green **Code** button,
then **Download ZIP**. Unzip the file.

### 3. Open a terminal in the project folder

* **Mac:** open the Terminal app, type `cd ` (with a space after it), drag the unzipped folder onto the window, and press Return.
* **Windows:** open the unzipped folder in File Explorer (the one that contains `package.json`), click the address bar, type `cmd`, and press Enter.

### 4. Install and start

Type this and press Enter. You only need to do it the first time; it can take a minute or two.

```bash
npm install
```

Then type this and press Enter:

```bash
npm run dev
```

### 5. Open it in your browser

Go to **http://127.0.0.1:5173** (Chrome, Edge, Firefox or Safari). The campus can take a little while to load.

Keep the terminal window open while you explore. When you are finished, click the terminal window and press `Ctrl` + `C`.

Next time, you only need steps 3 and 5 and the `npm run dev` command.

## Getting around

| To do this | Do this |
|---|---|
| Look around | Drag with the mouse |
| Slide the view | Right-click and drag |
| Zoom | Scroll |
| See a building's name | Click the building |
| Fly a plane | Click **Fly plane** beside **Walk mode**. See [Flight controls](#flight-controls). |
| Walk on the ground | Press `G` (press `G` again to go back) |
| Move while walking | `W` `A` `S` `D` or the arrow keys; hold `Shift` to run |
| Fly while walking | Press `F`, then `Space` to go up and `C` to go down |
| Take a guided tour | Press `T` |
| Hide or show the buttons | Press `H` |

The bar at the bottom jumps to landmarks and changes the time of day and the season.

## Flight controls

You start airborne south of campus, heading north at about 66 knots. A chase camera follows your green-and-gold trainer. For a first pass over campus, leave the throttle at 60% and keep the gold dot near the center of the steering circle.

![A green-and-gold trainer banking right over campus with the flight instruments visible](docs/flight.jpg)

| Control | What it does |
|---|---|
| Move the mouse left or right | Bank and turn. Move farther from center for a tighter turn. |
| Move the mouse up or down | Climb or descend. Return to center to level out. |
| Hold `W` or `S` | Increase or decrease throttle. Release the key to keep the setting. |
| `R` | Restart the approach from south of campus. |
| `Esc` | Exit flight and return to orbit mode. |

The instruments show airspeed in knots, altitude in feet above ground level (AGL), compass heading, and throttle percentage. Watch your speed in climbs and steep turns. If the plane slows too much, it lowers its nose to recover. Center the mouse and hold `W` to add power.

The simulator helps you clear terrain and buildings and turns you back toward campus near the edge of the map.

## If something goes wrong

* **"command not found" or "npm is not recognized":** install Node.js (step 1), then close the terminal and open a new one.
* **"Could not read package.json":** the terminal is in the wrong folder. Repeat step 3.
* **"Port 5173 is already in use":** it is probably already running in another terminal window. Use that one, or close it first.
* **It runs slowly:** open http://127.0.0.1:5173/?q=low instead.

## More

* [Technical notes](TECHNICAL.md): data sources, accuracy, how to rebuild the data, and the code layout
* [Credits](CREDITS.md): where the data, textures and photos come from

## License

The code is released under the [MIT License](LICENSE). Third-party data, textures and photos keep their own licences; see [CREDITS.md](CREDITS.md).
