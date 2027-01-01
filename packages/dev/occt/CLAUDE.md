# CLAUDE.md - `@bitbybit-dev/occt`

The OpenCascade (OCCT) bindings. Shared package conventions are one level up in
`packages/dev/CLAUDE.md`; this file is only what is specific to `occt`.

**It ships prebuilt wasm alongside the JavaScript, and the wasm is not tracked here.** Three variant
directories sit beside the source: `bitbybit-dev-occt`, `bitbybit-dev-occt-64-bit` and
`bitbybit-dev-occt-64-bit-mt`, each with its emscripten glue, its typings and a content-hashed
`<variant>.<hash>.wasm` (about 35 MB, a new set on every kernel rebuild). `kernels.json` is the
manifest: per directory the hashed file name the glue references, its size, its SHA-256 and the url
it is published at. `npm run fetch-kernels` (the first step of `build-p`, also `npm run kernels:fetch`
at the root) verifies a kernel that is present against the manifest and downloads one that is
missing; `kernels:check` only verifies. A kernel on disk whose hash differs from the manifest is an
error, never overwritten: the deploy folder is the source of truth, and the mismatch means a kernel
build did not update the manifest. `npm run build-p` then copies all three directories into `dist/`
via `copy-occt`, with `NOTICE` and `licenses/`. The package is MIT, the Bitbybit OCCT Kernel included
(`LICENSE` says so; it is closed source: the kernel layer's C++ is not published); OCCT inside it is
LGPL-2.1 with the Open CASCADE exception, and Draco, RapidJSON and mimalloc keep their own licenses.
`NOTICE` carries the offer of relinking materials that OCCT's license asks for, so a statement about
the kernel's licensing anywhere has to agree with it. `check:tarballs` fails a tarball that lacks any
of it. A build that runs plain `npm run build` produces a package that type-checks and resolves but
**cannot run** - the kernel is missing.

The wasm is not built here. It is compiled from the OCCT fork (https://github.com/bitbybit-dev/OCCT)
and the kernel layer, whose source is not published; that build deploys the glue,
the typings and the hashed wasm into the variant directory and rewrites `kernels.json`, and every
hashed reference in this repository (the `cdn.js` entries, the node examples) is synced to the file
on disk. Publishing a kernel uploads it as a release asset of the bitbybit-assets repository and
fills in the manifest's url; until then the entry has none, and a fetch anywhere but the building
machine stops and names the file.

It depends on `@bitbybit-dev/base` and, for the joints of designs, on `@bitbybit-dev/simulation`: import
its `mechanisms` by path, so of the robots and tools the worker carries only the input classes. `@bitbybit-dev/occt-worker` wraps it for
off-main-thread use and is what applications normally consume. A new feature family goes under `parts`, `fabrication` or `patterns`, never a new top-level branch (ARCHITECTURE.md, "Where a feature family goes").

Suites here are kernel-heavy: keep the `NODE_OPTIONS` the scripts already set, or failures look
like test bugs rather than an exhausted heap.

## Measuring speed

`npm run bench` times seven workloads through the public API - a hexagon facade, extruded text,
spline sampling, a drilled plate, a lofted and meshed blade, a filleted block, a meshed part - and
prints each median with a fingerprint of its output, so a faster run can be told from a different
one. It runs outside `npm test` (`bench/vitest.config.ts`). `BENCH_KERNEL=<folder>` loads the glue
and wasm from another folder, such as a kernel build that was never deployed, `BENCH_RUNS` sets the
repeats (5), `BENCH_PARALLEL=off` runs the multithreaded kernel on one thread (the report says which
it ran) and `BENCH_OUT` writes the report as JSON. Compare two kernels on a quiet machine, one
after the other: a compile in the background moves the numbers more than most changes do.

## Measuring memory

`npm run heap` runs every case of `lib/__test__/lifetime-cases.ts` 5 times to warm up, then three
equal windows of a third of `HEAP_CALLS` each (66 calls of the default 200), reading the kernel's
`HeapBytesInUse()` after each window. After every call it frees the C++ exception the call threw,
releases the design caches (`releaseDesignCaches`) and deletes every kernel object the call made, its
answer included, so each call starts from the same heap. A case must succeed or refuse on every call as
its list says, or the probe fails: a case that starts failing early would otherwise be measured on
another path. A case leaks when its heap grows by more than 8 bytes a call on average over the three
windows - one rule, which a steady leak meets in every window and a leak that grows in steps meets in
one - and the failure names each such case with its mean and its three windows. A leaking case fails
the probe unless `heap/heap.allow.json` names it with its reason (a leak inside OCCT) and the most
bytes a call it may grow by in any window, and a listed case whose worst window grows past its bound,
that no longer grows, or that no case is named after fails it too. `heap/heap-verdict.ts` holds the
rule and its message, and `heap/heap-verdict.test.ts`, which `npm run heap` runs first, pins both. A
kernel without that counter (the multithreaded one answers -1) is measured by its heap size, which
only a large leak moves, so it never calls a listed case stale. Three design sessions free only what
a caller does: 50 edits of a document that reuse the design cache, 120 that each make new outcomes, more
than it holds, so its trimming runs, and 40 imports of parts with histories; each must come back to its
starting heap once the caches are released. It runs outside `npm test`
(`heap/vitest.config.ts`). `HEAP_KERNEL=<folder>`, `HEAP_CALLS`, `HEAP_THRESHOLD`, `HEAP_CASES=<part of a
name>`, `HEAP_OUT` and `HEAP_REPORT_ONLY=1` work as the bench's variables do. `kernel-heap.test.ts` and
`kernel-exceptions.test.ts` pin the leaks it found, each in a few lines.

## Services are built in a ring

Wires and operations need each other: operations builds on wires and faces, and wires asks
operations for a bounding box. No construction order gives both their collaborator.

The link that closes the cycle, wires to operations, is therefore passed in as a **supplier
function**, called when it is needed rather than when the object is built. Everything else is built
in true dependency order, and nothing is assigned onto a service afterwards. Replace the supplier
with a direct reference, or go back to assigning fields after construction, and the collaborator is
undefined at runtime.

## Living with the embind bindings

- Native calls return **embind vectors**: `.size()` and `.get(i)`, no `length`, no indexing. Treating
  one as an array yields `undefined` rather than an error, so the failure surfaces far from its cause.
- `TopAbs_State` arrives as a plain number: **0 = IN, 1 = OUT, 2 = ON, 3 = UNKNOWN**.
- **Overload resolution is fragile.** `BRepPrimAPI_MakePrism` must use the 2-argument form; faces go
  through `MakeFaceFromWireOnlyPlane` and `MakeFaceFromFaceSurfaceAndWire` rather than the
  `BRepBuilderAPI_MakeFace` constructor, to avoid an ambiguity that appears only at runtime.
  `BRepPrimAPI_MakeRevol` is the opposite case: 2 arguments for a full revolution, 4 for a partial one.
- **A deleted object throws on any method call** rather than becoming null, which is why validity is
  probed by calling and catching, and why disposal paths swallow.
- **Extra outputs arrive as result structures**, each carrying `IsValid`.
  `BRep_Tool_GetEdgeParameters`, `GetEdgeCurve` and `GetFaceUVBounds` return one. Nothing on this side
  passes an object in to be written into.

## Knowing whether something worked

The kernel reports failure inconsistently, so what counts as failure differs per entry point and is
not visible in the return type.

**A status code is not a result.** `ReadFile` returns `RetDone` for a file it parsed but could build
no model from, and the transfer then yields a null shape. Success has two parts, the status and a
non-null shape, and both loaders check both.

**An operation the kernel cannot complete throws a named failure.** The services check the builder
(`IsDone()`, and `HasErrors()` on a boolean) and a null result before reading it, and throw
`occtFailure(code, details?)`: a `KernelOperationError` whose code, English template and detail
types come from `lib/kernel-failures.ts` (`OcctFailureDetails` makes a code's details required
exactly when its template names any). Where OCCT keeps the reason, the code names it: the edges a
fillet failed on (`FaultyEdges`, numbered as `getEdge` numbers them), the corners a 2D fillet could
not round (numbered from 1, as `fillet2d` takes them), shapes of different dimensions in a boolean
(its `BOPAlgo_AlertBOPNotAllowed`). Offsets report nothing useful (`NoError` or `UnknownError` on real
failures) and 2D chamfers report every corner done even when the result is not valid, so neither
has a reason code. The codes and detail types are in the API report, because callers translate by
them; a new kind of failure gets a new code, and a code is never reused for another meaning. Inputs
that would crash or trivially fail the kernel (a loft through fewer than two sections, a loft of
points only, an empty operand of a boolean, a 3D fillet radius not above 0, a corner-by-point radius or
distance not above 0, a variable radius at a position outside 0 to 1 or at one position twice with two radii,
a fillet's or chamfer's edge or face not of the shape) are refused as an `InputError` before it runs, naming
the place in its list. OCCT also reports success for some results that are not valid solids. Offsets, thick
solids and solid lofts refuse a result that is broken beyond use - no solid and not valid, or a volume that is
not a number, about 0 or larger than its own box (`lib/services/base/solid-results.ts`). A fillet or chamfer
(3D, 2D, of a wire's corners or at a corner by point) only rounds or cuts, so it is refused as
`occt.*.beyondShape` when its result leaves the box of what it rounded by more than its own tolerance or a
hundredth of the box's diagonal, whichever is less; a 3D one of a shape with a face in no solid, such as an
open shell, may also leave it by the largest radius or distance it was given, as a fillet's end at a free edge
can sag. OCCT 8.0.2 rounds a box past half its side into an invalid solid hundreds of units wide, and its 2D
fillet can round a sharp line-to-arc corner on its outer side. A solid result of volume 0 or not a number is
refused as `occt.*.failed`. The loose boxes decide first and the tight box only when the loose one leaves,
since the loose box of a B-spline fillet face reaches past it. A result holding a solid that
came out inside out (each solid of a compound judged on its own), as OCCT 8.0.2 gives the rounded or
chamfered tips of a bored spur gear, is repaired (`ShapeFix_Shape_Perform`) on a copy, since the repair
rewrites the edges' curves on their faces in place and the result shares its untouched edges with the
caller's shape. It is handed back when valid, with no solid inside out, a volume a solid can have and
inside the box, or refused as `occt.fillet.insideOut` or `occt.chamfer.insideOut`. A `*WithHistory` twin
numbers its history on the repaired solid, each face found by its edges
(`lib/services/base/repaired-history.ts`), and is refused as `occt.fillet.historyUnnumbered` or
`occt.chamfer.historyUnnumbered` when two faces cannot be told apart.
An invalid result
of a plausible volume inside that box still comes back without an error, since callers such as the design shell
repair or judge it themselves, and `shapeFix.isValid` finds it. The kernel catches
two such kinds itself: a boolean of solids whose result is not valid, or whose volume no such boolean
can have, is built another way and refused as `occt.boolean.inconsistent` when that fails
too; and a round pipe whose path bends tighter than its radius is refused as `occt.pipe.tooTight`
(along lines and arcs that pipe is exact, cylinders and tori). A boolean the kernel keeps although
it is not valid, because no rebuild was valid either, comes back with its shape and an
alert: the booleans service tags that shape (`isKeptNotValid`), and a
design build says so on the feature's report line, from the cache too. `pipe` (and the thread cutter's sweep) refuses a solid
that came out inside out as `occt.pipe.insideOut`, and a profile standing along its path, which sweeps no volume, as
`occt.pipe.alongPath`. A pipe keeps its full thickness around corners; only `pipeWithScaling` still thins past one. How a
path is swept is chosen in `pipe-corners.ts`. An outline that bounds no face comes back as walls. What cannot be swept
soundly is refused: `occt.pipe.pieceTooShort` where a piece is too short for its corners, `occt.pipe.tinyCorners` where
short pieces turn slightly, `occt.pipe.brokenCorner` otherwise. Lofted faces keep their holes, paired by place.

Two behaviours are stable and surprising, so assume the opposite at your peril:

- **A shape's transform always reads back as the identity.** Reading a transform reads the shape's
  placement, and rotation here is written into the geometry instead. A caller hoping to recover the
  rotation it applied will not find it there.
- **Folding transformations never sees an empty list.** A bare matrix is wrapped into a one-element
  list before any length is measured, and an empty array is treated as a bare matrix.

## Assemblies

The native document wants a node's matrix as a flat **row-major 3x4** (12 numbers); the public API uses
**column-major 4x4** and also accepts an ordered list. The manager folds and transposes at the
boundary. Passing a public matrix straight through transposes every placement, giving part positions
that look plausible and are wrong.

`loadedParts` reference their source document by index and **deliberately carry no shape data**, unlike
`parts`, which are serialised by index into the shapes array.

**Instance names are decided in the wasm, not here.** The kernel switches XCAF's auto-naming off
(no `=>[0:1:1:2]` links, no `SOLID`/`ASSEMBLY` placeholders) and applies one rule everywhere: a
placement keeps the name its source gives it; a placement without one is named after the part or
assembly it places, numbered ` (1)`, ` (2)`, ... in placement order when the same definition is
placed more than once under one parent, so sibling names stay distinct and a scene node path keeps
addressing one placement. OCCT's STEP reader names an instance whose occurrence has a blank name and
description after the entity id (`NAUO1`, `NAUO2`, ... from SolidWorks, bare counters from others);
the kernel drops those (and `=>[entry]` names a file carries) before naming, keeps an id that reads
as a word, and writes the result onto the labels, so `getAssemblyHierarchy`, `getLabelInfo`,
`parseStepToJson`, the STEP and glTF exports and every glTF name format agree. `definitionName`
(hierarchy nodes and `parseStepToJson` nodes) and `refName` (`getLabelInfo`) carry the placed
definition's name beside it. Renaming a definition (`setDocLabelName`, a `partUpdates` entry) renames
the placements that were named after it.

**The structure JSON is parsed, not scanned.** `buildAssemblyDocument` hands its JSON to a real
parser in the kernel, so a part or instance name may hold any character (`]`, `}`, quotes,
backslashes); names travel escaped on the way back.

## A security boundary

**Dimension label expressions are filtered, then parsed - never evaluated.** A label is checked against
`[0-9 + - * / . ( ) space]` and only then handed to a small arithmetic parser; anything else is treated
as plain text. `eval` and `Function` are deliberately absent from this path, because these expressions
arrive in user-authored scripts.
