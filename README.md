# Float or Sink?

Browser-based physics activities on density and buoyancy. `index.html` is a menu that links to:

- **Float or Sink?** (`float-or-sink.html`): the prediction game described below.
- **Make It Float, Sink, or Hover** (`make-it-float.html`): a simulation about mass vs. volume, described further down.

## Float or Sink? (the game)

Each round a randomly generated
object (sphere, cube, rectangular/triangular prism, cylinder, cone, or square pyramid) hangs
above a tank. Students predict **Float** or **Sink**. The object then drops in and either bobs to
its equilibrium depth (submerged fraction = ρ_object / ρ_liquid) or sinks at a speed that grows
with how much denser it is than the liquid. The worked solution appears once the object
comes to rest.

## Levels

| Level | Given | Liquid |
|---|---|---|
| 1 | Density (g/cm³) | Fresh water |
| 2 | Mass and volume (g, kg, cm³, mL, L, m³) | Fresh water |
| 3 | Mass and volume | Sea water or mercury |
| 4 | Dimensions and mass (cm or m; g or kg) | Fresh water, sea water, or mercury |
| 5 | Dimensions and mass (in or ft; oz or lb) | Fresh water, sea water, or mercury |

## Timed rounds

Choose a 1-, 2- or 3-minute round and press **Start round**. The clock starts when the first object
is ready, the level is locked for the round, and once an object comes to rest the next one comes in
right away (with auto-advance on), so the time goes on answering. When time runs out, the score is shown as **correct per minute vs
incorrect per minute**. An answer clicked before the buzzer counts even if the object is still
falling. Outside a round, answers are practice and aren't scored.

## Streaks

The round card always shows the current streak (correct answers in a row; 🔥 from 3 up) and the best
streak on the current level. Practice keeps its own streak for each level. A timed round starts a fresh
streak from 0, and the end-of-round box shows the longest streak in that round. The level best counts
streaks from both practice and rounds. Streaks are saved in the browser.

## Notes

All answers are computed from the rounded numbers shown on screen. Objects too close to the
liquid's density (within about 1–2%) are never generated, so every problem has a clear answer.

**Changing the liquid:** before answering, click the sign on the front of the tank (or press **L**)
to cycle through fresh water → sea water → mercury → isopropyl alcohol (0.786 g/cm³). The same object stays on the hook with the new
liquid, and later problems keep that liquid until you change it again or pick a level. The first object
after the page loads is always in fresh water.

Keyboard: **F** float, **S** sink, **L** change liquid, **N**/**Enter** next, **1–5** change level.

## Make It Float, Sink, or Hover (the simulation)

Every object holds the same **100 cm³ of material**. A slider sets the object's **total volume**
(100–2500 cm³); the extra volume is a sealed, empty space in the middle, a scaled copy of the outer
shape. The mass never changes as the object grows, so its average density m ÷ V falls, and once
V > m ÷ ρ_liquid it floats. The slider is linear in *volume*, so the object's size grows like a real
3-D object (as the cube root): going from 100 to 800 cm³ only doubles the radius.

- The tank shows a **cut-away view** (the object sliced in half) so the empty space is visible.
- **Shapes:** sphere, cube, or cylinder (lying on its side).
- **Materials** (g/cm³): balsa 0.16, oak 0.75, ironwood 1.26, polypropylene 0.90, HDPE 0.95,
  polystyrene 1.05, PET 1.38, ice 0.917, concrete 2.40, aluminum 2.70, steel 7.85, lead 11.34, gold 19.3, osmium 22.59 (the densest element).
  Densities aren't shown on the buttons: **right-click** a material (long-press on touch screens) to see it.
  Changing the material keeps the shape and volume, so only the mass changes.
- The panel shows only **Total mass** (set by the material) and **Total volume** (set by the slider).
  There is no float/sink verdict and no marker for where it starts to float: students find that point themselves.
- **Liquids:** isopropyl alcohol (0.786), fresh water, sea water, mercury (buttons, the tank sign, or **L**).
  It always starts in fresh water.
- **Drop it in / Lift it out** (**D**). Once the object is in the tank, changes to volume, material or liquid
  take effect live: grow a steel ball and watch it lift off the floor.
- **Drag the object** anywhere in the tank (it also takes it off the hook). Click and hold anywhere on it and
  an orange **force arrow** appears at its centre: the farther you drag, the longer the arrow and the harder
  the push (a damped spring from the grab point to the pointer). Let go and buoyancy and gravity take over
  again: floaters bob back up, sinkers fall, and a neutrally buoyant object hovers where you left it.
  A sinker hangs a little *less* far below the pointer once it is under the liquid, and a floater needs a
  downward push to hold it under. The hand's stiffness scales with how strongly a floater pushes back
  (ρ_liquid ÷ ρ_object − 1), so within one setup the arrow's length is proportional to the force.
- The **Reference** panel holds the working (mass, volume, average density, comparison with the liquid),
  the object's dimensions and wall thickness, and the liquid densities.

Keyboard: **D** drop/lift, **M** next material (**Shift+M** back), **L** liquid, **+**/**−** volume by 5 cm³.
The **−5 / −1 / +1 / +5** buttons step the volume for fine adjustments near the tipping point.

Very thin walls are drawn at least 3 px thick so they stay visible; the panel shows the true thickness.

## Hosting on GitHub Pages

It's a static site with no build step:

1. Push this folder to a GitHub repository.
2. Go to **Settings → Pages**, and set **Source** to *Deploy from a branch*, branch `main`, folder `/ (root)`.
3. The menu will be live at `https://<user>.github.io/<repo>/` (the game moved from `index.html` to `float-or-sink.html`).

To try it locally, just open `index.html` in a browser, or run `python3 -m http.server`.

## Files

- `index.html`, `css/home.css`: activity menu
- `css/nav.css`: the "All activities" link
- `float-or-sink.html`: game page layout
- `css/style.css`: styles (light and dark), shared by all pages
- `js/app.js`: game problem generator, buoyancy physics, liquid-surface waves, and canvas rendering
- `make-it-float.html`, `css/make-it-float.css`, `js/make-it-float.js`: the simulation
