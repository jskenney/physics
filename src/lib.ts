/**
 * The physics of Physics Workshop as a library, for other games to build on: the scene format
 * and the engine that runs it, with nothing that draws or touches the page.
 *
 * Built by `npm run build:lib` into one file, dist-lib/physics-workshop.mjs.
 */
export { createPlanckWorld } from './physics/planck';
export type { BodyState, Force, PartEvent, PhysicsWorld } from './physics/adapter';
export { emptyScene, validateScene } from './scene/schema';
export type { BodyDef, JointDef, SceneDoc, ShapeDef } from './scene/schema';
export { getMaterial, allMaterials } from './materials/registry';
/** The length of one step of the simulation (s). */
export { STEP } from './sim/simulation';
