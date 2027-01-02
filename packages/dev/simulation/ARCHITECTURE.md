# Architecture - `@bitbybit-dev/simulation`

What lives where in this package, and what its parts promise each other, where the code alone does not say. The
conventions are in `CLAUDE.md` beside this file; the solver, `math.closestValues`, is described in
`packages/dev/base/ARCHITECTURE.md` ("Solving for values").

## Layers

| Folder | Holds |
|---|---|
| `lib/api` | the public service, its DTOs, and the JSON shapes that are a mechanism, a pose and a target |
| `lib/kinematics` | where links stand and what is asked of the solver. It knows links by number and nothing of names or JSON |
| `lib/mechanisms` | the check of a mechanism's JSON, its reading into numbers, what a pose hands to a drawing, a mechanism moved, mounted, in another unit or of another size, and the sentences results carry |
| `lib/motion` | values over time: the places along a path, the values at a time, and the live mechanism |
| `lib/robots` | the generic robots, each a function from a few sizes to a plain mechanism; the axis tables, the makers' models and the URDF reader |
| `lib/tools` | what an arm works with, each a function from a few sizes to a plain mechanism with its bodies, the makers' grippers, and a tool of the caller's own |
| `lib/cells` | objects that stand on one another and change hands, a robot's steps turned into a motion, and the racks, tables and parts |
| `lib/collisions` | what touches or comes too near in the poses it is given |
| `lib/physics` | mechanisms and cells under gravity, and the loads of motors |

`motion`, `robots` and `tools` stand on the public `mechanisms` service and hold no arithmetic of poses of their own. `cells`
asks that service for every way a robot goes, and stands the objects of a cell itself.

## Joints carry the state, not links

The joint values are what a pose is made of, and every link's place follows from them, so a joint can never come apart. Only
a loop needs more, because one of its joints has to be left out of the tree: that is what `closesLoop` says, and the caller
chooses it, since it decides which joints have values in the pose and which one follows.

## Where a mechanism's frames live

Every frame is given in the model's coordinates with the mechanism standing as modelled. The common robot formats chain each
joint's frame to the one before instead, which suits a data sheet and not a model: here a part is already drawn in its
place, an assembly's joints are already known there, and `pose` can give one matrix per link that moves the drawn part. A
joint's `angle`, `offset`, `x`, `y`, `z`, `turnX`, `turnY` and `turnZ` say what its values are in that modelled pose, so the
numbers a caller sees are the machine's own.

The frame of a revolute or cylindrical joint has turned with it. That of a planar, ball or free joint has only moved: its
axes belong to the side that carries it, so the dial of a planar joint starts at the frame's `direction`.

A joint that closes a loop has one `frame`, because in a model that is drawn right both links have it at the same place.
`childFrame` is for a model that is not there yet, such as an assembly whose parts have only just been joined.

## The version of the format

A mechanism is saved in files, so `create` writes `schemaVersion` first in it and `check` reads it first. A mechanism written
by hand may leave it out and is then of the present version. One of a later version is refused in one sentence that says so.
The number goes up only when a file written before would be read wrongly; a new optional property is no reason.

`check` also refuses a link in `links` that no joint and no connector names, since the likely cause is a misspelt name.

## The unit of its lengths

A mechanism's `unit` is optional: poses, targets and paths work in whatever numbers the mechanism holds. It is asked for only
where two sets of lengths meet.

- **The default of a size is a number in its DTO, in meters,** so whoever looks at an input sees the size that is used. A
  number that is given counts in `unit` as it stands; one that is left out is converted:
  `gripper({ unit: unitOfLengthEnum.millimetre })` is the usual gripper, 150 long.
- **Every such input says `@lengthIn unit`** in its docs, a speed too, and so does the `scale` of a file. Points and frames
  say `@lengthIn` alone: they are in the scene's own numbers.
- **No default size depends on another input.** One that did could not be shown. A size that does not fit the others is
  refused with its limit.
- **`mount` converts the mounted one** to the unit of what it goes on, when both name theirs. When only one does, the numbers
  are taken as they stand.
- **A file counts as meters** on a mechanism that names its unit, and as model units on one that does not. The glTF format
  says meters. An STL says nothing. A `scale` given by the caller is used as it is, and a `shape` written by hand has the
  scale 1 when it has none.
- **`toUnit` keeps the maker's `model`, `scale` drops it.** Targets, paths and stances are numbers of their own, so they are
  made after a conversion.

## Poses and targets

- **A joint that `follows` another** takes its value by a ratio and a shift, and its limits hold for the value it follows.
- **A joint nothing drives is marked `passive`.** Where a mechanism has loops, the joints with a motor stay where they are
  asked to be and the passive ones give way, so the arms of a delta robot stand at the angles a person types. With no joint
  marked, all of them give way together.
