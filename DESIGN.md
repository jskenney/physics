# Physics Workshop — Design Interpretation and Build Plan

**Status:** reviewed; decisions recorded in section 14. Nothing has been built yet.
**Source:** [`docs/SPECIFICATIONS.md`](docs/SPECIFICATIONS.md) ("the brief"). Section references like *§5* point into it.

This document says how I read the brief, what I propose to build first, what I
propose to defer, and the technical design I would build it on. Section 14
records the decisions made in review.

---

## 1. What we are building

A web game where you **draw a shape and it becomes a physical object**. You use
drawn objects and mechanical parts (wheels, hinges, ropes, springs, motors) to
solve open-ended puzzles and to build freely in a sandbox.

The core loop from the brief is the product: **Imagine → Draw → Build → Simulate
→ Observe → Discover → Improve.** Everything else (modes, campaign, science lab)
is a different framing of that same loop on the same systems.

### How I read the brief

1. **The drawing engine is the product.** If drawing a ramp and rolling a ball
   down it does not feel good with a mouse, nothing else matters. It gets the most
   time and the earliest testing.
2. **The brief describes a multi-release product, not a first release.** It lists
   9 game modes, ~29 component types, 8 worlds and 120 levels, and also says
   (§3.12, §11, §20) to prefer fewer polished systems, to ship 20–25 real levels
   first, and to unlock things only when their physics exists. I take the second
   instruction as binding and treat the long lists as the roadmap.
3. **"Every visible feature must work" (§3.9) is a hard rule.** A mode, tool or
   component does not appear in the UI until it is functional and tested. The
   menu grows milestone by milestone.
4. **An original game in the draw-to-physics genre.** The brief names several
   existing games as inspiration and also says not to copy them. We share the
   genre mechanic (drawings become physics objects) and nothing else: the name,
   art style, characters, levels and interface are our own.
5. **"Artifact environment" means a static website.** The brief was written for a
   sandboxed artifact. You have asked for a web game in a GitHub repo, so I read
   those cautions as: no runtime CDN or network dependencies, everything bundled,
   storage via the browser with JSON export as backup.

### Naming

The game is called **Physics Workshop**.

### Platform priority

1. **Desktop and laptop browsers** (mouse, trackpad, keyboard). This is the
   primary target for layout, controls, performance and testing.
2. **Android tablets and iPads** (touch, stylus). Supported and tested, but
   secondary.
3. **Phones.** Stretch goal: the game should load and be usable, with no
   promise of comfort.

---

## 2. Scope: first release vs. roadmap

### First public release ("v1") — end of Milestone 3

| Area | Included in v1 |
| --- | --- |
| Drawing | Freehand (open + closed), line, rectangle, circle, polygon; eraser; select / move / rotate / resize / duplicate; colour; thickness |
| Drawing assistance | Straight-line assist, circle correction, endpoint snapping, grid snapping (all optional toggles) |
| Object kinds | Dynamic, fixed, decorative; visually distinct |
| Physics | Gravity, friction, restitution, density, stacking, sleeping, fast-object tunnelling protection, speed control, single step |
| Materials | Wood, steel, stone, rubber, foam, ice (behavioural differences, tested) |
| Components | Ball, weight, wheel + axle, pivot/hinge, fixed joint, anchor, rope, spring, motor |
| Modes | **Adventure** (24 levels, 3 worlds), **Sandbox**, **Marble Run Studio**, **Inventor Workshop** |
| Sim controls | Build mode, Live Draw mode, play / pause / reset / restart / slow motion / step, undo / redo, clear |
| Persistence | Progress, settings, saved scenes and inventions in browser storage; JSON export / import |
| UI | Desktop browser first; tablets supported; phones a stretch goal; zoom / pan; keyboard shortcuts; 3 complexity levels; 3 themes |
| Feedback | Synthesized sound effects, completion celebration, hints |
| Accessibility | Reduced motion, high contrast, sound toggles, large touch targets, non-colour-only indicators |

### Roadmap (after v1, in this order)

| Milestone | Adds |
| --- | --- |
| M4 | Chain Reaction Workshop, Engineering Challenges, Rescue Missions, Level Creator, blueprint library with thumbnails, breakable materials (cardboard, glass), trapdoors, launchers, trampolines, one-way gates, conveyors, sensors + switches |
| M5 | Science Lab, measurement overlays (vectors, centre of mass, traces, graphs), simulation rewind, wind / fans / thrusters, magnets, buoyancy, gears, pulleys, pistons / sliders, visual automation ("WHEN … THEN …"), Worlds 4–8 as their physics lands |
| M6 | Remaining themes, music, narration, local profiles, turn-taking play, performance and onboarding polish |

### Things I propose **not** to do, or to do differently

- **120 levels is a capacity target, not a commitment.** The level format and
  world map support it; content is added only when it is distinct and tested.
- **Fabric / soft materials** (§7 "advanced") are out of scope. Rigid-body
  engines do them poorly and they would compromise stability.
- **Narration** uses the browser's built-in speech synthesis if we do it at all.
  Its quality varies by device, so it is M6 and optional.
- **Creativity is not auto-judged** (§13 agrees). Achievements are measurable:
  "solved with ≤ 3 objects", "solved using a motor", "solved 3 different ways"
  (different component sets), "chain of 5 distinct events".
- **Simulation rewind is view-only and bounded** (last ~30 s). You can scrub and
  watch; you cannot resume physics from the middle of a recording.
- **No online features.** No accounts, analytics, ads, or network calls.

---

## 3. Technology choices

| Concern | Choice | Why |
| --- | --- | --- |
| Language / build | TypeScript, Vite; **built and published automatically** | Type safety for a large codebase; see "Build and deployment" below |
| Physics | **Planck.js** (Box2D port, bundled from npm) | See below |
| Rendering | Canvas 2D for the world; DOM / SVG for menus and toolbars | Canvas suits textured crayon strokes; DOM gives accessible, responsive UI cheaply |
| UI layer | Preact + signals | ~4 kB, component reuse, no heavy framework |
| Input | Pointer Events (with coalesced events for smooth strokes) | One path for finger, stylus, mouse |
| Audio | Web Audio, synthesized | No asset downloads; small |
| Storage | IndexedDB (scenes, inventions) + localStorage (settings), JSON export / import | Works on any static host |
| Tests | Vitest (unit + headless physics), Playwright (real pointer input in Chromium) | See §11 |
| Hosting | GitHub Pages, deployed by a GitHub Action on every push to `main` | Free, static, matches the repo |

### Build and deployment

There is a build step, but nobody runs it by hand. A GitHub Actions workflow
runs on every push to `main`: it installs dependencies, runs the tests, builds
the site, and publishes it to GitHub Pages. If the tests fail, the live site is
left as it was.

- The built output is not committed; the repo holds source only.
- The whole site is static files served from Pages. No server, no runtime
  downloads from other sites.
- For anyone working locally, `npm install` then `npm run dev` gives a live
  preview. That is optional and not needed to publish.
- **One-time setup on your side:** in the repo's Settings → Pages, set the
  source to "GitHub Actions". I cannot change that setting from here.

### Why Planck.js over Matter.js and Rapier

The brief (§6) asks me to choose an established engine and verify it works. The
game's hardest requirements are stable stacking, joints that do not explode,
marbles that roll smoothly on drawn tracks, and fast objects that do not tunnel.

- **Planck.js** is a JavaScript port of Box2D. It has the full joint set this
  design needs (revolute with motor and limits, weld, distance with spring,
  rope, prismatic, wheel, pulley, gear), continuous collision for fast bodies,
  sleeping, solid stacking, and per-contact hooks that make conveyors, one-way
  gates and breakable parts straightforward. Pure JS, no WASM loading step.
- **Matter.js** is friendlier but its constraints are soft, stacking is
  jittery, and it has no continuous collision detection. Those are exactly the
  failure modes §21 tells us to prevent.
- **Rapier** is fast and robust but ships as WASM, and lacks gear and pulley
  joints. Reasonable fallback if Planck performance disappoints.

The engine sits behind a `PhysicsAdapter` interface (§5.1 below), so swapping it
later touches one module. **Milestone 0 includes a spike that proves the choice**
(stack of 10 boxes at rest, marble on a drawn curve, motorised car, 200-body
scene at 60 fps on an ordinary laptop, with a tablet check) before anything is built on top of it.

---

## 4. The drawing engine

This is the highest-risk, highest-value system.

### 4.1 Stroke pipeline

```
pointer events → sample → smooth → simplify → classify → validate → build shape → body
```

1. **Sample.** Collect pointer positions (including coalesced events) in world
   coordinates, enforcing a minimum spacing so slow strokes do not flood points.
2. **Smooth.** Light smoothing to remove finger jitter without rounding
   intentional corners.
3. **Simplify.** Ramer–Douglas–Peucker with a tolerance tied to stroke thickness
   and zoom. Typical result: 10–40 points per stroke.
4. **Classify.**
   - *Closed* if the endpoints are near each other relative to stroke length
     (or the stroke crosses its own start). Closed strokes become **solids**.
   - Otherwise *open*. Open strokes become **thick lines** (ramps, hooks, tracks).
   - If shape recognition is enabled: near-straight → line, near-circular →
     circle, near-rectangular → rectangle. Always optional, always undoable
     back to the raw stroke.
5. **Validate.** Reject or repair: too short, too small an area, too many
   points, zero-length segments, collinear runs.
6. **Build collision geometry.**
   - *Closed:* resolve self-intersections by keeping the outer outline, then
     decompose the (possibly concave) polygon into convex pieces within the
     engine's vertex limit. All pieces are fixtures on **one compound body**, so
     mass and centre of mass come out correctly from the true area.
   - *Open, fixed:* the outline of the thick stroke as one closed loop (both
     sides, rounded ends and corners), at the drawn thickness. The engine test
     in M0 showed this matters: a row of overlapping boxes makes fast marbles
     hop at the joins, while a single outline rolls smoothly.
   - *Open, moving:* one thin box per segment plus a circle at each joint, at
     the drawn thickness, because outline loops carry no mass.
7. **Fallback.** If decomposition fails, the stroke falls back to its convex
   hull, and if that fails it is rejected with a gentle "scribble poof"
   animation. A bad drawing never produces an invisible or unstable body.

### 4.2 Visual vs. physical geometry

