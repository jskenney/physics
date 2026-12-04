# Physics Workshop

A web game where you draw shapes and they become physical objects.

- **Play:** https://jskenney.github.io/physics/
- **Plan:** [DESIGN.md](DESIGN.md)
- **Original brief:** [docs/SPECIFICATIONS.md](docs/SPECIFICATIONS.md)

## Status

Milestone 1 (drawing and sandbox) is in place. You can draw freehand lines and
closed shapes that become physical objects, use line, box, circle and
multi-corner shape tools, choose moving / fixed / decoration and one of six
materials, then play, pause, step, slow down and reset. Select, move, rotate,
resize, duplicate, erase, undo and redo all work, you can keep drawing while
the simulation runs, and pages are kept in the browser or saved to a file.

Next is Milestone 2: the first ten puzzle levels.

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