- **In `reach`, loops close first, then the targets marked `must`, then the others by weight;** the limits of joints and the
  balance hold throughout. An earlier group never gives way to a later one: a hand that cannot reach leaves the feet where
  they stand. Only the ratios of weights count, and only within a group.
- **The same model in millimetres and in metres gives the same pose.**
- **What has nothing to do with each other does not disturb each other.** A linkage that cannot be closed leaves the one
  beside it alone, and a value that nothing depends on stays where it is.
- **Out of reach is an answer,** the nearest pose. `reached`, `closed`, `balanced` and `settled` say apart what `message` says
  in words, for a program to act on. The distances in `targets` are measured from the pose that is returned.
- **`reach` answers with the pose next to where the mechanism stands,** because a caller that follows a pointer wants that one
  or none. Such a caller gives a few `passes` a frame and goes on from the values it got while `settled` is false.
  `attempts` lets it look from other places as well, the same ones every time, so a result repeats exactly.
- **A linkage that lies flat can go on two ways from there.** A caller that follows a target gives `before`, where it stood
  before it last moved, and the linkage goes on the way it was going.
- **`posesFor` lists several poses for one frame.** For the common arms of six turning joints the list is complete, up to
  eight poses, and `complete` says so. Any other list is what was found. A mechanism with a joint to spare has a whole family
  of poses for one frame, which is said in words rather than sampled.
- **`margin` of `linkFreedom`** is the slowest move against the fastest, and 0 means a way to move is lost.

## What a pose says for drawing

A pose carries all a drawing needs, so that a renderer never reads the mechanism: `lines` for each link, the frame of every
joint on both links it holds together, the frames of the connectors, and `linkLength`, by which marks and dials are sized.

- **A link keeps its lines at every pose.**
- **A `hidden` link has nothing to show,** such as a sub-assembly that only holds others. It moves and holds like any link; a
  pose gives it its place and no lines, and `withShapes` for every link passes it by. A shape or an add-on given to it by name
  shows it again, and `check` refuses one that is hidden and has either, since nobody would be told that it is not checked.
- **A shape is an address or a few sizes, and a place, never a mesh,** so a mechanism stays small plain JSON and the package
  loads nothing. The renderer loads it and falls back to `lines`, which a pose always carries.
- **`bodies` are shapes without a file:** a half section turned about an axis, or an outline raised along one. What `check`
  passes can be made by base's `mesh.revolve` and `mesh.extrude`.
- **An add-on is a second shape with a name,** so a hose package or a camera goes on and comes off without touching the
  robot's shape. It has no joint and no mass; what is to move by itself is a mechanism to mount. Names are unique in the
  whole mechanism. None of them stands in for the link: one that only carries add-ons is still drawn as lines.
- **`stopped` is on the joint a limit holds back,** and only there: asked further than its limit, or standing at it while a
  target is missed or a loop stays open and it would come nearer if the joint could go on. Standing at a limit where it was
  put is not `stopped`; `atLimits` tells that.

## A live mechanism

`motion.live` holds something between calls: where the mechanism stands now. It is one of base's live values, its value being
the pose, and the clock it goes by is base's too. It has the methods the scene controls ask of the place their values live
(`describe`, `preview`, `commit`, `cancel`, `subscribe`), so a gizmo or a dial moves it while this package knows nothing of
controls.

- **Its values have names:** `Elbow.angle`, `Rail.offset`, `tool.position`, `tool.turn`.
- **It says what a hand can take hold of** (`handles`), and whoever draws it shows that: an arm with a spindle on it is pulled
  by the tip of the cutter, and joints without room between their limits get no handle. Once disposed of, it has none.
- **`handleOffset` moves a handle and not what it pulls:** the values stay those of the connector.
- **What a recipe makes, the recipe ends.** `SimulationService` tells whoever made it of every live mechanism, and when one
  is disposed of, so that a scene can dispose of those a recipe has replaced.
- **Without a clock it stands at the start of its motion.** `pulled` tells whether a hand has left it somewhere, until the
  motion has it back or `goBack` takes that back.
- **The held targets and a change are met together,** so a knee that is bent leaves both feet on the ground. A turned motor
  leaves the other motors alone where it can.
- **A connector that is only turned stays on the spot where the drag began.**
- **A joint without limits turns on and on.** It is shown as an angle from -180 to 180 degrees, and a dial can cross 180
  without a turn back.
