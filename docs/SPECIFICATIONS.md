# **PHYSICS WORKSHOP — A MODERN PHYSICS PUZZLE GAME AND CREATIVE ENGINEERING PLAYGROUND**

## **1\. ROLE AND PRIMARY OBJECTIVE**

Act as a senior game designer, gameplay programmer, physics simulation engineer, UI/UX designer, educational technology specialist, creative director, and software quality assurance engineer.

Your task is to design, develop, test, and deliver a fully playable interactive web application called **Physics Workshop**.

Create a modern spiritual successor to Crayon Physics Deluxe, combining the accessibility of freehand drawing with the creative engineering possibilities of Fantastic Contraption, World of Goo, Algodoo, Scribblenauts, marble-run construction toys, and modern physics sandboxes.

Do not directly copy copyrighted artwork, levels, characters, or interface designs from these products. Establish an original visual identity.

The fundamental experience is:

**Imagine → Draw → Build → Simulate → Observe → Discover → Improve**

Players should be able to draw an idea, transform it into a physical object, connect it to other objects, watch their invention work, understand why it works, and continually improve it.

This must be a genuine interactive game, not a static mockup, conceptual demonstration, or collection of nonfunctional interface elements.

## **2\. TARGET AUDIENCE**

Design for:

* Children ages 5–6 who enjoy drawing, building, and experimenting.  
* Children ages 7–10 who enjoy creative challenges, construction, science, and problem-solving.  
* Older children and adults who want sophisticated mechanical construction and physics experimentation.  
* Families who enjoy solving challenges together.

The web application must be approachable without being childish.

Provide three selectable interface complexity levels:

### **Little Inventor**

* Large, intuitive icons.  
* Minimal reading requirements.  
* Simple drawing and construction tools.  
* Optional narrated instructions.  
* Forgiving construction assistance.  
* Easy recovery from mistakes.

### **Explorer**

* Full drawing capabilities.  
* Material selection.  
* Mechanical components.  
* Engineering challenges.  
* Optional educational explanations.

### **Master Inventor**

* Advanced physical properties.  
* Precise construction controls.  
* Measurement tools.  
* Complex machinery.  
* Automation and advanced experimentation.

These are selectable interface configurations, not restrictive age categories.

## **3\. NONNEGOTIABLE DESIGN PRINCIPLES**

1. Freehand drawing is the defining mechanic.  
2. Drawn objects must participate in genuine physics simulation.  
3. Touchscreen interaction must be a first-class design consideration.  
4. Challenges must support multiple creative solutions.  
5. Experimentation must never be punished.  
6. Failure must be entertaining, informative, and easily reversible.  
7. The interface must prioritize usable drawing space.  
8. Educational content must complement play rather than interrupt it.  
9. Every visible feature must work.  
10. The application must be extensible without requiring fundamental architectural rewrites.  
11. Avoid advertisements, microtransactions, artificial waiting periods, and manipulative reward systems.  
12. Prioritize a smaller number of exceptionally polished systems over a large number of superficial features.

## **4\. ARTISTIC DIRECTION**

Create a premium, beautifully illustrated interactive sketchbook.

Visual characteristics:

* Warm, lightly textured paper.  
* Authentic-looking crayon and colored-pencil strokes.  
* Hand-drawn outlines.  
* Subtle watercolor and marker textures.  
* Beautiful, restrained environmental illustrations.  
* Organic shapes and playful visual details.  
* Distinct, readable physical materials.  
* Satisfying object movement and collision feedback.  
* A cohesive visual language across menus, tools, levels, and gameplay.  
* Professional-quality typography and iconography.

Support optional workspace themes:

* Classic sketchbook.  
* Graph paper.  
* Engineering blueprint.  
* Chalkboard.  
* Whiteboard.  
* Watercolor notebook.  
* Dark engineering laboratory.

Do not sacrifice gameplay readability for decorative artwork.

Avoid excessive gradients, generic dashboard styling, oversized cards, emoji-based interfaces, unnecessary glassmorphism, and clutter.

Use procedural drawing, Canvas rendering, SVG illustrations, and reusable textures where appropriate.

