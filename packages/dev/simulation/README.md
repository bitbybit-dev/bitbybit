# @bitbybit-dev/simulation

Mechanisms in TypeScript, with no WebAssembly and no CAD kernel: hinges, linkages, robot arms and humanoids described as plain JSON, posed at their joint values, and solved in real time so a hand follows a target. With a physics engine beside it, they also carry, fall and push.

<img src="https://bitbybit.dev/files/site/git-cover.png" alt="Picture showing bitbybit.dev platform">

> **Beta.** The API's names and inputs may still change before the first stable version.

> **WARNING: robots and other machines can seriously injure or kill.** This package is for design and visualisation. A real machine may move differently from what it shows. Have a qualified person check every motion on the real machine before you rely on it, and read the [safety notice](https://github.com/bitbybit-dev/bitbybit/blob/master/packages/dev/simulation/SAFETY.md) first.

## Overview

A mechanism is a list of joints between links, with named connectors on the links and, for balance, the links' masses. The package stands it at its joint values (forward kinematics), finds the values that bring its connectors to targets (inverse kinematics), closes its loops, keeps every joint within its limits, and says in words what it could not do.

Works in **Node.js** and in the **browser**. It depends only on [@bitbybit-dev/base](https://www.npmjs.com/package/@bitbybit-dev/base), and is part of the `bitbybit` object of the renderer packages as `bitbybit.simulation`.

## Quick start

```bash
npm install @bitbybit-dev/simulation
```

```typescript
import { SimulationService } from "@bitbybit-dev/simulation";
import type { Base } from "@bitbybit-dev/simulation";

const { mechanisms } = new SimulationService();
const at = (x: number): Base.Frame => ({ origin: [x, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] });

const arm = mechanisms.create({
    joints: [
        mechanisms.joint({ name: "shoulder", child: "upper arm", frame: at(0) }),
        mechanisms.joint({ name: "elbow", parent: "upper arm", child: "forearm", frame: at(60), angleLimits: [0, 150] }),
    ],
    connectors: [mechanisms.connector({ name: "hand", link: "forearm", frame: at(110) })],
});

const target = mechanisms.pointTarget({ connector: "hand", point: [70, 40, 0] });
const { values, reached, message } = mechanisms.reach({ mechanism: arm, targets: [target] });
const { links } = mechanisms.pose({ mechanism: arm, values });

console.log(reached, message);
console.log(values.map(value => value.toFixed(1)));
console.log(links.map(({ link, matrix }) => `${link}: ${matrix.slice(12, 15).map(part => part.toFixed(1)).join(", ")}`));
```

Run it with `npx tsx arm.ts`. Compiled to JavaScript, run it as `node --import=extensionless/register arm.js` with the [extensionless](https://www.npmjs.com/package/extensionless) package installed: the package's own imports leave out file extensions, which plain `node` does not resolve.

## A robot people can pull and play

`robots` makes generic machines from a few sizes: a six-axis arm, a cobot, a SCARA, a delta robot, a rail, a turntable and a humanoid. `tools` makes what goes on their end. `motion` moves any mechanism along a path, and `motion.live` holds one that a clock plays and people pull.

```typescript
import { SimulationService } from "@bitbybit-dev/simulation";
import type { Base } from "@bitbybit-dev/simulation";
import { Clock } from "@bitbybit-dev/base";

const { robots, motion } = new SimulationService();

const arm = robots.sixAxisArm({ upperArm: 0.45, forearm: 0.45 });
const points: Base.Point3[] = [[0.5, 0.4, 0.2], [0.5, 0.6, 0], [0.5, 0.4, -0.2]];
const weld = motion.alongPoints({ mechanism: arm, connector: "tool", points, seconds: 4 });
console.log(weld.message);

const clock = new Clock({ seconds: 4 });
const live = motion.live({ mechanism: arm, motion: weld, clock });
live.subscribe(() => console.log(live.values.map(value => value.toFixed(0)).join(", ")));
clock.play();
clock.advance(500);
live.commit({ "tool.position": [0.6, 0.3, 0] });
```

In an app, `bitbybit.time.clock` gives a clock that runs with the scene, for `motion.live` to go by; without a clock the mechanism stands at the start of its motion. An app of your own calls the functions in `bitbybit.context.renderLoopBag` on every frame, each with the milliseconds since the frame before, or the clock stands still; the README of each renderer package has the lines for its engine. `draw.drawAny` draws `live` once and keeps the drawing up to date: a line for every link, the axis of every joint and the frames of the connectors. The drawing has handles too: a gizmo to pull the tool by, and a dial or a rail for every joint that can turn or slide by itself. `handles` and `handleNames` choose which, and `live.handles` lists them for a user interface of your own. A gizmo stands on its connector; where it would cover the tool, `handleOffset` puts it beside, such as `[0, 0.2, 0]` for 20 cm above in a scene in meters, joined by a thin line, and the tool still turns about its own point. Handles stand where the mechanism does, so to put a robot elsewhere, move the mechanism and not its drawing. In an app of your own with three.js or PlayCanvas, set `bitbybit.context.view` before you draw, so that the handles know the camera: `bitbybit.context.view = { camera, canvas: renderer.domElement, orbit }`. Babylon.js needs no such setting, and the ready-made runners make it for you. `draw.moveWithLink` fastens drawn parts to the links.

## Robots of known makers, and your own from a data sheet

Each maker has a method of its own, `robots.universalRobots`, `robots.franka`, `robots.kuka`, `robots.abb` and `robots.ufactory`, which makes any of the arms in that maker's list with the sizes and joint limits the maker publishes. `robots.modelInfo` gives what such an arm carries, how far it reaches, how fast its joints go and which documents the numbers come from. Any other arm can be typed in from the axis table of its data sheet, the Denavit-Hartenberg parameters:

```typescript
import { Simulation, SimulationService } from "@bitbybit-dev/simulation";

const { mechanisms, robots } = new SimulationService();
const { universalRobotsModelEnum, axisConventionEnum } = Simulation;

const cobot = robots.universalRobots({ model: universalRobotsModelEnum.ur10e });
const { payload, reach } = robots.modelInfo({ mechanism: cobot });
console.log(`carries ${payload} kg, reaches ${reach} m, has ${cobot.joints.length} joints`);

const own = robots.fromAxisTable({
    convention: axisConventionEnum.standard,
    axes: [
        { name: "base", d: 0.3, alpha: 90, limits: [-170, 170] },
        { name: "shoulder", a: 0.4, limits: [0, 180], value: 60 },
        { name: "elbow", a: 0.35, limits: [-150, 150], value: -90 },
    ],
});
console.log(mechanisms.inspect({ mechanism: own }).values.map(({ joint, most }) => `${joint} up to ${most}`));
```

A maker may change its numbers and a real arm differs a little from its data sheet, so use the calibration of the arm itself for exact work. The names are used only to say which robot is meant; see [Trademarks](#trademarks).

## A robot from its URDF

Most robots have a URDF, the file ROS and other robot tools describe them by. `robots.fromUrdf` makes a mechanism of its text, with its links, joints, limits, speeds and weights, and joints that follow others:

```typescript
import { SimulationService } from "@bitbybit-dev/simulation";

const { mechanisms, robots } = new SimulationService();
const urdf = `<robot name="door">
    <link name="wall"/><link name="leaf"/>
    <joint name="hinge" type="revolute"><parent link="wall"/><child link="leaf"/><axis xyz="0 0 1"/><limit lower="0" upper="1.9" velocity="1" effort="5"/></joint>
</robot>`;

console.log(robots.urdfInfo({ urdf }).files);
const door = robots.fromUrdf({ urdf });
console.log(mechanisms.inspect({ mechanism: door }).values.map(({ joint, most }) => `${joint} up to ${most?.toFixed(0)}`));
```

Its meshes come from `folder`, the web address of the folder with the robot's packages, which stands in for `package://`. `urdfInfo` lists the files that have to be there, names those that come from a web address of their own, and says what of the URDF is not read or not kept. Paths such as `../meshes/arm.stl` count from `folder` too, so give the folder the URDF itself lies in for those. Glb, STL, Collada and OBJ files are; textures are not. A xacro file has to be turned into a URDF first, with ROS's own `xacro`. The robot file and its meshes have a licence of their own; check it before you publish them.

Many URDFs write a hip or a shoulder as three turning joints with empty links between them. The two links at its ends are then not on one joint and touch where they meet, so name them with `collisions.mayTouch` when you look for collisions.

## Millimeters, inches and other sizes

Robots and tools are made in meters unless you name another unit: `mm`, `cm`, `m` or `in`. The sizes you type are in it, the machine comes out in it, and it says so in its `unit`. The defaults of its sizes are written in meters, so a gripper's `length` is `0.15`; one you leave out is converted, and in millimeters the same gripper is 150 long. An object made with `new GripperDto()` already holds the `0.15`, so it counts as a number you gave and is not converted. Machines and tools in different units still fit together: `mechanisms.mount` converts what is mounted, and counts one that names no unit as being in the other's.

```typescript
import { SimulationService } from "@bitbybit-dev/simulation";
import { Base } from "@bitbybit-dev/base";

const { mechanisms, robots, tools } = new SimulationService();
const { millimetre, inch } = Base.unitOfLengthEnum;

const arm = robots.universalRobots({ unit: millimetre });
const cutter = tools.endMill({ diameter: 0.5, unit: inch });
const mill = mechanisms.mount({ mechanism: arm, mounted: tools.spindle({ cutter, unit: millimetre }) });
console.log(mill.unit);

const inMeters = mechanisms.toUnit({ mechanism: mill, unit: Base.unitOfLengthEnum.metre });
const half = mechanisms.scale({ mechanism: arm, factor: 0.5 });
console.log(inMeters.unit, half.model === undefined);
```

`mechanisms.toUnit` writes a machine's lengths in another unit; it stays the same machine. `mechanisms.scale` makes it larger or smaller about a point; it is then no longer the maker's model, and its weights stay as they were. Degrees, kilograms and the numbers of `robots.modelInfo` and `tools.modelInfo`, which are in meters, never change. A mechanism of your own needs no unit: without one its lengths are the scene's, and nothing is converted. Make targets, paths and stances after you convert or resize, since they keep the numbers they were made with.

A shape file counts as meters on a machine that names its unit. A glb always is, and a Collada file tells its unit; an STL or OBJ is often drawn in millimeters, so give `scale: 1` for one of those on a machine in millimeters, and `scale: 0.001` on one in meters.

## Tools and the tool point

`tools` makes what an arm works with from a few sizes: a gripper, a suction cup, a spindle with an end mill or a saw blade, a hot wire for foam, a diamond wire for stone, and a tool changer with its plates. Each brings its weight and a 3D shape, and its connector `tcp` is the tool point, the place it works at. Put it on the arm and bring `tcp` to the part instead of the arm's own `tool`:

```typescript
import { SimulationService } from "@bitbybit-dev/simulation";

const { mechanisms, robots, tools } = new SimulationService();

const spindle = tools.spindle({ cutter: tools.endMill({ diameter: 0.012 }) });
const mill = mechanisms.mount({ mechanism: robots.kuka({}), mounted: spindle });
const target = mechanisms.frameTarget({ connector: "tcp", frame: { origin: [1.8, 1, 0], normal: [0, -1, 0], direction: [1, 0, 0] } });
console.log(mechanisms.reach({ mechanism: mill, targets: [target] }).message);

const torch = tools.create({ toolPoint: tools.toolPoint({ position: [0.05, 0, 0.35], angles: [0, 45, 0] }), mass: 3.2 });
console.log(tools.checkLoad({ robot: robots.universalRobots({}), tool: torch }).message);
```

A cutter turns with its spindle and a wire cuts anywhere along it, so the arm is free to choose there, and reaches more. `tools.create` makes a tool of your own from its tool point, its weight, and a shape file or a few bodies given by their sizes. `tools.toolPoint` takes the position and the three angles a robot's screen shows for a tool, the position in the tool's unit: 350 mm there is `0.35` for a tool in meters. A screen that shows a rotation vector or a quaternion shows other numbers. `tools.checkLoad` compares a tool's weight with what the maker says the robot carries. That is the weight alone: how much an arm carries also depends on how far out the weight is, which the maker's load diagram shows.

The `tip` of an end mill is what its cutting end is like, and its shape is drawn to its sizes:

| `tip` | For | Its sizes |
|---|---|---|
| `flat` | pockets and flat floors | |
| `ball` | curved surfaces | |
| `bullNose` | flat floors with a rounded edge | `cornerRadius` |
| `taper` | deep, steep walls and fine relief | `tipDiameter`, `cornerRadius`, `angle` |
| `vBit` | engraving and chamfers | `angle` |

`diameter` is the width of the cutter itself and `angle` the whole angle between the two sides. For a V with a flat end, take a `taper` with a `cornerRadius` of 0. A tip so slim that it reaches the holder ends there, before it is as wide. The tool point is at the very end, on the axis, for every tip.

These tools are no product of a maker, only typical shapes and weights. For a real one, type in its own sizes and weight, or take one of the makers' grippers.

### Grippers of known makers

`tools.robotiq` makes the 2F-85, the 2F-140 and the Hand-E, `tools.franka` the Franka Hand and `tools.ufactory` the xArm Gripper, each with the opening, the weight and the tool point its maker publishes, turned on the flange as the maker mounts it. For Robotiq's that includes the coupling between the gripper and the arm. Their fingers open and close as the real ones do, on a linkage or on a slide, and `tools.fingerValue` gives the joint's value for a width between the fingertips:

```typescript
import { Simulation, SimulationService } from "@bitbybit-dev/simulation";

const { mechanisms, robots, tools } = new SimulationService();

const gripper = tools.robotiq({ model: Simulation.robotiqGripperEnum.twoFinger85 });
const { opening, mass, payload } = tools.modelInfo({ mechanism: gripper });
console.log(`opens ${opening} m, weighs ${mass} kg, carries ${payload} kg`);

const picker = mechanisms.mount({ mechanism: robots.universalRobots({}), mounted: gripper });
console.log(mechanisms.inspect({ mechanism: picker }).values.at(-1)?.joint, tools.fingerValue({ tool: picker, width: 0.05 }));
```

`tcp` is where the fingertips meet. Fingers on a linkage swing, so wide open their tips stand 12 to 26 mm behind it, depending on the gripper; the connectors `left tip` and `right tip` tell where. A robot in a [cell](#a-cell-in-which-tools-and-parts-change-hands) allows for that and brings the tips to the part, not `tcp`; with a target of your own you allow for it yourself. With `shapes: true` a gripper looks like the real one, on the terms told under [What a robot looks like](#what-a-robot-looks-like), and is drawn as lines when its file is not there.

## A cell in which tools and parts change hands

`cells` puts several things into one scene: robots, tools, racks, tables, parts. Each is an object with a name, and says what it stands on. A robot's steps then take an object and put it somewhere else, by name, so a robot can put its spindle in a rack, take a gripper and move the part:

```typescript
import { SimulationService } from "@bitbybit-dev/simulation";
import type { Base } from "@bitbybit-dev/simulation";

const { cells, mechanisms, robots, tools } = new SimulationService();
const at = (x: number, z: number, direction: Base.Vector3): Base.Frame => ({ origin: [x, 0, z], normal: [0, 1, 0], direction });

const places = 3;
const spacing = 0.4;
const cell = cells.create({
    objects: [
        cells.object({ name: "robot", mechanism: mechanisms.mount({ mechanism: robots.kuka({}), mounted: tools.changer({}) }) }),
        cells.object({ name: "rack", mechanism: cells.toolRack({ places, spacing, frame: at(0.2, -0.95, [0, 0, 1]) }) }),
        cells.object({ name: "table", mechanism: cells.table({ height: 0.5, columns: 2, frame: at(1.1, 0, [-1, 0, 0]) }) }),
        cells.object({ name: "part", mechanism: cells.part({}), on: "table", place: "place 1" }),
        cells.object({ name: "spindle", mechanism: tools.onChanger({ tool: tools.spindle({}) }), on: "robot", place: "tool" }),
        cells.object({ name: "gripper", mechanism: tools.onChanger({ tool: tools.gripper({}) }), on: "rack", place: "place 2" }),
    ],
});

const program = cells.program({
    cell,
    steps: [
        cells.putStep({ object: "spindle", on: "rack", place: "place 1" }),
        cells.takeStep({ object: "gripper" }),
        cells.takeStep({ object: "part" }),
        cells.putStep({ object: "part", on: "table", place: "place 2" }),
    ],
});
console.log(program.message);
console.log(program.handovers.map(({ time, object, on }) => `${time.toFixed(1)} s: ${object} to ${on}`));

const { objects } = cells.pose({ cell, motion: program, time: program.seconds });
console.log(objects.filter(({ on }) => on !== undefined).map(({ name, on, place }) => `${name} on ${on}, ${place}`));
```

- **Everything is set by numbers.** Give the rack more places, move it or lower the table, and the same steps still work, because they name places and not coordinates.
- **Any moment can be shown.** Where everything is follows from the cell, the program and the time alone. `cells.pose` gives one moment for `draw.drawAny`, and `cells.live` the whole cell on a clock, which can also be set back.
- **Two kinds of rack.** `toolRack` holds whole tools on their changer plates, `cutterRack` the cutters of a spindle by the collar of their holder.
- **What does not fit is refused in words.** Changer plates, cutter holders, spindles and racks name what they fit, such as `HSK-F63`. A tool that does not fit, a place that is taken or a part too wide for the fingers is told before anything plays, and so is the step it is in.
- **What takes a part.** A gripper closes its fingers to the part's width, and a suction cup or a magnet holds it as it is. Cutters, wires and torches take nothing. For a tool of your own that does, such as a magnet, make it with `tools.create({ ..., holds: true })`. A robot with two tools names the one to use in the step's `hand`.
- **Out of reach is told too.** A robot that cannot get to what it should take or put down stops there, and `message` says at which step and how far it missed.
- **Steps:** `takeStep`, `putStep`, `moveStep` to a frame or joint values, `followStep` along frames as in milling, `setStep` for a single joint such as a turntable, and `waitStep`. Frames can be given as seen from an object, so work on a part moves with the part. The lengths and speeds of a step made this way are in the `unit` it names, meters if none, and a cell in millimeters converts them. A step written by hand without a `unit` is in the cell's, as frames and the values of `setStep` always are.

The robot goes straight in and out over the `distance` you give, and by its joints in between. **It does not look out for obstacles:** let [`collisions`](#what-touches-or-comes-too-near) watch the way it takes, and add a `moveStep` where it should go round something. Joints with a speed limit, as those of the makers' arms, never go faster than that, unless a `setStep` gives its own `seconds`.

## What touches or comes too near

`collisions.check` looks at one moment: every robot, tool, cell and obstacle in the scene against every other, and each robot against itself. Two things that both stand still, such as a robot's foot and a machine, are not compared. It lists the bodies that touch or are nearer than `distance`, with how far apart they are, where, and in words:

```typescript
import { SimulationService } from "@bitbybit-dev/simulation";
import { BaseBitByBit } from "@bitbybit-dev/base";

const { collisions, mechanisms, tools } = new SimulationService();
const { mesh } = new BaseBitByBit();

const gripper = mechanisms.pose({ mechanism: tools.gripper({}) });
const post = mesh.toIndexed({ mesh: mesh.frustum({ center: [0, 0, 0.095], bottomRadius: 0.02, topRadius: 0.02, height: 0.3 }) });
const report = await collisions.check({ poses: [gripper, collisions.obstacle({ name: "post", mesh: post })], distance: 0.02 });
console.log(report.message);
console.log(report.pairs.map(({ first, second, label }) => `${first}, ${second}: ${label}`));
```

- **`draw.drawAny({ entity: report })` points them out:** the bodies in red where they touch and in yellow where they are only near, the outline where they cross, and the distance beside it. `draw.optionsCollisions` changes the colors or leaves parts out.
- **`collisions.live` does it while things move,** for what `motion.live` and `cells.live` give. Draw it once and it keeps up by itself, usually in a few milliseconds a picture.
- **What belongs together is left out:** links on one joint (for a link without a shape, the nearest one it is fastened to), parts that are fastened, a part and what holds it or what it stands on. Name whatever else may touch with `collisions.mayTouch`, such as a cutter and the part it mills, each as the report calls it: a second `cutter` is `cutter (2)`.
- **`distance` is in meters** unless you name its `unit`, and is converted to the unit of your mechanisms. Where none of them names one, give it in the lengths of your scene: the default of 0.01 warns of next to nothing in a scene of millimeters.
- **What has no shape is not checked,** and `message` says which links that are. Lines are no bodies, so give your robot [shapes](#what-a-robot-looks-like).
- **It is that one moment and no promise.** An empty `message` says nothing about the way between two moments, or about the real machine. Shapes are triangles, a little off the true surface, so keep a `distance` that allows for it.

## Under gravity

`physics` gives a robot, a mechanism or a cell its weight. Arms carry their load, parts fall, slide and pile up, and a motor gives no more than it can. It runs on [MuJoCo](https://mujoco.org), a physics engine made for robots. This package does not contain it: in the renderer packages Bitbybit loads it when physics is first used, and here you install it and hand it over:

```bash
npm install @bitbybit-dev/simulation @mujoco/mujoco
```

```typescript
import loadMujoco from "@mujoco/mujoco";
import { SimulationService } from "@bitbybit-dev/simulation";

const { cells, physics, robots } = new SimulationService({ engine: () => loadMujoco() });

const box = cells.part({ length: 0.2, width: 0.2, height: 0.1, mass: 2, frame: { origin: [0, 1, 0], normal: [0, 1, 0], direction: [1, 0, 0] } });
const cell = cells.create({ objects: [cells.object({ name: "box", mechanism: box, loose: true })] });
const fall = await physics.run({ scene: cell, seconds: 2 });
console.log(fall.message);

const loads = await physics.checkLoads({ scene: robots.sixAxisArm({ payload: 20 }), values: [0, 45, -45, 0, 0, 0] });
console.log(loads.loads.map(({ joint, most, limit }) => `${joint}: ${most.toFixed(0)} of ${limit?.toFixed(0) ?? "any"}`));
```

- **`physics.live`** runs with a clock and is drawn once, like `motion.live`. The clock can go back over what was worked out, and `live.push` gives something a shove. It runs until you call its `dispose`, drawn or not, which also gives its memory back.
- **`physics.run`** works the same out at once and gives a motion that plays on any clock.
- **`physics.checkLoads`** tells how much each motor has to give along a motion, beside what it can give. It needs no engine.
- **`physics.weigh`** fills in the weights from the shapes, and **`physics.toMjcf`** writes the scene as MuJoCo's own text, for its tools and for training.
- **`loose: true`** on an object of a cell lets it fall. Everything else stays where the cell holds it.
- **Weights and motors** come from the robot, the URDF or you: `mass`, `center`, `inertia`, `friction` and `contact` on a link, `motorForce`, `motorGive` and others on a joint. Where a weight is missing it is worked out from the shape, and the message says for which links. It also names the links whose shape did not load. A CAD part gives its own exactly: `occt.analysis.measure.massProperties`, and the mechanism of a design document's assembly brings it along.
- **What touches is simpler than what is seen.** Each body of a shape is wrapped without hollows, so a cup counts as full, and a shape from a file counts as one body. `showContact: true` shows it, and `contact` on a link replaces it. Model a box from its walls and things fall into it.
- **The numbers are estimates wherever nobody measured them,** friction above all. A run shows what may happen. It proves nothing about a real machine, as the section below says.

MuJoCo is published by Google DeepMind under the Apache License 2.0. To serve it from your own address in an app, set `GlobalCDNProvider.PHYSICS_ENGINE_URL` of `@bitbybit-dev/base` to your copy of `mujoco.js`, with `mujoco.wasm` and MuJoCo's [licence](https://github.com/google-deepmind/mujoco/blob/main/LICENSE) beside it.

## What a robot looks like

A mechanism is drawn as lines until its links have shapes. `mechanisms.withShapes` gives it those of a file of yours: a glb with one part for each link, named as the link is, or a glb, STL, Collada or OBJ file for each link by itself. Glb is the format to choose: it is one file, in meters, and brings its own colors.

```typescript
import { SimulationService } from "@bitbybit-dev/simulation";

const { mechanisms, robots } = new SimulationService();
const arm = robots.sixAxisArm({ upperArm: 0.45, forearm: 0.45 });

const whole = mechanisms.withShapes({ mechanism: arm, file: "https://example.com/my-arm.glb" });
const hand = mechanisms.withShapes({ mechanism: arm, link: "flange", file: "https://example.com/hand.stl", scale: 0.001 });
console.log([whole, hand].map(({ links = [] }) => links.filter(({ shape }) => shape !== undefined).length));
```

The files are loaded when the mechanism is drawn, and each only once. While one loads, and when it cannot be loaded, the link is drawn as lines and the console says why. Shapes change nothing about how a mechanism moves or how far it reaches; they are what [`collisions`](#what-touches-or-comes-too-near) compares. A file that brings normals keeps them; one without, as every STL, is smoothed: its roundings look round, and its edges and flat faces stay as they are. Textures, compressed glb files and glTF in several files are not read.

A real robot often carries more than its bare arm: a valve box, a hose package, a camera. `mechanisms.withAddOn` fastens such a part to a link, beside what the link shows already, and it moves with it. Every add-on has a name, and `mechanisms.withoutAddOns` takes off those you name, or all of them:

```typescript
import { SimulationService } from "@bitbybit-dev/simulation";

const { mechanisms, robots } = new SimulationService();
const arm = robots.sixAxisArm({ upperArm: 0.45, forearm: 0.45 });

const equipped = mechanisms.withAddOn({ mechanism: arm, link: "forearm", name: "camera", file: "https://example.com/camera.glb", frame: { origin: [0.4, 0.7, 0], normal: [0, 1, 0], direction: [1, 0, 0] } });
const bare = mechanisms.withoutAddOns({ mechanism: equipped, names: ["camera"] });
console.log([equipped, bare].map(({ links = [] }) => links.flatMap(({ addOns = [] }) => addOns).length));
```

A machine you designed yourself can bring both: a mechanism, and a glb with a part for each of its links. `mechanisms.fromDesign` takes the two, right-handed and with Y up, and stands them in the scene, moving as they were joined:

```typescript
import { SimulationService } from "@bitbybit-dev/simulation";

const { mechanisms } = new SimulationService();
const hinge = mechanisms.joint({ name: "hinge", child: "door", frame: { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] }, angleLimits: [0, 110] });
const exported = mechanisms.create({ joints: [hinge], unit: "mm" });

const door = mechanisms.fromDesign({ mechanism: exported, file: "https://example.com/door.glb" });
console.log(door.links?.map(({ name, shape }) => [name, shape?.part]));
```

For some of the makers' arms Bitbybit offers shapes made from those the makers publish; `shapes: true` asks for them, as in `robots.kuka({ model, shapes: true })`, and they are loaded from Bitbybit's server when the robot is drawn. **They are a convenience and can change or go away at any time**, and the robot is drawn as lines then. For work you depend on, bring your own files, or keep a copy on your own server and set `GlobalCDNProvider.BITBYBIT_LIBRARY_URL` of `@bitbybit-dev/base` to it. The makers' grippers have shapes the same way, as in `tools.robotiq({ shapes: true })`. As an add-on such a gripper keeps still: Franka's hand, `bitbybit:robots/franka-hand.glb`, goes to `link 7` of `robots.franka({})` with the frame `{ origin: [0.307, 0.59, 0], normal: [0, -1, 0], direction: [1, 0, 0] }`. The files are not part of this package or its licence: each comes under its maker's licence, whose text stands beside it on the server.

## How it works

- **A mechanism is a value.** It is plain JSON: save it, send it, write it by hand. `mechanisms.check` lists what is wrong with one, each with its place in the JSON and a sentence, and every other method refuses one that has issues. Nothing is kept between calls; only a live mechanism holds where it stands.
- **Everything is given where it stands in the model.** Joints and connectors are frames in the finished model's own coordinates, so a part drawn in its place needs no second coordinate system. `pose` gives each link the matrix that moves it from there.
- **A pose is a list of numbers,** one for each joint value in the order `mechanisms.inspect` lists them: degrees and model units.
- **The scene's coordinate system.** A Babylon.js scene is left-handed unless it is made right-handed; three.js and PlayCanvas are right-handed. With the conventions level set, `await bitbybit.setConventions(1)`, robots and the shapes on their links follow the scene, so they turn and look as the real ones do. `new SimulationService()` on its own works right-handed; `new SimulationService({ settings: () => ({ coordinateSystem }) })` says otherwise.
- **Joints.** `fastened`, `revolute`, `slider`, `cylindrical`, `planar`, `ball` and `free`, with limits, one joint following another by a ratio, as gears and mirrored grippers do, and joints that close a loop, as in a four-bar linkage or a six-leg platform, also one that is still open where it is modelled.
- **Targets.** A connector's point, its direction, its point and direction, or its whole frame, and a joint at a value. Several count at once, each with a weight, and one marked `must` holds before the others are tried.
- **Out of reach is an answer, not a failure.** The mechanism comes as near as it can and stays steady there; `message` says how far it stopped from the target, and `stopped` names the joints whose limits held it back. A joint that only happens to stand at its limit is in `atLimits` alone.
- **Near means near.** `reach` starts from the values it is given and changes them as little as it needs to, so an arm that follows a pointer does not jump. `posesFor` lists the other ways an arm can stand on the same frame.
- **Too fast is told as well.** A joint with a `speedLimit` that a motion moves faster than that is marked in the drawing, and `message` names it.
- **Singularities are told in advance.** `freedom` says in how many ways a connector can move from where it stands, how close it is to losing one, and which.
- **Balance.** Give `reach` the points a mechanism stands on and it keeps the middle of its mass above them.

## Before a real machine moves

This package is a design and visualisation aid. It works with ideal links and joints, and does not know what a real machine carries, how much it bends, or who stands beside it. A simulated motion, a target that is reached or a balance that is kept proves nothing about a real machine. The [safety notice](https://github.com/bitbybit-dev/bitbybit/blob/master/packages/dev/simulation/SAFETY.md) says why, and what to do first. In short:

- **Check every motion on the machine itself** and in its own controller, with a person qualified for it: first at reduced speed, with nobody within reach.
- **Keep the machine's own protection in place:** its limits, guards and emergency stop. Nothing in this package replaces them, or the risk assessment the law and the standards ask for.
- **Do not let these results alone decide** anything whose failure could hurt someone or cause serious damage.
- **Tell the people who use your app the same** when it shows motions they might run on a machine.

This is safety information, not a condition of the licence. The software comes as is, without warranty, as the MIT License says.

## Use It With an AI Agent

The free **[Bitbybit CAD MCP](https://learn.bitbybit.dev/learn/using-ai-with-bitbybit/mcp/bitbybit-mcp)** server lets your agent look up the exact signatures, defaults and examples of this package for the version you have installed.

## Licence

MIT. Some numbers of the makers' robots and grippers come from the makers' own open robot descriptions; [NOTICE](https://github.com/bitbybit-dev/bitbybit/blob/master/packages/dev/simulation/NOTICE) names them and carries their licences.

## Trademarks

Universal Robots, UR3e, UR5e, UR7e, UR8 Long, UR10e, UR12e, UR15, UR16e, UR18, UR20, UR30, Franka Robotics, Franka Research 3, Franka Hand, KUKA, LBR iiwa, KR CYBERTECH, KR IONTEC, KR QUANTEC, KR FORTEC, ABB, IRB, UFACTORY, xArm, Robotiq, 2F-85, 2F-140 and Hand-E are trademarks or names of their respective owners. This package and its documentation name them only to identify the robots and grippers whose published sizes and limits it describes. MuJoCo is a name of Google DeepMind, used here for the engine physics runs on. None of their owners sponsors, endorses or certifies this package, and it contains none of their drawings or 3D models.

## Links

| Resource | URL |
|----------|-----|
| **GitHub** | https://github.com/bitbybit-dev/bitbybit/tree/master/packages/dev/simulation |
| **Monorepo** | https://github.com/bitbybit-dev/bitbybit |
| **NPM** | https://www.npmjs.com/package/@bitbybit-dev/simulation |
| **Documentation** | https://learn.bitbybit.dev |