- **The clock never fights the hand.** The first preview stops the clock, and `cancel` goes back to where everything stood.
  When somebody moves the clock during a drag, the drag is over and the clock is followed.
- **Playing after a pull glides back** to where the motion is by then, in half a second of real time. Moving the clock by hand
  goes to the motion at once.

## Paths

`alongPoints` and `alongFrames` solve a path once and return plain joint values with their times, so playing it back costs
nothing. Turning on the spot gets time of its own. A place that is not reached is listed in `misses` with its time.

## The robots

Each is modelled lying in the axes X forward and Z up, from its own few sizes, and stands in the frame the caller gives. They
are ordinary mechanisms: nothing in the package asks whether one came from here. `humanoidStance` gives what keeps a humanoid
on its feet: both soles that `must` stay, the wish to stay upright, and the points it stands on. `mechanisms.mount` joins two
mechanisms at a connector of each and drops the inner one.

**They look the same in every scene.** When the settings name the left-handed coordinate system, a robot is reflected before it
is placed, so its left is on the left of a left-handed scene too, and the same joint values stand it in the same pose
everywhere. A joint that turns and slides keeps its slide and turns by the scene's own hand. `withShapes` and `withAddOn`
write `mirrored` into a shape, for a file is right-handed too, so a mechanism draws the same wherever it goes. What a caller
hands to `create` stays as its numbers say.

**A humanoid is weighed like a person.** Each part has the share of the body's mass that D. A. Winter lists in *Biomechanics
and Motor Control of Human Movement*. How strong its joints are is a rounded estimate.

### Axis tables and the makers' models

- **Both conventions are read,** the standard and the modified one. A row's `value` is where the robot is modelled, since a
  robot at all zeros often lies stretched out.
- **A model is data.** `models.constants.ts` holds the numbers as the maker prints them, in meters and degrees. A new model is
  an enum member, whose value is the maker's own name for it, and its numbers in the list of its family. The tests ask for
  every member.
- **Every maker has a method and an enum of its own,** so a list shows one maker's arms. The mechanism keeps the model's name in
  `model`, by which `modelInfo` finds its data; mounting drops it, since an arm with a tool on it is no longer what the sheet
  describes.
- **`lib/__test__/robot-sheets.ts` holds what each maker prints**, written down apart from the models, and the tests hold every
  model to it. A robot whose maker prints no joint limits is left out.
- **Documents of one maker may give more than one number for the same thing.** `modelInfo` gives the lower speed where a joint
  has two, and the reach of the robot's own sheet. The opening of a gripper is the one of its data sheet.
- **A model's joints bring their speed limits,** from the same sheet. A program keeps to them; a motion made by hand is played as
  it is asked for, and a cell's pose and a live mechanism mark a joint that goes too fast (`tooFast`) and say so in `message`.
- **`shapes` only writes addresses:** `bitbybit:robots/<model>.glb`, a path in a library that is not part of the package, with a
  part named as each link. Nothing here knows which robots have a file; a missing one means lines.
- `unit` leaves the angles alone, and `modelInfo` stays in meters.

### A robot from a URDF

- **What is wrong with the file is one refusal** with every issue in it, named by link and joint. What is only not read, such as
  a mesh of an unknown kind or a path on somebody's computer, is in the `notes` of `urdfInfo`, and the robot is made without it.
- **Meshes come from `folder`,** which stands in for `package://` and before relative paths. Glb, STL, Collada and OBJ are read, by
  the drawing and the check alike. A mesh scaled differently along its axes, and textures, are not.
- **A joint that follows another keeps no limits of its own.** Where its own range or speed would stop earlier the `notes` say so.
- **One shape serves the drawing and the check:** the `visual` of a link, or its `collision` where a part of the `visual` cannot
  be read and all of the `collision` can. A link of which only a part is read either way is named in the `notes`.
- A URDF is in meters, radians and Z up. `unit` scales the finished mechanism, which stands in the scene as any robot does.

## The tools

A tool is modelled as it is bolted on: Z out of the flange, X to the front, in shares of its own sizes. Its connectors are
named the same in every tool: `base` is the mounting face and `tcp` the tool point, its normal pointing out of the tool.
`mechanisms.mount` joins `tool` to `base` unless told otherwise, so putting any tool on any arm takes no names. A connector
named as the one it is mounted on takes that one's place: after a tool changer with a `tool` of its own, `tool` is the
changer's, and the next tool goes there.

- **What turns freely is a passive joint.** A cutter turns with its spindle, and any point of a wire cuts, from any side, so the
  arm has a joint to spare. These joints have no dial. A wire slides only as far as the hardware that holds it.