## **5\. CORE DRAWING ENGINE**

This is the most important development priority.

Implement a robust freehand drawing system that converts user-created strokes into simulated physical objects.

### **Drawing tools**

* Freehand crayon.  
* Straight line.  
* Rectangle.  
* Circle.  
* Ellipse.  
* Triangle.  
* Polygon.  
* Curved line.  
* Freeform closed shape.  
* Eraser.  
* Selection.  
* Move.  
* Rotate.  
* Resize.  
* Duplicate.  
* Group and ungroup.  
* Mirror.  
* Color selection.  
* Adjustable stroke thickness.

### **Freehand behavior**

Support both open and closed strokes.

Open strokes should become continuous physical objects such as ramps, curved tracks, beams, hooks, and irregular structures.

Closed strokes should become solid physical shapes.

The physical collision geometry must correspond closely to the visible drawing.

Implement:

* Stroke sampling.  
* Smoothing.  
* Point simplification.  
* Minimum point spacing.  
* Closed-shape detection.  
* Polygon validation.  
* Self-intersection handling.  
* Concave polygon decomposition or an equivalent reliable approach.  
* Compound collision bodies where appropriate.  
* Sensible mass and center-of-mass calculations.  
* Protection against tiny, degenerate, or unstable shapes.

Preserve the visual character of the original drawing while using optimized collision geometry.

Do not replace every freehand drawing with a rectangle or generic bounding box.

### **Drawing assistance**

Provide optional:

* Shape recognition.  
* Automatic circle correction.  
* Straight-line assistance.  
* Grid snapping.  
* Angle snapping.  
* Endpoint snapping.  
* Connection-point highlighting.  
* Symmetry drawing.  
* Alignment guides.  
* Suggested mechanical attachment points.

All assistance must be optional.

### **Physical object types**

Allow players to create:

* Dynamic objects affected by gravity.  
* Fixed objects anchored to the environment.  
* Decorative drawings that do not participate in physics.  
* Objects connected to existing bodies.  
* Objects with adjustable physical properties.

Clearly distinguish these object types visually.

## **6\. PHYSICS SIMULATION ENGINE**

Use a mature physics engine when supported by the artifact environment.

Prefer Matter.js, Rapier 2D, Planck.js, or another suitable established rigid-body physics engine.

Verify actual dependency availability before selecting the implementation.

Do not assume that an external library, CDN, package import, or network request will work inside the artifact.

If an established physics library cannot be used, implement a clearly scoped alternative that genuinely supports the required initial mechanics. Do not pretend that simplified animation is a complete physics simulation.

Support:

* Gravity.  
* Mass.  
* Density.  
* Inertia.  
* Friction.  
* Restitution.  
* Angular velocity.  
* Torque.  
* Collision response.  
* Static and dynamic bodies.  
* Compound bodies.  
* Mechanical constraints.  
* Sleeping bodies.  
* Stable stacking.  
* High-speed collision mitigation.  
* Adjustable simulation speed.

Use fixed-timestep simulation where practical.

Maintain a separation between rendering, input processing, physics simulation, scene definitions, and application state.

Prevent unstable physics configurations, runaway velocities, excessive object counts, and performance degradation.

## **7\. MATERIAL SYSTEM**

Implement physical materials that affect behavior, not merely appearance.

Initial materials:

| Material | Characteristics |
| ----- | ----- |
| Wood | Moderate density and friction |
| Steel | Heavy and rigid |
| Stone | Heavy with relatively high friction |
| Rubber | Elastic and bouncy |
| Foam | Lightweight |
| Ice | Very low friction |
| Cardboard | Lightweight and potentially breakable |
| Glass | Rigid and potentially fragile |

Advanced materials may include magnetic materials, fabric, springs, and specialized construction materials.

Provide visual textures and recognizable icons for each material.

Allow advanced users to customize:

* Density.  
* Friction.  
* Bounciness.  
* Strength, where supported.  
* Gravity interaction.  
* Collision behavior.  
* Fixed or movable state.

Do not claim that materials are scientifically accurate unless their behavior has been implemented and validated accordingly.

