# Physics Workshop

A web game where you draw shapes and they become physical objects.

- **Play:** https://jskenney.github.io/physics/
- **Plan:** [DESIGN.md](DESIGN.md)
- **Original brief:** [docs/SPECIFICATIONS.md](docs/SPECIFICATIONS.md)

## Status

Milestones 1 to 5 and the first half of Milestone 6 are in place. Milestones 1 to 3 were the planned version 1; Milestone 4 added breakable
materials, special parts, four more modes and a machine library; Milestone 5
added forces that act at a distance, measuring, looking back over a run, the
Science Lab, gears, pulleys, sliders, automation rules and five more worlds.

**Sandbox.** Draw freehand lines and closed shapes that become physical
objects, use line, box, circle and multi-corner shape tools, choose moving /
fixed / decoration and one of eight materials (glass and cardboard break
when hit hard enough), then play, pause, step, slow down
and reset. Select, move, rotate, resize, duplicate, erase, undo and redo all
work, you can keep drawing while the simulation runs, and pages are kept in
the browser or saved to a file.

**Mechanical parts.** Wheels, pins, glue, motors, springs and ropes attach to
anything, including freehand shapes. Ropes hang, swing and drape over the
landscape. Machines move, copy and delete as one piece, and there are
nine ready-made ones to take apart. Anything you build can be saved as a
machine of your own, with a picture, and added to another page later.

**Gears, pulleys and sliders.** The Gear tool makes a toothed wheel on its
own pin; gears whose teeth meet turn each other, the small one faster. The
Pulley tool runs a rope from one thing up over a wheel and down to another,
so that one rises as the other falls. The Slider tool lays a straight track
for a thing to move along; a slider can be left free, set to push to the end,
or set to go back and forth as a piston.

**Automation.** Rules read "When A is on, then wait 2 seconds, then turn on
B". A rule can wait for a signal to be on or off, or for its switches and
sensors to have been set off a number of times, join two conditions with
"and" or "or", and then turn a signal on, off, flip it, or turn round the
motors that work on it. Motors, sliders, fans, thrusters and magnets can be
told to work only while a signal is on. While building, dashed lines in each
signal's colour join what turns it on to what works on it.

**Special parts.** Any drawing can be made a trampoline, conveyor belt,
one-way gate, launcher, switch, sensor, timer or trapdoor from the Special
list. Switches, sensors and timers turn on one of four signals (A to D);
trapdoors, and motors told to wait, start when their signal comes on.

**Forces.** Four more behaviours in the Special list: a fan (blows along its
arrow, light things most), a thruster (pushes itself and whatever it is
joined to), a magnet (pulls steel) and water (light materials float, heavy
ones sink). On free pages gravity can be set to none, Moon, Earth or a giant
planet, and a steady wind can blow either way.

**Melting ice, temperature and heaters.** Ice you draw melts once Play is
pressed: it gets steadily smaller and lighter until nothing is left, and
whatever stood on it comes down. How fast depends on how warm it is. Every
free page has a temperature (66 °F unless changed; Freezing, Cold, Room, Warm
or Hot), and nothing melts at or below freezing. A heater, in the Special
list, warms what is near it and melts ice even on a freezing page. Ice also
melts faster in water. The ice turns into the same amount of real water,
which runs away. Reset brings the ice back. Ice that is part of a puzzle's
own scenery stays frozen.

**Ready-made objects.** The toolbar on the left has two pages, Tools and
Objects. Objects holds a fan, thruster, launcher, tap, one-way gate,
trampoline, conveyor belt, trapdoor, sensor, switch, timer, magnet,
electromagnet (a magnet that pulls only while its signal is on), heater and
planet (and spikes, in the Level Creator). Choose one and click the page to
put it down; press and drag to aim it (fan, thruster, launcher, tap, gate),
stretch it from end to end (trampoline, belt, trapdoor, sensor, spikes) or
make it bigger (planet). Each is drawn as the thing itself and comes in a
sensible size and weight. Its settings, such as its signal letter or a
timer's seconds, are in the panel on the right, both before you place it and
when you select it afterwards.