- **A cutter is a mechanism of its own** that `spindle` mounts at `holder`, so a spindle without one has no `tcp`, and a cutter
  of the caller's own goes in the same way.
- **One link carries the whole weight,** the one that is bolted on, since makers state one number for a tool. `checkLoad`
  compares what is on the tool with the maker's `payload`, and says that distance counts too, without a verdict on it.
- **How fingers close is said by the tool point** (`fingers`): which joint closes them, and what value it has at a width.
  Fingers on a linkage draw their tips back as they open, so `fingers` also tells how far `behind` the tool point they stand.
  `tcp` itself stays where the maker puts it, since a robot's program counts from there.
- **A maker's gripper takes the maker's own numbers:** opening, weight, middle of the weight, tool point and the places of its
  pins. Two things are ours. The value at which the fingers are closed is the one where the fingertips just meet, and fully
  open is the linkage's own end, up to 3 mm wider than the published opening.
- **Every one of them opens along its own Y,** whichever way its maker draws it. Robotiq's have the coupling in them, because
  the maker measures tool point and weight with it. `left tip` and `right tip` are where the fingers touch.
- **A size a tip does not use is left alone.** One that two tips share stays when the tip changes, and is refused with its limit
  where it does not fit the new one. A tip longer than what shows of the cutter is cut off where the holder begins.
- **The flutes turn to the right and cut to the right,** as almost all cutters do.
- **`toolPoint` turns about X, then Y, then Z of the mounting face,** which is what FANUC calls W, P and R and KUKA C, B and A.
  The numbers are the real robot's, right-handed; `create` is what turns them over for a left-handed scene.
- **What a connector fits** is a name on it (`fits`). Two that both name something go together only when it is the same, and one
  that names nothing goes anywhere. A robot's hand is stricter when it takes something: a changer holds only what names its
  changer.
- **What can hold is said, not guessed.** A changer's `tool` and a spindle's `holder` hold what goes there. A `tcp` holds
  something only when it has `fingers` or is told to with `holds`, as a suction cup's is.
- **A holder has a collar for the forks of a rack,** which follows from the sizes of its cutter.

## A cell and what changes hands

A cell is a list of named objects, each a mechanism, and what each stands on: `on` names the object, `place` a connector of
it, `by` the object's own connector that goes there. `z` and `x` of the two frames come together, as in `mount`, but the two
stay objects of their own, so one can be taken away again. What stands on nothing stands as modelled. Without `by` an object
goes to its place the way such a place takes it: by its `seat` into a fork, by its `grip` between fingers or in a cup, and
by its `base` anywhere else.

- **Three plain things say where everything is:** the cell, its motion and the time. A motion is the values of every object
  over time (`moves`) and the moments an object changes places (`handovers`). Nothing is remembered from one moment to the
  next, so the clock may be set to any time, back as well.
- **An object is one object all along.** A handover changes what it stands on. It is drawn once, under one name.
- **A cell's pose has the form of a mechanism's,** its links, joints and connectors named after their object (`robot: tool`), so
  the drawing and `moveWithLink` take it as they take any other.
- **The furniture is made of mechanisms too,** without joints. Their connectors are the places, and `sideways` on one says that
  what hangs there leaves along its `direction`, out of a fork, and not along its normal.
- **A cell is judged once, in `pieces.ts`,** and every object is brought into the first unit that is named. `check-steps.ts`
  judges the form of a step; what it asks for is judged when it is its turn.

### From steps to a motion

A step names objects and places, not coordinates, so a rack that is moved or has more places carries the whole program along.

- **To a place it goes by its joints, and the last stretch straight.** `distance` is the length of the straight way in and out,
  and it is the caller's. Nothing looks for another way around an obstacle; `collisions` tells what touches.
- **What it holds is part of the arm,** so the outermost point is the one that is moved, and what turns freely in a tool still
  does. `hand` names which hand takes something, for a robot that holds two tools.
- **What does not bring the point there stays put,** so fingers stay closed on what they hold.
- **Fingers take `changeSeconds`, or longer** where a joint of theirs has a speed limit. The `seconds` of a step are the
  caller's word and are kept; a joint that has to go too fast for them is marked as it plays.
- **A take or put that is not reached ends the program,** since every later step counts on it; the motion up to there is kept.
  A move or a path that is not reached is reported and the program goes on. What makes no sense at all, a tool that does not
  fit or a place that is taken, is refused with the step's number before anything plays.
- **Nothing slides faster than `speed` or turns faster than `turnSpeed`,** the joints of a rail included, and a joint with a
  speed limit of its own never goes faster than that either. `followStep` has a `speed` of its own.