## **8\. MECHANICAL CONSTRUCTION SYSTEM**

Develop a reusable component library.

### **Foundational components**

* Wheels.  
* Axles.  
* Pivot points.  
* Hinges.  
* Fixed joints.  
* Ropes.  
* Springs.  
* Anchors.  
* Beams.  
* Balls.  
* Weights.  
* Motors.  
* Levers.

### **Advanced components**

* Gears.  
* Pulleys.  
* Pistons.  
* Sliders.  
* Conveyors.  
* Fans.  
* Thrusters.  
* Magnets.  
* Trampolines.  
* Switches.  
* Sensors.  
* Timers.  
* Trapdoors.  
* Launchers.  
* One-way gates.  
* Mechanical brakes.

Components must have meaningful functionality.

A motor must produce rotation. A spring must exert a restoring force. A sensor must detect an event. A switch must activate or deactivate a connected component.

Implement advanced components incrementally rather than presenting decorative, nonfunctional tools.

Allow players to attach components directly to freehand drawings.

Support reusable assemblies such as:

* Cars.  
* Catapults.  
* Cranes.  
* Elevators.  
* Marble launchers.  
* Drawbridges.  
* Gearboxes.  
* Pendulums.  
* Mechanical arms.

## **9\. SIMULATION AND EDITING CONTROLS**

Support two primary interaction modes.

### **Build Mode**

Physics is paused while players draw, position, connect, and modify objects.

### **Live Draw Mode**

Players can introduce new objects into a running simulation.

Provide:

* Play.  
* Pause.  
* Reset simulation.  
* Restore original construction.  
* Restart level.  
* Slow motion.  
* Adjustable simulation speed.  
* Single-step advancement.  
* Undo and redo.  
* Clear user-created objects.  
* Save construction.  
* Load construction.

Distinguish editing history from simulation history.

Resetting a simulation must not erase the player's construction.

Where practical, implement a bounded simulation recording system that supports rewinding, replaying, and inspecting important moments.

Do not promise unlimited replay history if memory limitations make it impractical.

## **10\. GAME MODES**

All game modes must share the same underlying physics and construction systems.

### **A. Adventure Mode**

A handcrafted physics puzzle campaign.

Players solve increasingly sophisticated challenges using drawing and mechanical construction.

Objectives include:

* Guide a ball to a star.  
* Cross a gap.  
* Deliver objects into containers.  
* Rescue stranded animals.  
* Construct a bridge.  
* Balance a platform.  
* Protect a fragile object.  
* Launch an object toward a target.  
* Transport cargo.  
* Activate a sequence of switches.  
* Build an automated machine.

Design puzzles around multiple valid solutions.

Avoid levels that require one exact drawing.

### **B. Free Draw Sandbox**

An unrestricted creative environment.

Include:

* Unlimited construction within reasonable performance limits.  
* Adjustable world size.  
* Configurable gravity.  
* Environmental presets.  
* Materials.  
* Mechanical components.  
* Object templates.  
* Saveable inventions.  
* Optional physics overlays.

Provide example scenes that can be modified or dismantled.

### **C. Marble Run Studio**

Allow players to draw and construct functional marble tracks.

Support:

* Straight and curved tracks.  
* Funnels.  
* Switches.  
* Branching paths.  
* Loops.  
* Multiple marbles.  
* Launchers.  
* Catchers.  
* Elevators.  
* Domino triggers.  
* Gates.  
* Timed releases.  
* Mechanical obstacles.

Track surfaces must have reliable collision behavior.

Allow players to build elaborate marble runs rather than merely assemble predefined track pieces.

### **D. Inventor Workshop**

A mechanical engineering construction environment.

Provide challenges and templates involving:

* Cars.  
* Bridges.  
* Towers.  
* Catapults.  
* Cranes.  
* Elevators.  
* Pendulums.  
* Seesaws.  
* Wind-powered machines.  
* Mechanical arms.  
* Clockwork mechanisms.

Allow freehand drawings to become custom chassis, structural components, counterweights, and machine parts.

### **E. Chain Reaction Workshop**

