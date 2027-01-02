# Lanternwing

A two-player co-op dice game for phones. You fly a paper-winged mail boat home through six bells of the night, one of you
at the **Helm**, the other the **Spark**. Talk before you roll. Once the dice are down, no talking about dice.
Get home together, or not at all.

**Play:** https://jeremyeic.github.io/lanternwing/

An original game: its rules numbers, routes, words, pictures and sounds are its own.

## A bell
Each of you rolls four dice in secret, then you take turns placing one.
- **Wings** (one each): the total should land in the wind's band. Whatever is outside it pushes you off course.
- **Props** (one each): how far apart they are is how far you go: 0 stays put, 1 to 3 goes one reach, 4 or 5 goes two.
- **Lamps**: signal the boats ahead out of the way, by low, middle or high light.
- **Floats** (Helm) must rise, **straps** (Spark) must fall.
- **Shelf**: leave a die, and once a bell swap one of yours for it.

Land at the lagoon on the last bell with floats down, mail strapped, on course and with the props calm.

## Ways to play
Played-through lessons, a computer crewmate (three levels; it never sees your dice), one device passed between you, two devices
online with a code, nearby in the Pocket Table app, by sound, and a spare device as the table that never shows a die in hand.
Twelve routes in four tiers, a route builder that test-flies your route to say how hard it is, a logbook and turn alerts.

## Work on it
`src/` is the source, `python3 build.py` (needs Pillow) writes `index.html`, `sw.js`, the manifest and icons at the root, which
GitHub Pages serves. Don't edit those by hand. `DESIGN.md` says who does what.

| File | What it is |
|---|---|
| `src/engine.js` | the rules and routes, no page needed |
| `src/ai.js` | the computer crewmate |
| `src/lanternwing.src.html` | the page, move codes and the links between devices |
| `src/world.js`, `src/sfx.js` | the 3D scene, sound and music |
| `src/guide.js`, `src/lessons.js` | the guide and the lessons |
| `src/ui1.js` to `ui3.js`, `src/style.css` | everything you tap |

NET, NEAR, SYNC, SND and ALERT in the page are shared with the other games: change their masters, not this copy.

## Tests
- `python3 tests/run_engine.py` rules, move codes, random flights; `python3 tests/run_engine.py balance [level] [flights]` how often each route is won
- `python3 tests/run_lessons.py` every lesson step is a legal move and says what happens
- `tests/e2e.py` (needs Playwright) two devices, the table, seats, no internet, alerts, one device; `tests/sideways.py` the picture when it is opened with an iPhone already sideways; `tests/shots.py` and `tests/sheets.py` take pictures
- `tests/rest.py` a flight nobody touches: fewer pictures after 20 seconds, none after a minute, and back at once with a touch or a move; `real` also waits the minute out with two devices