- **Frames seen from an object are the caller's own numbers,** turned over for a left-handed scene with everything else, so the
  same numbers go to the same side of the object.
- **A step carries the unit of its lengths,** and `program` converts them to the cell's. One written by hand without a `unit` is
  in the cell's own.
- **An arm sometimes has two equal ways to a frame,** such as half a turn of the flange one way or the other. It takes the same
  one every time for the same program; name an in-between frame to choose.

## What touches or comes too near

`collisions.check` takes the poses of one moment and answers with every two bodies nearer than `distance`; `collisions.live` is
the same as a live value.

- **The shapes that are drawn are the shapes that are checked,** so a warning never points at a place where nothing is seen.
- **Every link is a body, and every add-on one of its own.** An add-on is compared with the next link, since a hose package can
  hit it, but not with the link it sits on. A further `piece` of a link counts as the link.
- **What is meant to touch is left out by how things are joined,** never by having been seen to touch: two links on one joint;
  what is fastened together; what stands on or is held by something; everything that stands still on the ground, in one pose
  or in two, since such things are often bolted together; the links of
  one hand, among themselves and with what it holds; a rotor with the housing it spins in. While something changes hands,
  both places may touch it. Whatever else may touch, such as a cutter and its part, the caller lists in `allowed`.
- **A joint without a `parent` turns on the ground,** so what is drawn as its housing is compared with what it carries. Name the
  housing as its parent, or allow the pair.
- **An empty link at a joint stands for the nearest body fastened to it,** its own parent first.
- **One distance counts for everything.** No body has a margin of its own.
- **Without a shape there is no answer.** A link drawn as a line, or whose file has not arrived, is listed in `unchecked` and
  named in the message. `check` waits for the files; `live` tells again when one has arrived.
- **A changed shape is a new object.** A body whose own numbers are edited in place is not seen to change, by the check or by the
  drawing.
- **Poses in one unit.** Two mechanisms in different units are refused, since their numbers cannot be compared.
- **It is one moment.** Between two moments something may have touched and nothing here says otherwise. What to do about a
  report is up to the caller.
- **A name is unique in a report,** also among what was not checked: a second `link 4` is `link 4 (2)`. In `allowed` a name
  means what the report calls so, and only one that no body is called by, as an object of a cell, stands for several.

## Under gravity

`physics` hands the scene to MuJoCo, an engine for robots. The package holds no copy of it and no WebAssembly: whoever makes
the service gives its `engine`, a function that loads it, which is called at the first use. `checkLoads`, `weigh`, `push` and `toMjcf` need
no engine.

- **The state stays the joint values,** in degrees and model units, so the pose, the drawing and a motion that is kept go the way
  they always go.
- **A weight comes from the link, else from its shape, else from its lines.** Mass, center and inertia that a link states are
  used. Links whose mass was not given are listed in `estimated`, and the message names them.
- **What touches is simpler than what is seen:** every body of a shape by itself, without its hollows. A shape from a file, or the
  part of it a link names, is one body. `contact` of a link replaces that, and `showContact` draws it.
- **A shape that did not load is told.** `run`, `live` and `checkLoads` go on without it and name its link in the message; `weigh`
  refuses, for a weight that is kept would be wrong.
- **Links of one robot do not touch each other,** except those of a loose one, such as a humanoid. An object that is not loose
  does not touch what it stands on either. Two objects on one table do touch, unless they stand inside each other from the
  start. A robot's program is checked by `collisions`.
- **The same scene gives the same numbers every time.** A scene that is too heavy makes the clock wait instead. The clock
  still comes to its end, and a loop plays to its end before it starts over. Scenes that share a clock wait for the slowest.
- **What is told belongs to the moment the clock stands at,** the loads and the motors at their limit too, also when it is set back.
- **A motor pulls its joint to the value the motion asks for,** with the force that is given in `motor`, and gives way by `give` at
  full force. Without a force it is as strong as it must be. `passive` joints have none.
- **`checkLoads` tells the same forces without the engine,** and agrees with what the engine's motors give.
- **The clock owns the time.** It can go back over what was worked out, and a push at an earlier moment goes on from there. On
  pause nothing is worked out. A run that becomes unstable stops, keeps what was sound and says so.
- **A push is a force at the center of mass** for the time it names. One that covers a part of a step gives that part of its
  force, so what it adds in speed is right however short it is.
- **A live scene runs until it is disposed of,** drawn or not, for its clock waits for it and its loads can be read.

Parts that slide faster than about 1 m/s hop a little. Very fast parts can pass through very thin ones. Nothing bends, flows or
tears. Friction and the give of motors are estimates wherever nobody measured them, so a run shows what may happen and proves
nothing.
