# Physics Workshop

A web game where you draw shapes and they become physical objects.

- **Play:** https://jskenney.github.io/physics/
- **Plan:** [DESIGN.md](DESIGN.md)
- **Original brief:** [docs/SPECIFICATIONS.md](docs/SPECIFICATIONS.md)

## Status

Milestones 1 and 2 and the first half of Milestone 3 are in place.

**Sandbox.** Draw freehand lines and closed shapes that become physical
objects, use line, box, circle and multi-corner shape tools, choose moving /
fixed / decoration and one of six materials, then play, pause, step, slow down
and reset. Select, move, rotate, resize, duplicate, erase, undo and redo all
work, you can keep drawing while the simulation runs, and pages are kept in
the browser or saved to a file.

**Adventure.** World 1, Doodle Meadows, has ten puzzles about drawing, gravity
and ramps. Each has more than one solution, and the game judges them from the
real physics. There is a world map (solving a puzzle opens the next two),
free three-step hints (words, a sketch, a worked example you can undo), a
solved screen, an Inventor's Notebook with achievements and best results,
synthesized sound, and three complexity levels in Settings. Progress is kept
in this browser.

**Mechanical parts (first half of Milestone 3).** Wheels, pins, glue, motors,
springs and ropes attach to anything, including freehand shapes. Machines move,
copy and delete as one piece, and the sandbox has ready-made ones (motor car,
seesaw, pendulum, catapult, spinner) to take apart. World 2, Tinker Town, adds
eight puzzles built around them.

Next is the second half of Milestone 3: World 3, Inventor Workshop, Marble Run
Studio, themes and an accessibility pass.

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