Create Rube Goldberg-style machines.

Support:

* Dominoes.  
* Falling objects.  
* Ramps.  
* Switches.  
* Levers.  
* Pendulums.  
* Sensors.  
* Timers.  
* Mechanical triggers.  
* Sequential events.

Include challenges requiring a specified number of distinct mechanical events.

### **F. Engineering Challenges**

Provide performance-based construction objectives.

Examples:

* Build a bridge that supports increasing weight.  
* Construct the tallest stable tower.  
* Design a vehicle that travels a specified distance.  
* Protect an egg from a fall.  
* Build a launcher that reaches a target.  
* Transport cargo using limited materials.  
* Construct a machine that operates automatically.

Support optional restrictions involving object count, material budgets, energy, and available components.

### **G. Rescue Missions**

Create charming, illustrated scenarios involving animals, supplies, and environmental obstacles.

Examples:

* Rescue a fox stranded across a river.  
* Deliver food to a woodland animal.  
* Transport supplies up a mountain.  
* Help a turtle cross an obstacle.  
* Lower an injured animal safely to the ground.

Use physical objectives rather than scripted success animations.

### **H. Science Laboratory**

Provide interactive physics experiments.

Topics include:

* Gravity.  
* Mass.  
* Friction.  
* Momentum.  
* Collisions.  
* Elasticity.  
* Levers.  
* Torque.  
* Balance.  
* Springs.  
* Energy.  
* Magnetism.  
* Buoyancy.  
* Wind.

Use a predict-test-observe-explain approach.

Allow users to modify variables and repeat experiments.

Include optional:

* Velocity vectors.  
* Force vectors.  
* Center-of-mass indicators.  
* Trajectory traces.  
* Distance measurements.  
* Angle measurements.  
* Timers.  
* Graphs.  
* Experiment comparisons.

Clearly distinguish simplified game models from real-world physical behavior.

### **I. Level Creator**

Allow users to design their own challenges.

Support:

* Environment construction.  
* Fixed terrain.  
* Starting objects.  
* Goals.  
* Collectibles.  
* Hazards.  
* Restricted drawing zones.  
* Available tools.  
* Material limits.  
* Win conditions.  
* Optional objectives.  
* Difficulty settings.  
* Test mode.  
* Save and load.  
* Import and export.

Provide a clear separation between level-authoring mode and level-playing mode.

## **11\. ADVENTURE CAMPAIGN**

Design the campaign architecture to eventually support approximately 120 handcrafted levels across eight worlds.

### **World 1: Doodle Meadows**

Gravity, drawing, ramps, basic movement, and simple shapes.

### **World 2: Tinker Town**

Wheels, axles, hinges, levers, and vehicles.

### **World 3: Bridgewood Valley**

Bridges, structural stability, counterweights, and ropes.

### **World 4: Contraption Factory**

Motors, conveyors, gears, and chain reactions.

### **World 5: Splashwater Islands**

Floating structures, boats, and buoyancy.

### **World 6: Skybound Kingdom**

Wind, propulsion, balance, and aerial transport.

### **World 7: Cosmic Sketchbook**

Variable gravity, inertia, and space-themed construction.

### **World 8: Grand Inventor's Laboratory**

Complex machinery, automation, and open-ended engineering.

Do not create 120 superficial or repetitive levels simply to satisfy a numerical target.

For the first playable release, prioritize 20–25 genuinely distinct, tested challenges concentrated around the foundational mechanics.

Unlock later worlds only when their required physics systems have been implemented.

## **12\. AUTOMATION AND LOGIC**

Eventually support accessible visual programming.

Players should be able to connect events and actions without writing code.

Example:

WHEN a marble touches a sensor

THEN wait two seconds

THEN activate a motor

THEN open a gate

Support:

* Collision triggers.  
* Proximity sensors.  
* Timers.  
* Counters.  
* Switches.  
* AND/OR conditions.  
* Toggle actions.  
* Motor activation.  
* Direction changes.  
* Gate activation.  
* Sequential events.

Provide visual connection lines and understandable component states.

The automation system must interact with the actual simulation.

