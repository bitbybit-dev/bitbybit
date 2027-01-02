# CLAUDE.md - `@bitbybit-dev/simulation`

Things that move, public as `bitbybit.simulation`. It depends on `base` alone, holds no WebAssembly and
runs in the caller's thread. `occt` closes the loops of design assemblies with its `mechanisms`. Shared package conventions are one level up in `packages/dev/CLAUDE.md`;
what lives where, and what the parts promise each other, is in `ARCHITECTURE.md` beside this file.

**One top-level name.** Everything about motion goes under `bitbybit.simulation` as a member with a
service of its own (`mechanisms`, `motion`, `robots`, `tools`, `cells`, `collisions`, `physics`), never as a second name on the `bitbybit` object. The
members share one description, the mechanism, so the arm that is posed is the arm that is pulled and played.
The others go through the `mechanisms` service, never round it; `cells` alone also stands links by the functions of
`lib/kinematics`, since it places many objects at every moment.

**A mechanism is plain JSON** (`Simulation.Mechanism`), and its vocabulary is the design documents':
joint `type`, `angle`, `offset`, `limits` as `[least, most]`, frames with `origin`, `normal` and
`direction`, named connectors. A property is optional wherever leaving it out means something, and an
unknown one is an issue, so a misspelt name never passes in silence. Anything added has to stay readable
in a file somebody saved earlier.

**`check` is the one place that judges a mechanism.** `lib/mechanisms/check.ts` returns every issue with
its path; `create` and every other method refuse a mechanism with any, through `refuseIssues`. Do not
check a mechanism's parts again further in: `compile.ts` may count on what `check` has passed.

**A value is the caller's own all the way through:** degrees, model units, counted from the joint's zero.
What it is where the joint is modelled travels with the joint (`JointValue.modelled`), and only
`placeStep` in `lib/kinematics/tree.ts` takes it off. Radians appear in two places: the turns a rule measures,
where a turn is compared with a length by the mechanism's `size`, and what `lib/physics` hands to its engine.

**No state but in what `motion.live`, `cells.live` and `physics.live` return,** a `LiveValue` of base. Every other call reads the mechanism again,
which costs a few hundredths of a millisecond for an arm; do not add a cache keyed by the object, since a
caller may change its own JSON between calls. A live mechanism draws nothing and starts no timer: it is told
the time by its clock, and `dispose` lets go of it.

**This package calls base only the way a user can:** its services and input types, never its helpers
(`lib/public-imports.test.ts`). Arithmetic that is not about links and joints does not go here. It goes
into base with a public method, and is called from here like any other, through the short names in
`lib/kinematics/geometry.ts`; the solver itself is `math.closestValues`. `bitbybit/no-local-maths` refuses
the arithmetic it recognises. A public call that shows in a profile is made cheaper in base, where every
user gains by it, not copied here.

**Failures are sentences.** A message names the target or joint as the caller did and gives the miss in
their units (`lib/mechanisms/wording.ts`). A target out of reach is a result with `reached: false`;
only an input that makes no sense throws, as an `InputError` naming the property.

**A collision report is about the poses it was given, and nothing else.** `lib/collisions/` compares the shapes people see,
at one moment, with one warning distance for everything. It names what touches or is too near then; an empty `message` is
no promise that a motion is safe (`ARCHITECTURE.md`, "What touches or comes too near").

**Physics runs on an engine the caller hands in.** `lib/physics/` writes the scene for MuJoCo, steps it and reads the joint values back; the
package itself imports it in tests only. What a scene does under gravity is held by `engine-run.test.ts`. Everything the
engine is given is written in `mjcf.ts` and `engine-run.ts` alone.

**The DTOs are written in `lib/api/inputs/simulation/`,** by member; `simulation-inputs.ts` is assembled from
them (`npm run gen:inputs` at the repository root). What a pose gives a drawing is in `lib/mechanisms/posed.ts`; how it
looks is in core's `draw-markers.ts`.

**`SAFETY.md` is the safety notice** and ships with the package. The README opens with its warning, and the class docs of everything that
moves or poses a machine repeat it in one sentence. A new service of that kind does too.

Tests use the fixtures in `lib/__test__/mechanisms.ts`. A result is checked by standing the mechanism at
the values and measuring, not by comparing joint values, since more than one pose may answer.