Each drawn object keeps **two representations**: the lightly smoothed original
stroke for rendering (so it still looks like *your* drawing) and the simplified
geometry for collision. Both are stored in body-local coordinates and move
together. A debug overlay (Master Inventor) draws the collision outline so any
mismatch is visible and testable.

### 4.3 Guard rails

- Minimum size and minimum mass for dynamic bodies; maximum velocity clamp.
- Per-scene caps on bodies and fixtures, with a friendly message near the limit.
- New dynamic objects drawn overlapping existing ones are allowed (it is how you
  wedge things) but are depenetrated gently rather than exploding.
- Small fast bodies (marbles) use continuous collision.

### 4.4 Object kinds

| Kind | Behaviour | Look |
| --- | --- | --- |
| Dynamic | Falls, collides | Solid crayon fill |
| Fixed | Collides, never moves | Hatched fill + small pin marks |
| Decorative | No physics | Lighter, pencil-only outline |

Selected by a three-way toggle on the toolbar, changeable later in the inspector.

---

## 5. Architecture

### 5.1 Modules

```
src/
  core/          app state, event bus, schema versions
  physics/       PhysicsAdapter interface + Planck implementation
  scene/         scene document model, serialization, migrations
  drawing/       stroke pipeline, shape tools, assists
  construction/  joints, component registry, attach / snap logic
  materials/     material registry
  sim/           fixed-step loop, speed control, recording
  objectives/    goal predicates + evaluator
  render/        canvas renderer, crayon brush, themes, overlays
  input/         pointer / gesture manager, camera
  audio/         synthesized sound manager
  modes/         mode configs (adventure, sandbox, marble, workshop, …)
  levels/        level data + world map + reference solutions
  save/          storage, export / import
  ui/            menus, toolbar, inspector, HUD (Preact)
```

Rules that keep it extensible (§3.10, §19):

- **Rendering, input, physics, scene data and app state never import each
  other's internals.** They communicate through the scene document and events.
- **A game mode is a configuration, not a code path.** A mode supplies: scene
  source, allowed tools / materials / components, objectives, budget rules, and
  HUD options. Sandbox is "everything allowed, no objective"; an adventure level
  is "this scene, these tools, this goal".
- **Materials and components are registry entries.** Adding "magnet" means
  adding one definition (properties, icon, renderer, optional per-step
  behaviour), not editing the core.

### 5.2 The scene document is the single source of truth

A scene is a plain, versioned JSON document:

```jsonc
{
  "schema": 1,
  "world":   { "gravity": [0, -9.8], "bounds": [...], "theme": "sketchbook" },
  "bodies":  [ { "id", "kind", "material", "shapes", "stroke", "pose", "props" } ],
  "joints":  [ { "id", "type", "a", "b", "anchors", "params" } ],
  "parts":   [ { "id", "type": "motor", "target", "params" } ],
  "goals":   [ { "type": "bodyInZone", "body": "ball", "zone": "star" } ],
  "rules":   { "tools": [...], "materials": [...], "budget": {...}, "noDrawZones": [...] }
}
```

- **Build mode edits the document.** The physics world is *derived* from it.
- **Play** instantiates a fresh physics world from the document.
- **Reset** throws the world away and re-derives it. This is why resetting can
  never lose your construction (§9), by construction rather than by care.
- **Undo / redo** is a history of document snapshots (structurally shared, so
  cheap). It is separate from simulation state, as §9 requires.
- **Live Draw** adds the new object to both the running world and the document
  at the pose it was drawn, so it survives reset and is undoable.
- **Save / load / export / blueprints / custom levels** are all this one format.
  Schema migrations run on load.

### 5.3 Simulation loop

Fixed timestep (60 Hz physics, sub-stepped solver) driven by an accumulator, so
behaviour is identical on 60 Hz and 120 Hz displays and reference solutions
replay deterministically enough to test. Speed control scales how many steps run
per frame (0.25× to 2×); single-step runs exactly one. Rendering interpolates
between steps.

### 5.4 Objectives

Goals are declarative predicates evaluated against real physics state each step:

`bodyInZone` · `bodiesTouch` · `allInContainer(n)` · `restingFor(seconds)` ·
`heightAbove` · `distanceTravelled` · `survives(maxImpulse)` (fragile cargo) ·
`eventCount(n)` (chain reactions) · `switchSequence` · `withinBudget`

Most require the condition to **hold for a short time** (e.g. the ball rests in
the cup for 1 s) to avoid false wins from fly-bys (§21). Levels can combine
goals and mark some as optional stars.

---

## 6. Materials

Starting values, to be tuned by test. These are a *game model*, not real-world
constants, and the UI will not claim otherwise (§7).

| Material | Density | Friction | Bounce | Notes |
| --- | --- | --- | --- | --- |
| Wood | 0.6 | 0.5 | 0.2 | Default |
| Steel | 7.8 | 0.4 | 0.1 | Heavy |
| Stone | 2.6 | 0.8 | 0.05 | Heavy, grippy |
| Rubber | 1.1 | 0.9 | 0.8 | Bouncy |
| Foam | 0.1 | 0.6 | 0.3 | Very light |
| Ice | 0.9 | 0.02 | 0.05 | Slippery |
| Cardboard (M4) | 0.2 | 0.5 | 0.1 | Breaks under load |
| Glass (M4) | 2.5 | 0.2 | 0.1 | Shatters on impact |

Each material has its own crayon texture and icon shape (not colour alone).
Breaking (M4) is driven by contact impulse exceeding the material's strength;
the body splits along its existing convex pieces. Master Inventor exposes
density / friction / bounce / fixed sliders per object.

---

## 7. Mechanical components

Every component maps to real engine behaviour. Nothing decorative ships.

| Component | Implementation | Milestone |
| --- | --- | --- |
| Ball, weight, beam | Prefab bodies | M1 |
| Pivot / hinge, axle | Revolute joint | M3 |
| Wheel | Circle body + revolute joint | M3 |
| Fixed joint | Weld joint | M3 |
| Anchor | Joint to the world | M3 |
| Rope | Chain of short links + max-length limit | M3 |
| Spring | Distance joint with stiffness / damping | M3 |
| Motor | Revolute joint motor (speed, torque, direction) | M3 |
| Lever, seesaw | Template: beam + pivot | M3 |
| Trampoline, launcher, trapdoor, one-way gate, conveyor | Contact hooks / joints | M4 |
| Switch, sensor, timer | Sensor fixtures + signal wiring | M4 |
| Fan, thruster, magnet | Per-step force fields | M5 |
| Gear, pulley, piston, slider, brake | Gear / pulley / prismatic joints | M5 |

**Attaching:** drag a component onto the canvas; valid attachment points on the
bodies beneath it highlight; dropping over two overlapping bodies joins them,
over one body joins it to the background. Works identically on freehand shapes.

**Assemblies / blueprints:** a selection of bodies + joints saved as a scene
fragment. Starter set for v1: simple car, seesaw, pendulum, catapult. Bridge,
crane, marble launcher and motorised platform follow in M4.

---

## 8. Game modes in v1

**Sandbox.** Blank page, all tools, adjustable gravity, a handful of example
scenes to take apart. Save / load scenes.

**Adventure.** 24 levels across three worlds (list in §9). World map as a
sketchbook spread; finishing a level unlocks the next two, so one stuck level
never blocks progress. Each level stores best solutions and earned stars.

**Marble Run Studio.** Sandbox configuration tuned for tracks: marble dispenser
with multi-marble and timed release, catcher / goal cup, smooth-track drawing
on by default. Funnels, loops and branches are drawn, not placed. Elevators and
gates arrive with motors (M3) and switches (M4).

**Inventor Workshop.** Component-focused sandbox with templates (car, seesaw,
catapult, pendulum) and short build prompts ("make a car that climbs the hill").

Modes added later appear on the menu only when playable.

---

## 9. Adventure: the first 24 levels

Every level must have **at least two materially different solutions**, each
recorded as a reference solution and replayed in automated tests (§11).

### World 1 — Doodle Meadows (drawing, gravity, ramps)

| # | Working title | Idea | Two of the ways to solve it |
| --- | --- | --- | --- |
| 1 | First Mark | Ball on a ledge, star just below | Draw anything that nudges it; draw a ramp |
| 2 | Downhill | Star far to the right | Long ramp; staircase of blocks |
| 3 | Mind the Gap | Small pit between ball and star | Bridge line; fill the pit |
| 4 | Up and Over | Wall in the way | Ramp over; drop a weight to launch from a slope |
| 5 | Heavy Drawing | Ball must be pushed uphill slightly | Drop a big shape behind it; draw a wedge under it |
| 6 | Curveball | Star under an overhang | Curved chute; bounce off a drawn wall |
| 7 | Catch! | Ball falls; land it in a cup | Funnel; deflector plank |
| 8 | Two Stars | Collect both stars in one run | One long track; two separate drops |
| 9 | Slippery | Ice floor, ball overshoots | Draw a stopper; draw a bowl |
| 10 | Bounce House | Star high up, rubber available | Rubber pad; tall ramp + drop weight |

### World 2 — Tinker Town (wheels, hinges, levers)

| # | Working title | Idea | Two of the ways to solve it |
| --- | --- | --- | --- |
| 11 | Wheels On | Deliver a crate down a road | Draw a cart; draw a sled on a ramp |
| 12 | Seesaw | Lift the ball onto a shelf | Lever + drop weight; ramp + rolling weight |
| 13 | Swing | Knock the ball with a pendulum | Hinged hammer; drop a block instead |
| 14 | Drawbridge | Lower a hinged bridge for a cart | Weight on the bridge; knock out its prop |
| 15 | Hill Climber | Motor car over a bump | Big wheels; long wheelbase; build a ramp |
| 16 | Flinger | Launch ball over a tall wall | Catapult; spring launcher |
| 17 | Special Delivery | Carry fragile cargo downhill | Cushioned cart; gentle long ramp |
| 18 | Clockwork | Motor must tap three bells | Spinning arm; cam pushing a ball along |

### World 3 — Bridgewood Valley (structures, ropes, counterweights)