## **13\. PROGRESSION AND REWARDS**

Reward creativity, discovery, and persistence.

Possible achievements:

* Elegant Solution.  
* Creative Construction.  
* Reliable Machine.  
* Spectacular Chain Reaction.  
* Engineering Excellence.  
* Minimal Materials.  
* Precision Builder.  
* Master Inventor.  
* Scientific Discovery.

Do not make minimal object count the universal measure of success.

Allow elaborate and imaginative solutions to be celebrated.

Implement an Inventor's Notebook containing:

* Completed challenges.  
* Saved inventions.  
* Scientific discoveries.  
* Achievements.  
* Unlocked environments.  
* Favorite creations.  
* Personal records.  
* Learning milestones.

Use measurable achievement criteria rather than pretending to assess subjective creativity automatically.

## **14\. BLUEPRINT AND INVENTION LIBRARY**

Allow players to save complete machines and reusable assemblies.

Support:

* Named inventions.  
* Automatically generated thumbnails.  
* Categories.  
* Favorites.  
* Duplicate and modify.  
* Insert into compatible scenes.  
* Import and export.  
* Preserve mechanical connections and physical properties.

Provide a collection of functional starter blueprints.

Examples:

* Simple car.  
* Suspension bridge.  
* Catapult.  
* Pendulum.  
* Marble launcher.  
* Crane.  
* Seesaw.  
* Motorized platform.

## **15\. USER INTERFACE AND EXPERIENCE**

Design tablet-first, particularly for landscape orientation, while supporting desktop and smaller mobile screens.

### **Main menu**

Provide visually distinctive access to:

* Continue Playing.  
* Adventure.  
* Sandbox.  
* Marble Run.  
* Inventor Workshop.  
* Chain Reactions.  
* Engineering Challenges.  
* Science Lab.  
* Level Creator.  
* My Inventions.

Only expose modes that are actually playable.

### **Gameplay interface**

Include:

* Collapsible drawing toolbar.  
* Contextual component library.  
* Material and color palette.  
* Large simulation controls.  
* Objective display.  
* Undo and redo.  
* Reset controls.  
* Hint system.  
* Zoom and pan.  
* Contextual object inspector.  
* Optional measurement overlays.

Keep the central canvas as large as possible.

Avoid persistent panels that consume excessive space.

### **Touch interaction**

Support:

* Finger drawing.  
* Stylus drawing.  
* Mouse input.  
* Two-finger pan.  
* Pinch-to-zoom.  
* Reliable object selection.  
* Large touch targets.  
* Drag-and-drop components.  
* Contextual editing handles.

Prevent accidental browser scrolling and zooming while interacting with the canvas.

Clearly distinguish drawing gestures from camera movement.

Ensure coordinates remain accurate when zoomed, panned, or resized.

## **16\. ACCESSIBILITY AND FAMILY FEATURES**

Include:

* Adjustable interface complexity.  
* Adjustable text size where practical.  
* High-contrast options.  
* Colorblind-friendly indicators.  
* Reduced-motion settings.  
* Sound and music controls.  
* Optional narrated instructions when supported.  
* Independent local player profiles.  
* Separate saved creations and progression.  
* No required accounts.  
* No external sharing of children's information.

Provide local collaborative play through shared construction and turn-taking.

Do not prioritize online multiplayer in the initial release.

## **17\. SOUND AND FEEDBACK**

Create satisfying feedback for:

* Drawing.  
* Placing components.  
* Attaching joints.  
* Rolling marbles.  
* Collisions.  
* Bouncing objects.  
* Breaking structures.  
* Activating mechanisms.  
* Completing challenges.  
* Discovering new concepts.

Use lightweight synthesized audio or available supported audio assets.

Avoid repetitive, intrusive sounds.

Provide independent sound and music controls.

## **18\. SAVE SYSTEM AND PERSISTENCE**

Persist:

* Player profiles.  
* Settings.  
* Campaign progress.  
* Achievements.  
* Saved inventions.  
* Custom levels.  
* Sandbox scenes.  
* Interface preferences.

Use storage capabilities that are genuinely available in the artifact environment.