**Special drawings.** The Special list turns a drawing into something that
takes its shape: still water, loose water, fire, smoke or fog. Fire never
burns down; it sets light to what burns, melts ice, fails a puzzle if the
thing that must reach the goal touches it, and is put out for good by water,
loose or still. Its heat reaches up to two and a half times further downwind
in a wind or in front of a fan, and less far upwind. Smoke and fog are not
solid, hide what is inside them, and drift with the wind and in front of
fans. All of them fill the box around the drawing.

**Physics Tour.** The last button on the main menu. Fifteen short lessons,
each a demonstration that runs in front of the student: falling, weight,
Newton's three laws, friction, collisions, energy, throwing, pendulums,
springs, levers, gears, floating, orbits and heat. Beside the demonstration
are the idea, what to watch for, the formulas, the live explanation of the
followed object and, where it helps, a graph; once it has run, what happened
and something to try next. Every lesson is written three times, for Grades
K–3 (plain words, no formulas or graph), 4–8 (numbers, units and simple
rules) and 9–12 (the real formulas and how they are derived). The range can
be changed at any time and is remembered.

**Explain.** The Explain button in the bottom bar says what is happening to
one object while the simulation runs or is paused: what is pushing and
pulling it, and why it moves as it does. Each force is drawn as a coloured
arrow on the object and listed in the same colour. There are three levels:
Simple (a sentence for each push, no numbers), Numbers (how big each push is
and what they add up to) and Formulas (W = m × g and the rest, with the
measured numbers put in, set as proper mathematics with MathML). Beyond the
forces it explains turning effects (what is twisting it and whether they
balance), where its energy has gone since Play, heat (melting, getting hot,
catching fire), and under "Just happened" the last few moments: a knock with
its impulse, a launch, a splash and so on. It also explains pairs (two things
pushing on each other), gears and pulleys as machines, and "The whole page":
gravity, wind, temperature and everything that moves taken together. It works
while looking back in time too. It explains the first thing that
moves, or the object you select and choose with "Explain the selected object
instead".

**How real the physics is.** `tests/realism.test.ts` measures the simulation
against the textbook formula for falling, throwing, Newton's laws, collisions,
bouncing, sliding and rolling down slopes, pendulums, springs, levers,
floating and pulleys, each within a few per cent. DESIGN.md lists what is
deliberately simplified (moving air, magnets, heat, fire, water).

**Flowing water.** Loose water is made of drops that pour, slosh, run
downhill, fall off edges, gather in dips and find their own level. It comes
from melting ice, from a Tap (Special list), or from a drawing marked "Loose
water", which turns into water when Play is pressed. Wood floats in it and
stone sinks, a wave carries things along, falling water turns a wheel, a wet
floor is slippery, and water puts out fire. A page holds up to 900 drops,
about 11 square metres of water. "Still water", the calm pool from before, is
still there, and swallows loose water that reaches it.

**Fire.** Wood, rubber, foam and cardboard that you draw can catch fire.
Each catches when it has been hot enough for a moment (foam and cardboard
easily, wood less so, rubber least), which only a heater or another fire can
do. A burning thing shrinks to nothing, leaves a scorch mark, lets go of
whatever was joined to it, and lights what is touching or very near it.
Water puts fire out, and a thing that is wet does not catch.
In a puzzle, the attempt fails if the thing that must reach the goal touches
fire. A puzzle's own scenery never burns.

**Planets.** One more behaviour in the Special list: a planet pulls
everything towards its middle, harder the closer it is, so things thrown
past it curve, and thrown at the right speed they go round and round. A
launcher can now be set to Gentle, Medium or Hard. On a page with no
gravity there is no air either: what is moving keeps moving.

