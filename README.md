# Float or Sink?

A browser-based physics activity on density and buoyancy. Each round a randomly generated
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
is ready, the level is locked for the round, and the result appears more quickly (3 s instead of 6 s)
so the time goes on answering. When time runs out, the score is shown as **correct per minute vs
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
to cycle through fresh water → sea water → mercury. The same object stays on the hook with the new
liquid, and later problems keep that liquid until you change it again or pick a level.

Keyboard: **F** float, **S** sink, **L** change liquid, **N**/**Enter** next, **1–5** change level.

## Hosting on GitHub Pages

It's a static site with no build step:

1. Push this folder to a GitHub repository.
2. Go to **Settings → Pages**, and set **Source** to *Deploy from a branch*, branch `main`, folder `/ (root)`.
3. The activity will be live at `https://<user>.github.io/<repo>/`.

To try it locally, just open `index.html` in a browser, or run `python3 -m http.server`.

## Files

- `index.html`: page layout
- `css/style.css`: styles (light and dark)
- `js/app.js`: problem generator, buoyancy physics, liquid-surface waves, and canvas rendering