If persistent storage is unavailable, provide reliable JSON export/import and clearly communicate the limitation.

Do not claim that progress is permanently saved if it is only held in temporary application memory.

Use versioned scene schemas to support future updates.

## **19\. TECHNICAL ARCHITECTURE**

Select technologies compatible with the actual artifact environment.

Prefer a modular architecture using:

* A reliable rigid-body physics engine.  
* Pointer Events.  
* Structured scene definitions.  
* Reusable UI components.  
* Centralized application state.  
* A versioned serialization system.

Organize the application around:

* Physics engine adapter.  
* Rendering engine.  
* Drawing and stroke processor.  
* Input manager.  
* Camera manager.  
* Construction system.  
* Material registry.  
* Component registry.  
* Constraint manager.  
* Simulation controller.  
* Objective evaluator.  
* Level registry.  
* Save manager.  
* Achievement system.  
* Audio manager.  
* Educational experiment system.

Game modes should be configurations of shared systems, not separate duplicated implementations.

Design the artifact so it can eventually be exported into a standalone browser application or progressive web application.

## **20\. DEVELOPMENT PRIORITIES**

### **Phase 1: Core drawing and physics**

Implement and test:

* Freehand physical drawing.  
* Open and closed shapes.  
* Basic shape tools.  
* Static and dynamic objects.  
* Reliable collisions.  
* Gravity.  
* Material behavior.  
* Build and simulation modes.  
* Touch controls.  
* Camera controls.  
* Undo and redo.  
* Reset behavior.  
* Sandbox.

This phase is the foundation of the entire product.

### **Phase 2: Playable puzzle game**

Implement:

* Adventure progression.  
* 20–25 tested levels.  
* Multiple objective types.  
* Hints.  
* Challenge completion.  
* Basic achievements.  
* Save and load.  
* Polished navigation.

### **Phase 3: Mechanical workshop**

Implement:

* Wheels.  
* Axles.  
* Hinges.  
* Springs.  
* Ropes.  
* Motors.  
* Anchors.  
* Reusable assemblies.  
* Inventor Workshop.  
* Marble Run Studio.

### **Phase 4: Expanded creative modes**

Implement:

* Chain reactions.  
* Engineering challenges.  
* Rescue missions.  
* Level creator.  
* Blueprint library.

### **Phase 5: Educational and advanced systems**

Implement:

* Science Laboratory.  
* Measurement overlays.  
* Simulation replay.  
* Advanced materials.  
* Automation.  
* Environmental forces.  
* Expanded campaign.

### **Phase 6: Production polish**

Improve:

* Visual presentation.  
* Sound.  
* Accessibility.  
* Performance.  
* Responsive layouts.  
* Input reliability.  
* Persistence.  
* Stability.  
* Onboarding.  
* Content variety.

These phases are implementation priorities, not permission to stop after producing a development plan.

## **21\. TESTING AND QUALITY ASSURANCE**

Conduct your own testing using available execution and preview capabilities.

Test at minimum:

* Drawing a straight ramp.  
* Drawing a curved ramp.  
* Drawing a closed irregular shape.  
* Rolling a ball across a drawn surface.  
* Drawing a bridge across a gap.  
* Stacking physical objects.  
* Attaching a wheel to a drawn chassis.  
* Connecting a hinge.  
* Connecting a spring.  
* Activating a motor.  
* Resetting a simulation without losing construction.  
* Undoing and redoing edits.  
* Completing a level through actual physics.  
* Saving and restoring a scene.  
* Drawing while zoomed and panned.  
* Resizing the application.  
* Handling invalid or excessively complex drawings.  
* Running scenes with many objects.  
* Switching between game modes.

Validate objective detection against actual physical state.

Prevent:

* Objects falling through surfaces unnecessarily.  
* Invisible collision geometry.  
* Exploding constraints.  
* Incorrect touch coordinates.  
* Accidental duplicate objects.  
* Broken undo history.  
* Lost constructions.  
* Nonfunctional buttons.  
* False level completion.  
* Severe performance degradation.

If direct testing is unavailable, distinguish code review and reasoning from actual executed tests.