**Measuring and looking back.** Speed arrows, balance points (centres of
mass), a trail, and a graph of speed and height against time can be turned on
from the bottom of the properties panel. When a run is paused, a slider winds
the picture back over its last 30 seconds. This is for looking only: Play
always carries on from where the run had got to.

**Science Lab.** Fourteen prepared experiments, each with a question, things
to try and an explanation: falling, friction, bouncing, pendulums, balance,
floating, magnets, wind, thrust, gravity, orbits, melting, burning and
flowing water. Everything in them can be
changed and run again.

**Adventure.** 51 puzzles in eight worlds: Doodle Meadows (drawing, gravity
and ramps), Tinker Town (wheels, pins, glue, motors and ropes), Bridgewood
Valley (bridges, hanging ropes and counterweights), Contraption Factory
(conveyors, gears, lifts and chain reactions), Splashwater Islands
(floating, sinking and crossing water), Skybound Kingdom (wind, thrust and
balance), Cosmic Sketchbook (the Moon, a giant planet, empty space and orbits) and
the Grand Inventor's Laboratory (where the player writes the automation
rules that run ready-built machines). Each has more than one
solution, and the game judges them from the real physics. There is a world map
(solving a puzzle opens the next two), free three-step hints (words, a sketch,
a worked example you can undo), a solved screen, and an Inventor's Notebook
with achievements and best results.

**Marble Run Studio.** Draw tracks between a marble dispenser and a cup, choose
how many marbles and how far apart they are let go, and see how many get home.

**Inventor Workshop.** Three open build challenges with every tool, material
and ready-made machine on offer.

**Engineering Challenges.** Four builds to a specification with a limit on
how many pieces may be used: a tall tower, an egg drop, a cargo run and a
long drive from a marked building space.

**Rescue Missions.** Three animals to bring somewhere safe (a hedgehog, a
turtle and a fox). They must arrive gently: a hard bump fails the attempt,
and the game says so.

**Chain Reaction Workshop.** Three challenges where the ball must get home
and a number of different kinds of thing must happen on the way. The game
counts the kinds as they happen.

**Level Creator.** Draw a level, mark stars and places to reach, choose what
the player gets (parts, materials, special parts, a piece limit, a building
box), then play it as a player would. Levels are saved and opened like
scenes, in the browser or as files.

**Settings.** Sound effects and, separately, quiet background music; reading
aloud of goals, hints and explanations where the browser has a voice; seven
page styles (Classic Sketchbook, Graph Paper, Chalkboard, Engineering
Blueprint, Whiteboard, Watercolour Notebook, Dark Laboratory); high contrast,
bigger buttons, bigger writing and less motion; and three complexity levels.
Progress and settings are kept in this browser.

**First steps.** A new player gets three short tips in the first puzzle and
in the Sandbox (draw, press Play, Reset and try again). Each is put away by
doing what it says, and the guide can be skipped or asked for again.

**Players.** The Players button on the main menu keeps a list of up to eight
people who share the computer. Each has their own progress, achievements,
saved scenes and machines, unfinished levels and settings; switching player
brings theirs back. There are no accounts or passwords, and nothing leaves the
browser. Players can be renamed, and removed along with what they saved.

**Taking turns.** On the same screen, two to four players can take turns at
one computer: each adds one piece and the turn passes on. Whose turn it is
shows at the top of the page with a Pass button, and a solved puzzle says who
placed how many pieces.

Milestone 6 is finished apart from measuring speed on a real machine.
Installing the game for offline use was dropped from the plan
(see [DESIGN.md](DESIGN.md) §12).

## Publishing

Every push to `main` runs the tests and, if they pass, publishes the site to
GitHub Pages. There is nothing to build by hand.

## Working locally (optional)

```bash
npm install
```

```bash
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Live preview at a local address |
| `npm run typecheck` | Type-check the source |
| `npm test` | Unit and headless physics tests |
| `npm run build` | Build the site into `dist/` |
| `npm run test:e2e` | Browser tests against the built site (run `npm run build` first) |
