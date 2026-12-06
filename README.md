# Physics Workshop

A web game where you draw shapes and they become physical objects.

- **Play:** https://jskenney.github.io/physics/
- **Plan:** [DESIGN.md](DESIGN.md)
- **Original brief:** [docs/SPECIFICATIONS.md](docs/SPECIFICATIONS.md)

## Status

Milestones 1 to 3 (the planned version 1) are in place, and so is the first
half of Milestone 4: breakable materials, Engineering Challenges and Rescue
Missions.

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
ready-made ones (motor car, seesaw, pendulum, catapult, spinner) to take apart.

**Adventure.** 24 puzzles in three worlds: Doodle Meadows (drawing, gravity
and ramps), Tinker Town (wheels, pins, glue, motors and ropes) and Bridgewood
Valley (bridges, hanging ropes and counterweights). Each has more than one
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

**Settings.** Sound; three page styles (Classic Sketchbook, Graph Paper,
Chalkboard); high contrast, bigger buttons and less motion; and three
complexity levels. Progress and settings are kept in this browser.

Next, when wanted, is the second half of Milestone 4: switches and sensors,
trapdoors, conveyors, launchers and the like, the Chain Reaction Workshop, the
Level Creator and a blueprint library (see [DESIGN.md](DESIGN.md) §12 and
§12a).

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