| # | Working title | Idea | Two of the ways to solve it |
| --- | --- | --- | --- |
| 19 | Plank Bridge | Cart must cross a ravine | Beam + supports; arch from below |
| 20 | Hang On | Wide gap, anchors above | Rope-suspended deck; cantilever with counterweight |
| 21 | Counterweight | Raise a platform with cargo | Rope over a peg + weight; lever |
| 22 | Tower Time | Reach a high star, hold 3 s | Stack blocks; braced frame |
| 23 | Rope Swing | Swing the ball across | Rope pendulum; bridge it anyway |
| 24 | The Crossing | Fox must reach the far bank | Bridge; raft-like cart on a rope; ramp jump |

Level 24 previews Rescue Missions: the fox is a physical body with a goal zone,
not a scripted animation (§10.G).

**Hints** are three-step and optional: a nudge ("what could the ball roll
on?"), a ghost sketch of one possible shape, then a full example solution the
player can watch. Hints never cost anything.

---

## 10. Look, feel, and interface

### 10.1 Art direction

An illustrated sketchbook, generated procedurally so it stays crisp at any zoom
and needs no large image assets:

- **Paper:** warm off-white with subtle generated grain, drawn once to an
  offscreen canvas and tiled.
- **Crayon strokes:** each stroke is stamped along its path with a grainy brush
  texture, slight width and opacity variation, and a waxy edge. Fills are loose
  hatching inside the outline rather than flat colour.
- **Level scenery:** hand-drawn-style SVG (hills, trees, water, the fox) in a
  restrained pencil-and-watercolour palette that sits visually *behind* play
  objects so interactive things always read first.
- **UI:** paper-tab toolbars, pencil-drawn icons, one display typeface with a
  hand-lettered feel plus one highly readable body face (both open-licensed and
  bundled). No emoji icons, no glass effects, no dashboard cards.
- **Motion:** squash on impact, chalk-dust puffs on collisions, a star that
  "inks in" on completion. All disabled under reduced motion.

Themes are token sets (paper, ink, grid, palette). v1: **Classic Sketchbook,
Graph Paper, Chalkboard**. Blueprint, Whiteboard, Watercolour and Dark Lab in M6.

### 10.2 Play screen layout (desktop; tablet landscape uses the same layout)

```
┌──────────────────────────────────────────────────────────────┐
│ ‹ Menu   Goal: get the ball to the star        ? Hint   ⚙   │
├───┬──────────────────────────────────────────────────────┬───┤
│ T │                                                      │ P │
│ o │                                                      │ a │
│ o │                    CANVAS                            │ r │
│ l │                                                      │ t │
│ s │                                                      │ s │
├───┴──────────────────────────────────────────────────────┴───┤
│  ↶ ↷      ▶ Play   ⟲ Reset   ½×   ▸| Step      🗑 Clear      │
└──────────────────────────────────────────────────────────────┘
```

(Symbols above are placeholders for drawn icons.) Both side rails collapse to a
thin tab; the canvas takes everything left over. The inspector appears as a
small popover next to a selected object, not as a permanent panel. On narrow
screens the rails become a single bottom sheet.

### 10.3 Complexity levels

| | Little Inventor | Explorer | Master Inventor |
| --- | --- | --- | --- |
| Tools | Crayon, eraser, ball, 3 colours | All drawing tools, materials, components | + precise numeric controls, snapping options |
| Labels | Icons only, large | Icons + short labels | Icons + labels + values |
| Assists | Shape recognition and snapping on | Optional | Optional, plus grid / angle settings |
| Extras | Big undo, auto-recover | Hints, explanations | Property sliders, debug / measurement overlays |

A setting, changeable at any time; it never locks content.

### 10.4 Input and camera

- **Mouse (primary):** left button uses the active tool; wheel zooms at the
  cursor; middle-drag, right-drag or space-drag pans. Trackpad scroll and
  pinch both zoom (browsers cannot reliably tell a trackpad from a wheel).
- **Keyboard:** space play / pause, R reset, Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z
  undo / redo, Delete removes the selection, Ctrl/Cmd+D duplicates, number keys
  pick tools, Esc cancels the current stroke. Shown in tooltips.
- **Touch / stylus (secondary):** one finger or stylus uses the active tool;
  two fingers pan and pinch-zoom. A second finger landing mid-stroke cancels
  the stroke rather than committing a stray line.
- Browser scrolling, pull-to-refresh and page zoom are suppressed on the canvas.
- All input goes through one screen→world transform in the camera module, which
  is what the "draw while zoomed and panned" tests exercise.
- Touch targets are at least 44 px; 56 px in Little Inventor.

### 10.5 Sound

Synthesized with Web Audio: soft crayon scratch while drawing (pitch follows
speed), wooden / metallic / rubbery knocks scaled by impact strength and
rate-limited so piles do not machine-gun, rolling rumble for marbles, a gentle
chime on completion. Separate sound and music toggles; music itself is M6.

---

## 11. Testing and quality

Testing is part of each milestone, not a phase at the end.

| Layer | Tool | Covers |
| --- | --- | --- |
| Unit | Vitest | Stroke pipeline (closure, simplification, decomposition, degenerate input), serialization round-trips and migrations, objective predicates, undo history |
| Headless physics | Vitest + Planck (no browser) | Stacking stays at rest; ball rolls a drawn ramp without snagging or tunnelling; joints stay bounded; material ordering (ice slides further than stone, rubber bounces higher than wood) |
| **Level solvability** | Headless replay | Every level's ≥ 2 reference solutions reach the goal; an *empty* attempt does **not** (guards against false completion) |
| End-to-end | Playwright, real pointer events | Each item in the brief's §21 list: draw straight / curved ramp, closed irregular shape, bridge a gap, wheel on chassis, hinge, spring, motor, reset keeps construction, undo / redo, save / restore, draw while zoomed and panned, window resize, scribble / huge stroke handling, 200-object scene, mode switching |
| Performance | Scripted scenes | Frame time budget at 100 / 200 / 400 bodies |
| Manual | Desktop browsers (Chrome, Firefox, Safari, Edge); then iPad and Android tablet | Feel of drawing, multi-touch behaviour, readability |

CI (GitHub Actions) runs type-check, unit, headless physics, level solvability
and the Playwright suite on every push to `main`, and publishes to GitHub Pages
only when green. Playwright also runs the touch tests with emulated touch input.

In progress reports I will distinguish **executed tests** from **reasoning**,
as §21 asks. I can test desktop browsers directly. Touch feel on a real tablet
is the one thing I cannot verify myself and will need you for.

---

## 12. Milestones

Work is pushed directly to `main`; each push that passes its tests goes live.
Each milestone ends with a short review with you.

| # | Milestone | Delivers | Done when |
| --- | --- | --- | --- |
| **M0** | Foundations | Repo scaffold, CI, Pages deploy, physics-engine spike, scene schema v1, camera + input skeleton | Spike criteria in §3 pass; empty canvas pans and zooms in a desktop browser, live on Pages |
| **M1** | Draw and simulate (brief Phase 1) | Stroke pipeline, shape tools, object kinds, 6 materials, build / play / reset / step / speed, Live Draw, undo / redo, select / move / rotate / resize / duplicate / erase, crayon renderer, Sandbox, save / load / export | You can draw a ramp, a bowl and a blob, drop balls on them, reset, undo, zoom and reload without surprises |
| **M2** | Puzzle game (brief Phase 2) | Objective evaluator, level format, World 1 (10 levels), hints, completion flow, world map, progress saving, main menu, sound effects, complexity levels, first achievements | World 1 is fun start to finish for a first-time player; all reference solutions pass |
| **M3** | Mechanical workshop (brief Phase 3) → **v1** | Wheels, hinges, welds, anchors, ropes, springs, motors, attach UX, starter blueprints, Worlds 2–3 (14 levels), Inventor Workshop, Marble Run Studio, themes, accessibility pass | Full §21 checklist passes in automated tests |
| **M4** | Creative modes (Phase 4) | Chain Reactions, Engineering Challenges, Rescue Missions, Level Creator, blueprint library, breakables, sensors / switches and M4 components | Each new mode has real content and tests |
| **M5** | Education and advanced (Phase 5) | Science Lab, overlays, rewind, forces (wind, magnets, buoyancy), gears / pulleys / pistons, visual automation, further worlds | Each world unlocks only with its physics |
| **M6** | Polish (Phase 6) | Remaining themes, music, narration, profiles, turn-taking, onboarding, performance | — |

M0–M3 are the committed plan. M4–M6 will be re-planned after v1 based on what
playing it teaches us.

---

## 12a. Build log: where the build differs from the plan

**Milestone 1 (drawing and sandbox)**

- **Rolling resistance added.** The engine lets a ball roll on flat ground
  forever. Anything touching a surface now loses a little spin each moment, so
  balls coast and then stop. Later "rests in the cup" goals depend on this.
- **Saving uses the browser's local storage only** (not IndexedDB as well).
  Scenes are small, and it keeps saving simple and immediate. Revisit if
  thumbnails or large libraries need more room.
- **The interface is plain TypeScript, without Preact** so far. It is one
  toolbar module; Preact comes in with the menus in Milestone 2 if it earns it.
- **Opening a scene or example is an ordinary undoable edit**, so there are no
  "are you sure?" prompts: Undo brings the previous page back.
- **Endpoint snapping moved to Milestone 3**, where it matters for attaching
  joints. Tidy shapes (straight lines, round circles) and grid snapping are in.
- **Not yet done from the Milestone 1 list:** none of the core items. Sound,
  themes and the three complexity levels remain in Milestones 2 and 3 as planned.

**Milestone 2 (puzzle game)**

- **World 1 differs in detail from the table in §9.** In Adventure everything
  the player draws is a moving object (nothing floats), so each puzzle was
  rebuilt around what can actually be propped, leaned or dropped. Titles and
  ideas are the same; the recorded solutions are the ones in
  `src/levels/world1.ts`, and each puzzle has two that the tests replay.
- **Hills end in a small step down.** A plank lying on a ledge makes a lip the
  ball cannot climb, so slopes finish with a low shelf: the ball drops onto
  whatever the player rests there.
- **Slippery things stay slippery.** The engine's usual friction blend made
  ice grip a wooden ball. Now the more slippery surface wins when one of the
  two is ice-like.
- **Two goal types so far:** touch a star, and stay calmly inside a zone for a
  moment. Both are judged from the real simulation every physics step.
- **Unlocking:** the first puzzle is open; solving one opens the next two.
- **Achievements are all countable things** (puzzles solved, fewest drawings,
  fastest run, solved without hints, things drawn). None judge creativity.
- **Complexity levels are a first version.** Little Inventor shows four tools
  with larger buttons, always tidies shapes and hides stepping, speed and line
  options. Master Inventor adds each material's numbers and a step counter.
  Numeric property sliders and measuring overlays come with Milestone 3.
- **Sound is knocks, a pop for each drawing, and chimes for stars and solved
  puzzles.** The crayon scratch while drawing is not in yet.
- **The address bar is the navigation** (`#/map`, `#/level/w1-03`,
  `#/sandbox`...), so Back works and pages can be bookmarked. Still no Preact.
- **The sandbox and each puzzle keep separate pages**, each saved on its own.

**Milestone 3, first half (mechanical parts and World 2)**

- **Milestone 3 is being delivered in two halves.** This half is the parts,
  the way they attach, the starter machines and World 2. World 3, Inventor
  Workshop, Marble Run Studio, themes and the accessibility pass are the
  second half.
- **Parts are tools, not things dragged from a tray.** Pin, Glue and Motor are
  one click where two drawings overlap (or on one drawing, to fix it to the
  page). Spring and Rope are a drag from one thing to another or to the empty
  page. Wheel drags out a circle that pins itself to what is under its centre.
  This works the same with a mouse and a finger.
- **A rope was a single length limit at this point**; linked ropes arrived in
  the second half (below).
- **Springs hold and cushion but do not launch.** A light board on springs
  returns little of a falling ball's energy in this engine, so the planned
  spring-launcher puzzles were replaced (see below). Springs are in the
  sandbox and allowed in the last World 2 puzzles.
- **World 2 differs from the table in §9.** 14 Drawbridge became Overhang
  (glue a shelf to a cliff); 16 Flinger gives the player a ready throwing arm
  to power; 17 Special Delivery became Rope Swing, because "fragile cargo"
  needs a breakage rule that arrives with Milestone 4; 18 Clockwork collects
  three stars on a circle. Each still has two recorded solutions.
- **Parts can be attached to the ball and to puzzle scenery.** Putting wheels
  on the crate is the nicest answer to puzzle 11, and goals are still judged
  from where things physically end up.
- **Things joined together are selected and moved together**, so a machine
  stays in one piece. Parts can only be added or changed while building, not
  while the simulation is running (drawing while it runs still works).
- **The eraser takes one thing per stop.** Holding it still used to eat
  through everything stacked under the cursor.

**Milestone 3, second half (World 3, the two studios, page styles, accessibility)**

- **Ropes are now chains of links.** A rope hangs, swings and drapes over the
  fixed landscape (pegs, cliff edges). Its links touch only fixed things:
  moving things pass through a rope, so a ball can roll across a bridge hung
  on ropes without being caught by them. A single length limit alongside the
  links keeps a rope from stretching under a heavy load. A rope is still
  drawn as one straight drag between two points, so it cannot be threaded
  over a peg while building; it only drapes once things move.
- **World 3 differs from the table in §9.** 21 Counterweight is a crane (a
  crate hangs by a rope from a pivoting jib; weigh down the short end) rather
  than a rope over a peg, for the reason above. 23 Rope Swing, already used
  in World 2, became Wrecking Ball. 19 and 24 use a small self-driving
  delivery cart instead of the ball. Each puzzle has two recorded solutions.
- **Marble Run Studio.** A separate page with its own autosave. A dispenser
  lets go 1, 3, 5 or 10 marbles, a chosen time apart, and a cup counts them
  home. Marbles belong to the run, not to the drawing: Reset clears them and
  nothing is added to the page. The dispenser and cup are ordinary drawings
  that can be moved; Clear keeps them, and a button puts them back if erased.
  Drawing defaults to fixed pieces, so tracks stay put. Elevators and gates
  are built from motors; there are no special track pieces.
- **Inventor Workshop.** Three build challenges (Hill Climb, Clear the Table,
  Ring the Bell) with every tool, every material and the ready-made machines,
  judged from the physics like Adventure puzzles and with the same hints, but
  kept apart from Adventure progress. The screen also opens the Sandbox with
  a chosen machine on the page. Each challenge has one recorded solution
  rather than two, since the point is that there are many.
- **Page styles.** Classic Sketchbook, Graph Paper and Chalkboard, chosen in
  Settings. A style changes colours on the page and around it and nothing
  else. The toolbars stay light in every style so their labels stay readable.
- **Accessibility.** Settings has High contrast, Bigger buttons and Less
  motion (which follows the device's own setting until changed), next to the
  sound switch. Finished goals show a tick and a solid outline as well as a
  colour change; chosen tools and options are bold as well as coloured. Every
  control has a name for screen readers, the menus work from the keyboard,
  the workshop behind a menu cannot take the keyboard, and solving a puzzle
  moves the keyboard to the result. The drawing page itself is a canvas: what
  is drawn on it is not described to a screen reader.
- **Not verified by me:** real touch hardware, real screen readers (only the
  markup they rely on is tested), and colour choices against measured
  contrast ratios.

**Milestone 4, first half (breaking, Engineering Challenges, Rescue Missions)**

- **Milestone 4 is split in two**, as Milestone 3 was. This half has the
  breakable materials and the two modes that need no new machine parts. The
  second half has sensors, switches and timers, trapdoors, conveyors, one-way
  gates, trampolines and launchers, the Chain Reaction Workshop, the Level
  Creator and the blueprint library.
- **Breaking.** Glass and cardboard are new materials. Each step the game
  adds up how hard a thing was hit and divides by its weight, which gives the
  sudden change of speed in metres per second; this is the same for a small
  thing and a large one dropped from the same height. Above the material's
  limit (glass 4, cardboard 7) the thing is replaced by loose pieces cut from
  its own outline, which keep its speed and cannot break again. Breaking
  belongs to the run: Reset mends everything and the drawing is never
  changed. Joints on a broken thing let go. The other six materials do not
  break.
- **Gentle arrivals.** A goal can set a limit on the same measure. Going over
  it, or the goal's object breaking, fails the attempt: the game says why
  and nothing more is judged until Reset. Rigid things do not cushion in this
  engine, so what works is what works in life: springs, light trays, and
  slopes that meet the ground at a shallow angle.
- **"Anything you built" goals.** A goal can be about whatever the player
  made rather than a named object (the tower's top, the car that must reach
  the far end).
- **Challenge rules.** A challenge can limit the number of pieces (a drawing
  is one piece and so is each part; a wheel is two, the disc and its pin) and
  where building is allowed (a dashed box). An edit that breaks a rule is
  refused with a message and the page is left as it was; a piece dragged out
  of the box goes back.
- **Engineering Challenges** (4): Tall Tower, Egg Drop, Cargo Run, Long
  Drive. One recorded build each. **Rescue Missions** (3): Hedgehog Home,
  Turtle Crossing, Fox Ferry. Two recorded builds each. Both are judged like
  Adventure puzzles, have the same hints, are all open from the start, and
  are counted apart from Adventure progress, with an achievement each.
- **The animals are objects with a picture on top.** The hedgehog and the fox
  are balls and the turtle is a box; the egg box is a box that breaks. They do
  not walk or react. The hedgehog is given some resistance to rolling so that
  it can come to rest.
- **The brief's bridge-load and budget-in-money ideas are not here.** The
  piece limit stands in for a budget, and bridges are in World 3.
- **Not verified by me:** how fair the bump limits feel to a child, beyond
  the recorded builds passing and careless ones failing.

**Milestone 4, second half (special parts, Chain Reactions, Level Creator, machine library)**

- **Special parts are behaviours, not placed components.** §7 planned
  trampolines, conveyors and the rest as components dragged onto the page.
  Instead any drawing, freehand ones included, can be given a behaviour from
  a Special list in the properties panel: trampoline, conveyor belt, one-way
  gate, launcher, switch, sensor, timer, trapdoor. Each shows a badge on the
  page (an arrow, or its signal letter) and its name while building.
- **What each does in the engine.** A trampoline is very bouncy. A conveyor
  drives its surface along its arrow at 3 m/s. A one-way gate decides, the
  moment something touches it, whether that thing is moving along its arrow;
  if so it passes through, otherwise it is stopped. A launcher sets the speed
  of whatever touches it to 11 m/s along its arrow; this is a kick, with no
  recoil on the launcher itself. A sensor is not solid.
- **Signals instead of wires.** There are four signals, A to D, with a letter
  as well as a colour. A switch (touched by a moving thing), a sensor (a
  moving thing inside it) or a timer (1, 2, 3 or 5 seconds after Play) turns
  its signal on, and it stays on until Reset. A trapdoor is held still until
  its signal comes on. A motor can be told to hold still until a signal.
  There is no wiring to draw, and no way to turn a signal off again or to
  chain one timer from another.
- **Chain reactions are counted in kinds.** The game notes ten kinds of
  thing, each measured from the physics: something toppled, a switch, a
  sensor, a timer, a trapdoor opening, a launcher firing, a bounce on a
  trampoline, a ride on a conveyor, a pass through a one-way gate, something
  breaking. A chain goal asks for a number of different kinds; ten dominoes
  are one kind, not ten. The order they happen in is not checked. The count
  shows in the bottom bar, and in the Sandbox too once anything has happened.
- **Chain Reaction Workshop** has three challenges (2, 3 and 5 kinds), one
  recorded build each. In them fixed pieces may be drawn as well as moving
  ones, which no other challenge allows.
- **Level Creator.** A level is an ordinary scene with goals and the author's
  settings inside it, so it saves, opens, exports and imports through the
  Scenes dialog like any page. The author marks stars (touch) and places
  (come to rest), says whether they are about one chosen object or about
  whatever the player builds, may ask for a number of kinds of thing to
  happen, may mark hazards (touching one ends the attempt) and a building
  box, and chooses the player's parts, materials, special parts, fixed
  pieces and piece limit. "Play this level" turns everything on the page into
  scenery and applies those limits; the editor and the player's view are
  separate pages. Erasing the chosen object makes the goals about whatever
  the player builds, so a level can never be left pointing at nothing.
- **Not in the Level Creator:** optional objectives, written hints, a list of
  levels to pick from (a level is played from the editor it is open in), and
  any sharing other than files. Difficulty is a label kept with the level;
  nothing else uses it yet. Playing a made level records no progress.
- **Machine library.** "Save as a machine" keeps the selection, and whatever
  it is joined to, in this browser (up to 24). Saved machines appear with a
  small picture next to the ready-made ones, can be renamed and deleted, and
  are added to a page the same way. Four ready-made machines are new: a
  domino row, a switch with a trapdoor, a launch pad and a conveyor belt. The
  plan's bridge, crane and motorised platform were not made. A challenge
  refuses a machine that uses materials or special parts it does not allow.
- **The properties panel is wider** (232 px, from 196) to fit eight materials
  and the new options.
- **Not verified by me:** whether a child finds signals understandable
  without help, and real touch hardware.

**Milestone 5, first half (forces, measuring, rewind, Science Lab)**

Milestone 5 is built in two halves. This half has the forces, the measuring
tools, rewind and the Science Lab. Gears, pulleys, pistons and sliders,
visual automation and further worlds are the second half.

- **Forces are behaviours too.** Fan, thruster, magnet and water are four
  more entries in the Special list, so any drawing can be one. A fan blows
  along its arrow for 7 m in a stream as wide as the fan; a thruster pushes
  itself along its arrow; a magnet pulls steel within 5 m and is pulled back
  as hard; water buoys up and slows whatever is in it.
- **Moving air pushes on size, not weight,** and by how much faster the air
  is going than the thing. That is why a foam ball hovers steadily in a fan's
  stream and a steel ball of the same size stays put. Fans and wind go
  through walls: there is no shelter. Still air does not slow anything, so
  heavy and light things fall together.
- **Water is the box around its drawing,** not the drawing's exact outline.
  (In the second half this was made exact for what floats in it: see below.)
  Water does not flow or pour.
- **Thrusters are always on** from Play. They cannot be started by a signal.
- **Gravity and wind belong to the page** and are saved with it, so a level
  made in the Level Creator keeps them. They can be changed in the Sandbox,
  Marble Run Studio, Level Creator and Science Lab, not in puzzles or
  challenges. Gravity comes in four settings and wind in five; there is no
  free number entry.
- **Measuring** is a section at the bottom of the properties panel on every
  page except at the Little Inventor level: speed arrows, balance points, a
  trail and a graph. The trail and graph are about one followed object: the
  one chosen with "Follow the selected object", or else the first moving
  thing the player could have made. The plan's force vectors are not drawn,
  only speed; there is no energy readout.
- **Rewind is view-only and bounded,** as §2 proposed: the last 30 seconds of
  a run are remembered, a slider appears when the run is paused, and Play or
  Step always carry on from where the run had got to. While looking back,
  ropes are drawn as plain curves between their ends, and goals and signal
  lights show their latest state, not their state at that moment.
- **Science Lab** is a free page like the Sandbox with ten prepared
  experiments. Each has a question, three things to try and an explanation
  that is shown when asked for. Each experiment's claim is checked by a test
  against the real simulation (for example that the pendulum's swing time is
  within 15% of 2π√(L/g), and that four times the rope takes twice as long).
  Running an experiment is written down; running all ten earns an
  achievement. There is no quiz and nothing is marked right or wrong.
- **A correction to older physics.** Rolling resistance, which makes balls
  coast to a stop, was being applied to everything that touched anything. A
  loaded beam on a pivot therefore turned far too slowly. It now applies to
  round things only. Every recorded puzzle and challenge solution still
  passes.
- **Chain Reaction Workshop** offers the four new behaviours as well, and
  something splashing into water counts as a kind of happening.
- **Not verified by me:** whether the explanations read well to a child, and
  real touch hardware.

**Milestone 5, second half (gears, pulleys, sliders, automation, Worlds 4 and 5)**

- **Gears are wheels with a behaviour.** The Gear tool draws a circle with
  the "gear" behaviour and pins it, to whatever is under it or to the page.
  When the simulation is built, every two gears whose rims meet (within about
  a fifth of their combined radius), each on a pin through its own middle,
  are geared together at the ratio of their sizes. Teeth are drawn but are
  not physical: meshed gears do not collide with each other at all. A new
  gear drawn close to another has its rim pulled to meet it. A gear added
  while the simulation is running does not mesh until Reset.
- **Pulleys have one wheel, fixed to the page.** The tool takes two steps:
  drag from the first thing up to where the wheel should be, then click the
  second thing. The rope never goes slack: it behaves as a fixed total
  length, so pushing one end up pushes the other down. The wheel cannot be
  dragged afterwards; the pulley has to be made again.
- **Sliders and pistons are one part.** A slider is a straight track from
  where the drag starts to where it ends, laid on whatever is under the
  thing (or on the page). It can be free, pushing (to the far end, and
  holding), or going back and forth, at three speeds. There is no separate
  piston tool.
- **Signals can now go off, and automation is a list of rules,** not a
  diagram of blocks and wires. A rule is one sentence of drop-down lists:
  WHEN (a signal is on / is off / has been set off N times) [and/or a second
  condition] THEN wait (0 to 5 seconds) THEN (turn on / turn off / flip a
  signal, or turn round the motors on it). A rule acts once each time its
  condition becomes true. Up to eight rules a page. This covers the brief's
  collision triggers, proximity sensors, timers, counters, switches, AND/OR,
  toggles, motor activation, direction changes, gates and sequences.
- **"Works on a signal" replaces "starts on a signal".** A motor or driven
  slider told to work on a signal now runs only while the signal is on, so a
  rule can stop it again. Fans, thrusters and magnets have the same option.
  Trapdoors still open once and stay open.
- **Connection lines are drawn while building,** from each switch, sensor
  and timer to everything that works on the same signal, in the signal's
  colour. Rules themselves are not drawn on the page; they are read in the
  Rules list.
- **Rules can be written on the free pages only** (Sandbox, Marble Run
  Studio, Science Lab, Level Creator). A level made in the Level Creator
  keeps its rules; whoever plays it can read them but not change them.
  Players cannot add rules in puzzles or challenges.
- **Buoyancy is now worked out from the real part of each shape that is
  under water,** and pushes up at the middle of that part. A loaded raft
  tips, a wide hull rights itself, and a log bridge sinks under too much
  weight. Before, it used the box around each shape and could not right
  anything. Wind and fans push only on the part of a thing above water.
- **Two more worlds, ten puzzles, not five worlds.** World 4, Contraption
  Factory (conveyor, gears and a winch, a switch and a hatch, a lift on a
  pulley or slider, a relay of belts) and World 5, Splashwater Islands (a
  log bridge, an overloaded raft, a star at the bottom of a well, a boat
  with no engine, a lid to lift). Each has two recorded solutions that the
  tests play through. Worlds 6 to 8 are not made: their physics exists (wind
  and thrust, changing gravity, automation) but their puzzles do not.
- **A fault found and fixed.** The properties panel had grown taller than a
  laptop screen and did not scroll, so on a 768-pixel-high window the
  Measure, Gravity and Wind sections added in the first half (and the lower
  part of the Level Creator panel before that) could not be reached with a
  mouse. The automated tests had not caught it because they scroll to a
  button before clicking it. The panel now scrolls inside itself, and a test
  checks that with the mouse wheel.
- **Not verified by me:** real touch hardware (the two-step pulley gesture in
  particular), and whether the rule sentences are understandable to a child.

**Milestone 5, Worlds 6 to 8**

- **Fifteen more puzzles, five a world,** each with two recorded solutions
  that the tests play through, and a check that it does not solve itself.
  World 6, Skybound Kingdom: a wagon and a sail, an updraught, a beam that
  must not tip, a lift by thrust, a cable car. World 7, Cosmic Sketchbook:
  the Moon (gravity 1.6), empty space (no gravity, three puzzles) and a giant
  planet (gravity 24). World 8, Grand Inventor's Laboratory: five machines
  that are already built and need rules.
- **World 8 lets the player write rules,** which no other puzzle does. A
  level can now say so (`auto`), its rules are saved with the attempt, and
  the worked example writes them. This holds at the Little Inventor level
  too, where the free pages hide rules, so that no puzzle is locked out. In
  World 8 a wrong rule is a wrong answer: tests check that sending the lift
  up at once, opening the bridge after one crate instead of two, and so on,
  all fail.
- **Rolling resistance now follows gravity.** It was a fixed amount, which
  on the Moon was enough to stop a ball rolling down a hill at all. It is
  now in proportion to gravity (unchanged on Earth, a sixth on the Moon,
  none in empty space).
- **A timer that is only a decoration now keeps time.** The clocks on the
  walls of Worlds 4 and 8 are such timers.
- **Parts that work on a signal show its letter,** lit while the signal is
  on, so the machines in World 8 can be read.
- **What the worlds are not.** The brief's world names suggest flight and
  orbits; these are small puzzles about one idea each. There is no orbital
  gravity (gravity is one direction for the whole page). Two other
  shortcomings noted here at first were put right: see the next section.
- **Not verified by me:** how hard these fifteen are for a child. I tuned
  them so that my recorded answers work, not by watching anyone play.

**Three puzzles reworked after review**

- **Moon Hop is now a jump.** The hill ends in a curved take-off built into
  the landscape, and the ball sails about eight metres, high over the star,
  and lands beyond it. The puzzle is to bring it down: a post that catches
  it in the air, or a slope past the landing that rolls it back. (A ramp the
  player draws still loses too much speed at its foot; the built-in curve
  does not.)
- **Both Aboard is replaced by Safe Passage,** which needs "and". With two
  crates and two sensors, a rule on whichever arrives later always did the
  job, so "and" could not be forced. Now one crate arrives while a red beam
  sweeps the shaft whenever signal D is on, and D blinks under the level's
  own two rules. "When the crate is aboard" alone runs into the beam; "when
  D is off" alone fires at the start, before the crate is there; only both
  together, or a well-chosen wait, gets through. Tests check each of those.
- **Set Sail and Docking are shorter.** The gentle answers took about 18
  seconds to watch and now take about 12.

**Orbits**

- **A planet is a behaviour,** like a magnet that pulls everything. Its pull
  is in proportion to its area and falls off with the square of distance; for
  a round planet that is Earth gravity at the surface whatever its size, so
  a bigger planet reaches further, not harder. Beyond where the pull has
  faded to 0.15 m/s² it is not felt at all. Two faint rings are drawn round
  it, where its pull is a half and a tenth of Earth's. A planet that is free
  to move is pulled back by what it pulls.
- **Page gravity is still one direction.** A planet adds to it. Orbits want
  a page with gravity set to None.
- **Launchers have three strengths** (3, 6 and 11 m/s). The old fixed kick
  was far too hard to put anything in orbit. A launcher touching a thing at
  the start throws it at once: that is how a scene gives something a
  starting speed.
- **No air in empty space.** The slight air resistance that lets a rolling
  ball come to rest is switched off on a page with no gravity, or an orbit
  would decay within a few turns. A tested orbit holds its distance over
  three turns.
- **Two more World 7 puzzles,** making seven there and 51 in all: Into Orbit
  (send the ball round a planet without landing: a gentle launcher, or a fan
  at the right distance) and Slingshot (draw a planet to bend a thrown
  ball's path to the star). Tests check that each answer still works when
  nudged, and that plausible wrong answers fail. The World 8 puzzles are now
  numbered 47 to 51; saved progress goes by puzzle id and is unaffected.
- **An eleventh Science Lab experiment, Orbits.** Achievements already
  earned are kept; "Curious Mind" now asks for all eleven.
- **What it is not.** Planets do not turn, have no atmosphere, and things
  standing on one are not held upright. Buoyancy and rolling resistance
  still go by the page's gravity, not a planet's.

**Milestone 6, first half (themes, music, reading aloud, first steps)**

Milestone 6 is built in two halves. This half is what is seen and heard.
Profiles, turn-taking and performance are the second. (Installing the game for use
offline was in the plan and has been dropped: see section 14.)

- **Four more page styles,** making the brief's seven: Engineering
  Blueprint, Whiteboard, Watercolour Notebook and Dark Laboratory. As before
  a style is a set of colours and never changes behaviour. Three are dark
  pages; anything drawn straight on a dark page uses light lines. Panels and
  buttons stay light in every style, so their text is always dark on light.
- **Music is generated, not recorded:** a slow tune of single notes over a
  held chord that changes every four bars, from one five-note scale, so it
  never quite repeats and never clashes. It is off until switched on, has
  its own switch apart from the sound effects, starts only after a click
  (browsers require that), and stops while the page is hidden. There is one
  tune, not one per world.
- **Reading aloud uses the browser's own voice** (speech synthesis), as §2
  proposed. It reads a puzzle's title and goal on arrival, hints as they are
  shown, failures, "Solved", the Science Lab's question and the first-steps
  tips. The voice is whatever the device provides, so its quality varies;
  where there is none, the switch is replaced by a sentence saying so. It
  does not read menus or button names: screen readers do that already.
- **Bigger writing** is one step (about 18% larger), not a slider.
- **First steps is three tips, not a tutorial level.** In the first puzzle
  and in the Sandbox a card near the top says what to try (draw; press
  Play; Reset and try again) and rings the control it means. Each tip goes
  when the player does the thing. It can be skipped, turns itself off when
  finished or when the puzzle is solved, and can be turned on again in
  Settings. It does not teach parts, special behaviours or rules; the hints
  in each puzzle that introduces one do that.
- **Not verified by me:** how the music sounds on real speakers (I can check
  that notes are scheduled, not what they sound like), any real device's
  voice, and whether the three tips are the right three for a child.

**Melting ice (asked for after the first half of Milestone 6)**

- **Ice melts by itself, from the moment Play is pressed.** Its surface
  melts back at 6 mm a second all round, so a line 16 cm thick lasts about
  13 seconds and a metre-wide block about 80. In water it goes up to three
  times as fast, by how much of it is under. There is no heat source to
  place and no temperature setting: melting is a property of ice, and works
  as a natural timer (a prop that gives way, a bridge that will not last).
- **What it does to the physics.** The body's real shape shrinks a few times
  a second, so it gets lighter, sits lower, and lets go of what it was
  holding. A box or ball loses the same from every side; a drawn line keeps
  its length and loses thickness; a drawn outline shrinks towards its
  middle. When less than 3 cm is left it is removed, and that counts as a
  kind of happening in a chain reaction.
- **What stays frozen.** Ice that is part of a puzzle's own scenery (so no
  existing puzzle changed: every recorded solution still passes), ice given
  a special behaviour (an ice trampoline, an ice planet), decoration, and
  ice marked "cold" in a scene file, which the Thrust experiment uses for
  its tracks. There is no button for "cold".
- **Melting is part of the run, not of the construction.** Reset puts the
  ice back, and nothing is ever removed from what the player built. No
  meltwater is left behind: the ice simply goes.
- **While looking back over a run,** ice is drawn at its full size until the
  moment it vanished; the sizes in between are not remembered.

**Temperature, heaters and puddles (asked for next)**

- **The first version above had no heat source and no temperature;** both
  were then asked for, with puddles. This replaces "melting is only a
  property of ice".
- **Every page has a temperature in degrees Fahrenheit,** 66 unless changed.
  Melting speed is in proportion to how far above freezing (32 °F) it is, so
  66 °F melts exactly as the first version did and no recorded solution
  changed. It is chosen from five settings (20, 45, 66, 90, 120), beside
  gravity and wind, on the free pages only. Temperature affects nothing but
  ice.
- **A heater is a behaviour** in the Special list. It adds up to 150 °F
  right beside it, fading to nothing 4 m away, and like a fan it can be told
  to work only while a signal is on. Warmth goes through walls. A heater
  does not burn, light or move anything; it only melts ice.
- **Puddles hold the water that melted.** The meltwater falls straight down
  and lies 3 cm deep on the first nearly level thing below (within about
  20° of level); a puddle is never more than 4 m wide, however much ice
  made it. Puddles that spread into each other join. A puddle moves with
  what it lies on. On a slope, in water, or with no gravity there is no
  puddle. Puddles do not flow, drip off edges, evaporate or refreeze, and
  they are cleared by Reset.
- **A wet floor is slippery:** where something touches a puddle's floor
  inside the puddle, grip drops to almost nothing.
- **Ice is drawn shrinking** several times a second (it was a little jerky
  before), with drops falling from under it while it melts.
- **A twelfth Science Lab experiment, Melting.**
- **While looking back over a run,** puddles are not shown.

**Fire (asked for next; the three decisions were given)**

- **Decisions given:** touching fire fails a puzzle; a puzzle's own scenery
  does not burn; the look is cartoonish.
- **What burns:** wood, rubber, foam and cardboard that the player made.
  Each has a temperature at which it catches (foam 130 °F, cardboard 140,
  wood 170, rubber 190) once it has been that hot for a second and a half.
  No page is ever that hot by itself (the hottest setting is 120), so fire
  only ever starts from a heater: 1.4 m away for foam, 0.4 m for rubber.
  Heat is felt at the nearest point of a thing, and measured from a heater's
  edge, so a long plank catches from the end by the heater.
- **Burning** uses the same shrinking as melting ice, at each material's own
  rate (foam 40 mm a second, cardboard 30, wood 12, rubber 8). When nothing
  is left the body is removed, with a scorch mark on what was under it.
  Ropes, pins and glue on it let go.
- **Spreading:** something burning adds up to 150 °F right against it,
  fading to nothing 1.6 m from its edge. So fire jumps to what is touching
  or a hand's breadth away, and not across a real gap. It also melts ice
  near it.
- **Water:** anything a third or more under water cannot catch and goes out
  if it was burning; so does anything with loose water on it.
  A fire that has gone out can catch again.
- **In puzzles:** the attempt fails, with its own message, if the thing a
  goal is about touches something that is on fire. Catching fire counts as a
  kind of happening in a chain reaction.
- **What does not burn:** scenery, special parts (a wooden fan), decoration,
  and stone, steel, ice and glass. Ropes do not burn through.
- **Look and sound:** three-coloured flames along the top of the thing,
  flickering; a dark wash over it; puffs of smoke; a crackle when it
  catches. With "less motion" on, the flames and smoke are still.
- **A thirteenth Science Lab experiment, What burns?**
- **Not modelled:** fire needing air, smoke doing anything, heat rising, or
  anything exploding.

**Real fluid (asked for after fire, in place of puddles that flow by rule)**

- **Loose water is drops, not a shape.** Up to 900 small drops, each standing
  for about 0.0125 m² of water, simulated with double density relaxation
  (Clavet, Beaudoin and Poulin, 2005): each drop is nudged away from crowded
  neighbours and towards sparse ones until the water is equally dense
  everywhere. That is what makes it pour, slosh, run downhill and come to
  rest level. The engine has no fluid of its own, so this is new code beside
  it (`src/physics/fluid.ts`), stepped three times for every physics step.
- **The static puddles of the step before are gone.** Meltwater is now real
  drops, the same amount as the ice that made it, let go from the sides of
  the ice. A wet floor is slippery wherever drops are, and a thing with
  water on it does not catch fire and goes out if it was burning.
- **Three ways to get water:** melting ice; a Tap behaviour (40 drops a
  second along its arrow, optionally only while a signal is on); and a
  "Loose water" behaviour, a drawing that is filled with drops when Play is
  pressed. The earlier pool is renamed "Still water" and kept exactly as it
  was, because World 5 and the floating experiment are built on it; loose
  water that reaches a still pool is swallowed by it.
- **How water acts on things, and a flaw found on the way.** At first
  things were held up purely by drops pressing on them. Wood floated and
  steel sank, but a block that plunged to the bottom of a tank stayed there,
  because no drops could get underneath to lift it. So the two effects are
  now separate. Moving water pushes by its motion: a wave carries a ball, a
  falling stream turns a wheel. Still water lifts by Archimedes' rule, from
  the water level read off the drops round the thing, which is exact (wood
  floats 60% under) and cannot get stuck. Water never changes a thing's
  speed by more than a set amount in one step, so the last sliver of a
  melting block is not flung away.
- **Drops collide with every solid shape,** fixed or moving, including
  freehand ones, and pass through sensors, ropes and still pools. They feel
  the page's gravity and any planet. They take no notice of wind, fans,
  magnets, conveyors or one-way gates.
- **Cost.** A full page of water in a tank takes about 3 ms a step on the
  machine it was written on; a test fails if it takes more than 12.
- **Limits, plainly.**
  - The 900-drop limit means about 11 m² of water on a page. A tap stops
    when it is reached.
  - Water is slightly springy: a deep tank stands a few percent lower than
    its drops' area says, and a splash can take ten seconds to go quiet.
  - A gap narrower than about 0.4 m lets water through slowly and the two
    sides do not quite level. Thin films cling instead of running freely.
  - Water does not freeze, boil or evaporate, and temperature does nothing
    to it. A heater does not dry a wet thing.
  - Floating is only worked out where down is straight down the page: not
    with sideways gravity, none, or round a planet.
  - While looking back over a run, the water is not shown.
- **A fourteenth Science Lab experiment, Flowing water.**
- **Also changed:** the friction experiment puts the ice on the last ramp
  and the melting experiment has a stop behind its heated block, because ice
  now skates away on its own meltwater.

### Special parts are ready-made objects on the toolbar

- The first attempt kept "draw a shape, then give it a behaviour" and painted a picture on the
  drawing. That was rejected in review: a fan should be a fan, not a picture on a scribble.
- Each behaviour except water is now an object with its own tool, shape, size and material
  (`src/scene/objects.ts`), placed with a click and aimed, stretched or sized with a drag. The
  toolbar has a second page, Objects, for them; its buttons show the objects themselves.
- An object is drawn whole by `drawObject` (`src/render/parts.ts`) and no material block is
  drawn under it. A body counts as an object when it has one of these behaviours and is a single
  plain box or circle, so the boxes and circles in existing puzzles are drawn this way too.
  Freehand or many-sided scenery with a behaviour keeps the earlier painted look.
- The Special list offers only still and loose water, which take whatever shape is drawn. A
  drawing can no longer be turned into a conveyor, trampoline and so on; a selected object's
  kind cannot be changed, only its settings.
- Objects are made pointing along their own +x and turned to aim, so the four arrow buttons are
  not shown for them.
- In a puzzle, objects are kept on reload whatever materials the puzzle allows, because the
  player does not choose an object's material.
- Gear stays a tool on the Tools page, as before.

### Fire, smoke and fog as drawings

- Three more behaviours for a drawing, beside still and loose water: `fire`, `smoke`, `fog`.
  None is solid and none moves, whatever kind the drawing was given.
- A drawn fire is a heat source like a burning thing (same warmth and reach) that never burns
  down. Four drops of loose water inside its box put it out until Reset. Still water does not.
- Smoke and fog are looks only: they do nothing in the physics, and are drawn over everything
  so that they hide what is inside. Wind and fans do not move them.
- Like still water, all three fill the box around the drawing, not its outline.

### Electromagnet, and air that carries smoke, fog and fire

- `electromagnet` is its own behaviour and object: a magnet that always has a signal and pulls
  only while it is on. The plain magnet keeps its optional "works while" signal.
- Smoke and fog are kinematic bodies moved at 0.4 of the air speed where their middle is: the
  page's wind plus any fan that is on and pointing at them. They move as one block; they do not
  spread, thin out or go round things.
- A flame's reach is stretched by the air at the flame: up to 2.5 times further straight
  downwind and 2.5 times less far straight upwind, in air of 3 m/s or more. This applies to
  drawn fires and to burning things alike, and to melting as well as catching.
- A drawn fire with more than a quarter of its box in still water is out from the first moment.
- Drawn flames lean with the page's wind only; they do not lean in front of a fan.

### Realism check

`tests/realism.test.ts` is the check. It runs with the other unit tests on every build.

Measured against the formula, and how close it must be:

| What | Formula | Allowed |
| --- | --- | --- |
| Free fall, any material | t = √(2h/g) | 2% |
| Thrown ball | range v²·sin 2θ/g, height v²·sin²θ/2g | 5% |
| No gravity | speed and direction unchanged | exact |
| Thruster | a = F/m | 1% |
| Collision | momentum kept; parting speed = e × closing speed | 0.1%, 2% |
| Bounce | rebound height e²·h | 6% |
| Sliding on a slope | a = g(sin θ − μ cos θ); none when tan θ < μ | 4% |
| Rolling down a slope | a = ⅔·g·sin θ for a disc | 12%, always under |
| Pendulum | T = 2π√(L/g), same for any bob | 2–3% |
| Spring | stretch = m·g/k; heavier is slower | 3% |
| Lever | balanced when weight × distance match | 0.01 rad |
| Floating | share under water = density | 5% |
| Pulley | a = g(m₂ − m₁)/(m₁ + m₂) | 5% |

Changed to make these hold:

- **Springs follow Hooke's law.** A spring used to bounce at a fixed rate whatever hung on it.
  It now has a stiffness (142 N/m at the middle setting), so a heavy thing stretches it further
  and bounces more slowly. The three stiffness settings scale it by ¼, 1 and 4.
- **Steel bounces** (0.5, was 0.1). A steel ball on a hard floor springs back well.
- **Rolling resistance is a third of what it was.** A ball on a slope was losing 18% of its
  acceleration; it now loses 9%, and rolls about twice as far on the flat.
- **Ropes are lighter and looser.** A rope used to weigh more than a light bob and drag on it,
  so a wooden pendulum swung 6% fast and died away quickly.

Known departures from nature, kept on purpose:

- **Two dimensions.** Everything is a flat shape; mass is density × area.
- **Air resistance** is the same small slowing for everything (2% a second), not a force that
  grows with speed and size. A pendulum loses about a quarter of its swing in ten swings.
- **Wind and fans** push in proportion to size and to how much faster the air is moving; real
  drag goes with the square of that. They pass through walls.
- **Bounce** is set by the bouncier of the two things touching, and a touch slower than 1 m/s
  does not bounce at all.
- **Rolling resistance** is the same for every material.
- **Magnets** pull as 1/distance² out to 5 m and only on steel; a real magnet fades much faster.
- **Heat** is a number that fades with distance from a heater or flame; nothing stores heat,
  and nothing but ice and things that burn responds to it.
- **Ice** melts at a fixed speed per degree above freezing, whatever its size.
- **Fire** needs no air and makes no heat of its own beyond a fixed warmth.
- **Water** is about 900 drops with no surface tension; still water is a box that never moves.
- **Planets** pull as 1/distance², which is right, but only out to where the pull is faint.
- **Time** moves in steps of 1/60 s, which costs a fast throw a few per cent of its height.

### Explanations

- **Measured, not scripted.** The physics keeps a list of every force on one watched body in
  each step (`forces()` in the adapter): weight, each touch as a press and a rub, joints, and
  every push from afar. `tests/forces-list.test.ts` checks the list against m·g, the slope
  formulas, Hooke's law and Newton's second law.
- **Words follow the numbers.** `src/explain/explain.ts` turns that list and the body's state
  into a headline and a line per force, then what they add up to. Nothing is written per
  scene or per puzzle.
- **Three levels of the same truth:** Simple (no numbers), Numbers (newtons, speed, mass,
  Newton's first law by name), Formulas (the formula for each force with values substituted,
  ΣF and a = ΣF/m, momentum, kinetic and potential energy). The level starts at the game's
  Little / Explorer / Master setting and can be changed in the card.
- **One object at a time**, the followed one. The card takes the place of the properties panel.
- **Turning.** Each force carries its turning effect about the centre of mass (where it acts
  × how hard). The card says what turns it which way, whether they cancel, and at Formulas
  Στ, α = Στ/I, ω, and for a rolling ball ω·r against v.
- **Energy over the run.** The object's energy at the first step is kept; the card compares
  movement (including spin) and height now with the total then, and says how much has gone
  to heat and sound or been put in.
- **Heat.** Ice is told the temperature where it is and why it is or is not melting; a thing
  that burns is told how hot it is and when it catches; a burning thing that it is alight.
- **Moments.** After each step a change of velocity of 1 m/s or more is a knock: who it hit,
  speed before and after, and at Formulas the impulse m·Δv, the share of speed kept and the
  change in kinetic energy. Launches, trampolines, splashes, switches, sensors, belts, gates,
  catching fire, melting away and trapdoors are told from the events the parts report. The
  last four are kept under "Just happened".
- **Newton's third law** is stated with each touch: it pushes back just as hard.
- **Formulas are MathML.** `src/explain/math.ts` takes one small notation and gives MathML
  for the screen (real fractions, roots, powers, subscripts, upright units) and a plain line
  for screen readers (`aria-label`) and tests.
- **Pairs.** Where the thing it presses hardest on (or a magnet's steel) can move too, the
  card says they push equally and oppositely, which is changed more, and at Formulas their
  two accelerations and their momentum together.
- **Gears.** A gear's meshing neighbours are found by the physics' own rule; the card gives
  the measured rim speeds (ω·r for each, which match) and the torque ratio r₂/r₁.
- **Pulleys.** The far end is named, the rope's measured tension given, and at Formulas the
  textbook acceleration and tension for two free-hanging weights beside it.
- **The whole page.** Gravity, wind and temperature in words; once running, how many things
  move, the fastest, and at Formulas total mass, momentum and energy.
- **Looking back.** The followed object is watched from Play whether or not the card is
  open, and its forces, warmth and state are kept for each of the last 1800 steps. Other
  objects come from the rewind recording (place, speed, spin), so pairs, gears and whole-page
  totals are explained for past moments too.
- **Same-named things** are told apart by where they are ("the stone block on its left").
- **A knock's bounce** is measured along the line of the knock, relative to what was hit.
- **Motors and gear teeth** are listed as turning forces with no push: a driven gear shows
  the motor's torque against the load from the gear it turns.
- **Levers** are named: force × distance on each side and the ratio of the distances.
- **Sliders:** the track's sideways hold, the piston's push along it, and speed along it.
- **At rest.** While the card is open the explained object is kept awake, so what holds it is
  measured every step. This is the one way Explain touches the physics; a thing kept awake
  settles in the same place.

### Physics Tour

- **What it is.** `src/levels/tour.ts` holds fifteen lessons. A lesson is a scene (nine reuse
  Science Lab experiments, six are new), the object to follow, what to measure, how long to
  run before saying what happened, and its text for three grade ranges: the idea, what to
  watch for, what happened, and formulas in the notation of `explain/math.ts`.
- **Grade ranges** K–3, 4–8 and 9–12 map to the Simple, Numbers and Formulas levels of
  Explain. K–3 has no formulas, graph or arrows on other objects. The choice is a preference
  (`grade`), changeable on the list screen and in the lesson.
- **The page.** `#/tour` is the list by topic; `#/tour/<id>` is a lesson. The lesson card
  takes the place of the tools, Explain opens at the grade's level, and only Select is on
  offer. Nothing done in a lesson is saved, and leaving it closes Explain.
- **Watched.** A lesson is recorded (`tour-<id>` in the player's inventions) once it has run
  for its set time; the menu counts them. There is no achievement for the tour yet.
- **Checks.** `tests/tour.test.ts` builds and runs every lesson, checks the followed object
  exists and stays on the page, that every range has text and the oldest has formulas that
  typeset, that K–3 text has no symbols, and that five of the new demonstrations do what
  their lesson says.
- **Not done yet:** questions or quizzes, a lesson's own "try it" being done inside the
  lesson (it points to the Science Lab or Sandbox), lessons on waves, electricity, light or
  pressure (the simulation has none of these), and review by a teacher of the wording.

### How water is drawn

- **Loose water** is no longer a pile of discs. Each drop adds a soft blob to a coarse sheet
  (one cell is about three screen pixels); wherever the blobs add up past a threshold there is
  water, which gives one smooth body with a real outline. Each column is then shaded by depth
  below its own surface, evened out along the surface so there are no stripes: a bright line
  on top, pale near it, deep blue about a metre down. A gap of more than 1.2 m in a column
  starts a new surface (a stream falling into a tank); a smaller gap is a thing in the water.
- **Still water** has the same colours: a gradient with depth, two slow ripples on the
  surface, a dark surface line with a glint, and faint bands of light under it. It is drawn
  over the objects, so sunken things are seen through it.
- **Splashes.** A thing arriving faster than 1.5 m/s throws up spray: six to twenty droplets
  from both its edges, more and higher the faster it came, each flying as a thrown thing does
  under the page's gravity and fading in under a second. In a pool it also sends ripples out
  both ways along the surface. They run on the simulation's clock, so they freeze on Pause.
  Landing in loose water now reports a splash too (it used to be pools only), so it makes the
  sound and counts as a happening in a chain reaction.
- **Foam.** Loose water moving faster than 3 m/s is drawn whiter, fully so at 7 m/s: where it
  rushes in behind something, pours, or breaks.
- **At rest it is flat.** Where loose water's outline is within three cells of its own
  evened-out level, the dips are filled and the bumps shaved, so still water lies level; real
  waves and splashes are further off than that and are left alone.
- **Refraction and reflection.** Before water's colour is laid on, what has been painted
  under its surface is redrawn in thin bands nudged sideways by a slow wave, so sunken things
  waver. The metre of page above a level surface is drawn again upside down and squashed just
  under it, at up to half strength, fading with depth. Pools do this over their box; loose
  water does it wherever there is water (the bent picture is masked by the water sheet) and
  mirrors along each level stretch of surface, no deeper than the water is.
- **Wet things.** The physics reports how wet each thing is: 1 while in a pool or touched by
  loose water, fading to 0 over 8 s afterwards. A wet thing is drawn darker and richer (its
  own picture multiplied over itself); a ready-made object is dulled all over. A thing
  floating in a pool that has not been right under is wet only up to the pool's surface, on a
  level line however it is tilted. Fixed things up to 4 m across can look wet; floors cannot.
- **Streams.** Falling water gathers into beads in the physics. Each fast drop is drawn out
  up to 0.26 m both ways along its path so the beads join, and a wisp too thin to have a
  surface is water-coloured, not white.
- **Foam** is drawn only inside a body of water, at up to 62% white, broken into flecks that
  shift eight times a second.
- **Loose water's surface** has the same dark line and glint as a pool's wherever it lies open
  and level, gently rippling, and a splash sends ripples along it too.
- **Reduce motion.** A splash is shown as a still picture of its droplets for half a second,
  with no ripples.
- **Walls stay straight.** Loose water bends the picture only well inside itself (where the
  blobs are densest), not at its edges, so the tank that holds it does not waver.
- **Reflections reach 1.8 m** above a surface and fade evenly, so a thing standing a metre
  over the water is still mirrored.
- **Damp floors.** Where loose water lies or runs on something fixed, that place is noted
  (on a 12 cm grid, at most 900 places) and drawn darker for 20 s after the water has gone:
  full for the first half, then drying. Patches of one dampness are painted as one shape.
- **Cost.** Loose water times its own drawing. If it averages over 7 ms a frame, refraction
  and reflection are left out for four seconds and then tried again; the water itself, foam,
  surface line and spray stay. In a headless browser with no graphics card, 900 drops cost
  about 4 ms plain and 9 ms with the effects, so they switch off there. That has not been
  measured on a real laptop or desktop, where drawing is far faster.
- **A tap's stream.** A tap now releases water in rows of two, a drop's width apart, in
  place of drops at random spots (which pushed each other out in spurts). The drops still
  gather into beads in flight, so when drawing, the drop at the front of each bead is joined to
  the nearest drop dead ahead within 2.2 m that is going the same way, and the gap is filled.
  Foam is drawn only where water is at least thirteen cells broad, so a stream does not froth.
- **Damp beside pools.** A splash in a pool leaves the floor beside it damp, on the side the
  splash was near, further out the harder the splash. Damp patches are also stronger.
- **Smoke and fog.** Each puff is a soft blob that fades to nothing at its edge (one picture
  made once per colour), so puffs melt into a cloud with no outlines. Fog is dense enough to
  hide what is in it; smoke lets a little through. Smoke is dark on light pages and pale on
  dark ones.
- Apart from the splash report, the wetness report and the tap's rows, this is looks only.

### Performance: first pass

Measured with the browser's own profiler on an unminified build, in a test browser that has
no graphics card (so drawing is far slower than on a real laptop or desktop, while the
arithmetic is about right). A frame has 16.7 ms at 60 a second.

| Scene | Frame before | Frame after |
| --- | --- | --- |
| Empty page | 16.9 ms (two thirds idle) | unchanged |
| 160 loose objects in a pile | 16.7 ms (a third idle) | unchanged |
| Large smoke, fog and fire | 16.7 ms (30% idle) | unchanged |
| A pool alone | 16.7 ms (57% idle) | unchanged |
| 900 drops of loose water in a tank | 20.4 ms | 17.4 ms |
| 900 drops, a pool and six objects | 23.0 ms | 18.3 ms |

Only water was over. What was changed:

- **Blending drops.** Each drop used to be painted as a small picture on a sheet, which was
  then read back (about 30% of the frame). The blobs are now added up as numbers in a list,
  one per cell, with the same shape and the same result; nothing is read back.
- **The water physics' neighbour table** was emptied in full (4096 slots) seven times a
  step; now only the slots that held a drop are emptied.
- **Stretching the water sheet** onto the page uses the quickest smooth stretch.
- **Pools** have the same guard as loose water: if bending light costs more than 3 ms a
  frame on average it is left out for four seconds, then tried again.

What is left in a water scene is mostly the water physics itself (about 4 ms) and the
browser painting the page.

Also checked, and fine as they are:

- **Download:** 617 kB of script, 179 kB as sent (compressed), plus 22 kB of styles.
- **Start-up:** ready 0.17 s after the page is asked for, served from the same machine.
- **Memory over time:** a scene with 900 drops, a pool, smoke, forty objects and Explain open
  used 13.4 MB after three seconds and 13.4 MB after two more minutes of simulation.

Not yet done: measuring on a real machine with a graphics card.

### Players and taking turns

- **Players** are a list kept in the browser (`src/save/players.ts`), at most eight. The
  storage wrapper gives each player a space of their own: the first player's things stay
  under the names they always had, so nothing saved before there were players is lost, and
  every other player's are under `p:<id>:`. Everything the game saves goes through that
  wrapper, so progress, achievements, settings, saved scenes and machines, the sandbox, the
  lab, the marble run, the level in the making and every puzzle attempt are all per player.
- **Switching** records the choice and loads the page again, so nothing of one player's is
  left in memory for the next. Removing a player deletes their space; the first player and
  whoever is playing cannot be removed. There are no passwords: this keeps players out of
  each other's way, it does not keep anyone out.
- **Taking turns** is separate from whose progress is saved. Two to four of the listed
  players are named; the turn passes when a piece is placed or Pass is pressed, a count is
  kept of who placed what, and each new page starts a new round. It is not kept when the
  page is loaded again, and nobody takes turns in a tour lesson.
- **Not done:** an import or export of one player's things; turn-taking that enforces whose
  turn it is beyond showing it; scores or competition between players.

## 13. Risks

| Risk | Mitigation |
| --- | --- |
| Freehand shapes produce unstable or mismatched collision | Validation + fallback chain (§4.1), debug overlay, fuzz tests feeding random scribbles through the pipeline |
| Marbles snag on drawn-track joints | Rounded segment joins and smooth edge chains; dedicated rolling test |
| Drawing feels laggy or mis-registers | Coalesced pointer events, immediate stroke preview independent of physics, desktop testing from M1 and an early tablet check |
| A bad push to `main` breaks the live site | Deployment only happens after the full test suite passes |
| Scope creep from the brief's breadth | "Visible means working" rule; menu grows per milestone; roadmap re-planned after v1 |
| Performance with many drawn objects | Fixture budgets, sleeping, stroke textures cached per object, perf scenes in CI |
| Levels with only one real solution | Two recorded reference solutions required per level before it ships |
| Browser storage cleared by the user or OS | Export / import to file; UI says plainly that saves live in this browser |

---

## 14. Decisions from review

| # | Question | Decision |
| --- | --- | --- |
| 1 | Name | **Physics Workshop** |
| 2 | First-release scope | No change requested; v1 = M0–M3 as described in section 2 |
| 3 | Stack | TypeScript + Vite + Planck.js + Preact is acceptable **because the build is fully automated** by GitHub Actions; no manual build step |
| 4 | Hosting | GitHub Pages, deployed from `main` by GitHub Actions |
| 5 | Branching | Push directly to `main` |
| 6 | Devices | Desktop / laptop browsers first, and by a long way: about 99% of use. Tablets are a 1% concern; nothing is traded away on a regular machine for their sake. Phones a stretch goal |
| 7 | Brief in the repo | Committed as `docs/SPECIFICATIONS.md` |
| 8 | Level list | Approved as listed in section 9 |
| 9 | Install and offline use | **Dropped.** The game is used in a browser with a connection; it is not made installable and does not have to work offline |
