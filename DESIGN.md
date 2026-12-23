# Lanternwing: design brief

An original two-player co-op game for phones. A small flying boat carries the night mail down a channel of lantern-lit
islands. **Helm** (A) and **Spark** (B) roll dice in secret and place them in turn, without talking, to bring her down on
the lagoon. You both win or you both lose. The rules are `src/engine.js`; `tests/rules_test.js` shows every rule at work.

**Everything here is ours**: name, routes, numbers, words, drawings, sound. Don't copy or imitate the board, cards, art,
wording or scenario names of any published game, or any film or studio's characters, craft or places. Don't look them up.

## The rules in short
- 6 bells. Each bell: talk, roll 4 dice each (secret), place them in turn. No talking about dice once they're rolled. The first player alternates.
- **Wings** (one die each, a must): the two add up. Outside the bell's wind band, the boat drifts by the difference: under it to port, over it to starboard. 4 off centre is the reef.
- **Props** (one die each, a must): the gap sets the speed. 0 hovers, 1 to 3 moves one reach, 4 or 5 surges two. Entering a reach with a boat in it, or passing the lagoon, ends the flight.
- **Lamps** (Helm 1, Spark 2 a bell): 1-2 low, 3-4 middle, 5-6 high. Sends off the nearest boat of that signal within 3 reaches.
- **Floats** (Helm, 4, rising numbers) and **straps** (Spark, 4, falling numbers).
- **Shelf** (2 dice, face up): leave a die, or once a bell swap one of yours for one there. A spare die can go overboard.
- **Home** after bell 6: on the lagoon (reach 5), floats and straps done, drift 1 or less, last props gap within the route's calm limit.
- Twists: fog (lamps see 2), gust (band moves 1 at the roll), drift (a late boat at bell 3), heavy (5 straps), dim (Spark has 1 lamp).
- 12 routes in 4 tiers, and a route builder (`E.routeCode`, `E.readRoute`).

## Look
Dusk to deep night over water. Ink blue and plum shadows, warm paper-lantern amber, sea-glass green for "good", coral for danger.
Helm is brass amber (#f2b04a), Spark is sea-glass (#6fd6c0). Type: "Fraunces" for titles, "Figtree" for everything else.
Dice are cream enamel with dark pips. Buttons at least 44 px. Phones first: 393x852 and 360x640, then 820x1180 and 1180x820.
Text: short, plain, says what to do. "Device", not "phone", for the table. Guidance may point at a place, never play for you.

## Files and who owns them
| File | What |
|---|---|
| `src/lanternwing.src.html`, `src/style.css`, `src/ui*.js`, `src/engine.js`, `src/ai.js`, `build.py` | main session |
| `src/world.js`, `tests/world.html` | the 3D scene |
| `src/sfx.js`, `tests/sfx.html` | sound effects and music |
| `src/guide.js`, `src/lessons.js`, `tests/lessons_test.js` | guide and lessons |

All files are folded into one page by build.py: plain scripts sharing one scope, no imports, no network, and never the text `</script`.
Global names already taken: E, P, AI, NET, NEAR, SYNC, SND, ALERT, THREE, $, esc, ic, ui, G, S, V. Wrap each file as `const NAME = (() => {...})();`.

### WORLD (src/world.js; global THREE is r170, same as ../blackwire-duel)
Draws on `#world`, the full-screen canvas behind the page. The page's stations cover about the bottom 45% on a phone, so frame the action in the upper half.
- `init(canvas, {gfx:'auto'|'low'|'high', still:bool})`, `gfx(level)`, `resize()`, `pause(bool)`
- `sync(model, {quiet})`: show this state. model = `{route, tier, pos, end, boats:[string per reach 0..end], drift, bell, bells, look, floats, floatsMax, straps, strapsMax, tw:[], over:null|{ok,how}}`
- `play(fx) -> Promise`: act out one engine fx (`wings, props, move, clear, late, gust, bell, over, roll, put`), at most 1.6 s each, 3.5 s for `over`; `rush()` finishes at once
- `home(ms)`: the title view. `board(ms)`: the playing view. `reachAt(r) -> {x,y}` in page pixels, for labels over the reaches
- Readable at a glance: how many reaches are left, which boats are where and their signal (low, middle, high must differ in shape and height as well as colour), drift, the lagoon.
### SFX (src/sfx.js; WebAudio, made in code)
`init()`, `play(name,{v})`, `music('home'|'flight'|'last'|null)`, `on(bool)`, `musicOn(bool)`, `hold(bool)`. Names: tap, roll, lift, place, no, wings-ok, drift, hover, move, surge, lamp, boat-off, float, strap, shelf, swap, overboard, bell, gust, late, home, lost, turn, join.
### GUIDE and LESSONS
`GUIDE.html({route}) -> string` (sections with ids), `GUIDE.toc`. `LESSONS = [{id,title,seat,route,gid,steps:[{say, at, want, reply}]}]`:
`say` the words, `at` the station to point at (`w p l f s h o roll wind reach shelf dice`), `want` the engine action the player must make (or null: tap to go on), `reply` engine actions the crewmate then makes.
