# Architecture - `@bitbybit-dev/manifold`

Why parts of this package work the way they do, where the code alone does not say. The kernel quirks
and conventions are in `CLAUDE.md` beside this file.

## Vertex merging

Why vertices are snapped at all is in `CLAUDE.md`. `VERTEX_MERGE_TOLERANCE` is absolute, not
relative: 1e-7 sits far above the noise of double arithmetic on ordinary CAD magnitudes and far below
any distance a model means to express. Two vertices either side of a grid line do not merge however
close they are; a neighbourhood search would catch them, but costs more than it is worth here.

## Building recipes

`recipes.build` executes a `Base.Recipe`, the format described in `packages/dev/base/ARCHITECTURE.md`.
It runs `assertRecipe` before the kernel is touched, builds every node once in order, then places each
root by transforming its node's solid with the root's matrix.

- **Winding is the executor's to settle.** A polygon's boundary is built as given with the `NonZero`
  fill rule, so either winding fills and a boundary that crosses itself keeps every loop. Its holes
  are each turned counterclockwise and built together as one cross section, `NonZero` too, so two
  holes that overlap are joined rather than cancelling each other, and that cross section is
  subtracted from the boundary's.
- **A compound is a union.** `Manifold.union` of its parts, since the kernel's own compose joins
  overlapping parts anyway, and a `union` node is the same call; an `intersection` is
  `Manifold.intersection`. A `voids` node subtracts the union of its `openings` from its `host` solid.
- **A cut reaches through within the recipe's tolerance.** The kernel's booleans take
  coordinates nearer than a solid's precision (about 1.2e-7 of its farthest coordinate, and never more
  than the recipe's tolerance) as equal and are exact beyond it, so an opening a little further short of its wall's face leaves a skin that thin over the window,
  where the recipe means a hole, and one whose sill ends as little above the wall's bottom leaves a
  sliver under the door. The exact kernel avoids both by cutting fuzzily; Manifold has no fuzzy
  boolean, so before each cut the tool is compared with the outline of the solid it cuts
  (`recipe-reach.ts`): its bounding box, and its faces, read once from its mesh. Two rules reach a
  tool through:
  - **The sides of the solid's box**, axis by axis in the cut's own frame. Where a side of the
    tool's box lies within `tolerance` of the same side of the solid's - short of it, past it or on
    it - the tool's vertices within `tolerance` of that side move `tolerance` out through it. A side
    exactly on the box's is reached too: its face may touch the solid's at one corner and fall short
    of it elsewhere, rounded or turned a little, and only moving it clears the skin. A vertex within
    reach of both sides of one axis, in a tool no thicker than the tolerance, moves out through the
    nearer, and through the lower when exactly halfway.
  - **A face of the solid that faces the same way**, wherever it lies: inside the box, as the inner
    face of an L-shaped wall or a counter's worktop that its backsplash rises above, and at any
    angle, as a wall turned off the frame's axes or a sloped top a half-space clipped. Here the tool
    is taken face by face - a face being its connected triangles on one plane - and a face is
    reached when it lies within `tolerance` of the solid's faces of that plane that face the same
    way, all of it on them, and is wider than `tolerance` across its longest line. All of it,
    because beyond such a face's edges the solid may go on: a face that runs past the edge into the
    solid, under a face of it that faces the other way, or from one such face to another under a
    taller part of the solid between them, stays where it is drawn, since moving it would cut a slot
    that thin into the solid beyond. Two clips of a member that meet along one line in an IFC file
    did exactly that, and the sliver the slot cut off came back as a second shell. Wider, because an
    edge or a strip that only touches a face holds no skin. Lying on them is checked at the face's
    corners, at the middle of each edge of its triangles and at a point inside each, a dozen points
    or so however large the face, so a narrow part of the solid standing on the face - a post, a rib
    - can fall between them. A face that passes is therefore also refused when anything of the solid
    lies just beyond it: the solid, turned into the face's frame, is sliced just past the tolerance
    (`slice`), and an overlap of that section with the face's outline wider than a strip one
    tolerance across, the contact where a riser meets the face's edge, keeps the face where it is
    drawn. That also leaves alone a part of the solid that lies within the tolerance beyond the face,
    such as a second block stacked on the first with a hair's gap. A face that passes the points is
    sliced on its own, some tens of milliseconds over the heaviest IFC files; the outline keeps a copy of the solid
    for it, deleted with the outline (`releaseOutline`), because a `difference` deletes each step's
    solid while the outline read before the step is still in use. The points stay the
    test of lying on the solid, and the slice only refuses: checking the points' area exactly
    (`CrossSection`) refuses faces that run partly over air, which the points pass and which
    moving out only clears, and accepting every face with nothing beyond it moved faces over air
    too, whose corners then flipped the faces beside them into sheets on the IFC corpus. Faces of the
    solid on a side of its box that the tool's box already reaches are left to the first rule.

  A reached face is offset as a CAD system moves a face: it goes `tolerance` out along its own
  normal while every other face of the tool keeps its plane, so each of its corners moves to where
  its planes meet once the reached ones have moved, worked out in full precision from the faces
  around it. For an extruded opening that is its end lengthened along its own direction, but only at
  an end that lies on a face; for a side, that edge of its outline moved out between the edges
  beside it. At a corner, faces that face the same way to within the angle that matches a face of
  the solid count as one plane, as the triangles of one flat face of a mesh opening stored in 32-bit
  floats do. A corner where the move cannot be made - more than three planes, two of them facing
  the same way with only one reached, or a move longer than twice the tolerance, as beside a chamfer
  shallower than thirty degrees - leaves every face that meets there where it is drawn. The box rule
  moves its vertices along the axes as before, so on a tool turned off them a face beside a side it
  moves still leans, as it always has. Moving the corners out along the solid's normal instead leans
  every face beside a reached one that is not square to it, along its whole length: one that lies on a
  face of the solid leaves a wedge of it or a zero-thickness sheet, the defect the reach exists to
  remove, and the others cut a little less than drawn. A tool none of whose faces is reached is cut
  as the box rule leaves it and never warped again: a warped copy is a solid built again, and the
  exact boolean then resolved the faces it did not move differently, which turned clean joins in a
  chain of wall cuts into sheets.

  Nothing else of the tool moves - a step in its outline, a face of it that only touches the solid -
  and nothing is added: growing every face by the tolerance shaved thin strips off walls their
  openings nearly filled, scaling the tool shifted inner faces by a share of the tolerance and
  opened new slivers where they met the solid, joining the tool with a moved copy of itself doubled
  its triangles, which a batch union of many openings then left as a zero-thickness sheet, and
  lengthening every opening at both ends would deepen every niche by the tolerance. An opening made
  of several parts (`compound` or `union` steps, under any `transform`s) is placed in the cut's frame
  part by part and each part reached on its own, so a part falling short of a face is reached though
  another part runs past it; a tool of more than 64 parts, which a shared compound nested in itself
  reaches in a few steps, is reached as a whole. Any tool takes it - a prism, a triangle mesh, a
  turn - and no extrusion is made again. Every other side stays where it is drawn: a niche keeps its depth, an opening inside a wall
  its outline, the thin strips beside it their volume.

  The meshes are read in 32-bit floats (`getMesh`). The solid's mesh, which only finds its faces,
  is read moved by the centre of its box, which keeps the rounding to its size rather than its
  distance from the origin: a face comes to within about sixty billionths of the solid's size, which
  reaches the tolerance only for a solid some 170 m across at the finest IFC precision (0.01 mm). A
  solid that fills its box, as a plain wall does, has no face inside it, so its mesh is not read at
  all; a solid of 256 triangles or more has them sorted once per cut along its longest side, so each
  tool looks only at the triangles its box can meet. A tool is read the same way, moved by the same
  centre, only when a face of the solid off the box sides it reaches lies near it, and its faces are
  judged only when one of its triangles is flush with one. Where faces are reached, the corners'
  moves are worked out again from the full-precision positions that the one `warpBatch` writing them
  hands over, in the order `getMesh` lists them, with the corner planes already chosen, so there
  is one warp for each tool: manifold-3d compiles a small WebAssembly module for every warp callback,
  which is most of what a warp costs. Measured in CPU time against cuts that
  reach only the sides of the host's box, the slowest IFC files of the corpus build 1 to 10 % slower,
  a plain wall with windows as fast, and a 90,000-triangle mesh with hundreds of openings about a
  fifth slower. What the reach
  cannot see is a face of a tool that lies on a face of the solid over part of it only, the rest
  over air or inside the solid: that part keeps whatever the exact boolean makes of it - a sheet, or
  nothing - and reaching a face beside it can change which, since the corner they share moves along
  it.

  Openings of a `voids` node are compared with their host's outline. A `difference` compares its
  solid tools with the outline of the solid as the half-spaces before them leave it, read at the
  first solid tool after the start or after a half-space, so a difference of half-spaces alone reads
  none: reading it after every solid tool would make Manifold evaluate each step of a lazy chain of
  cuts, quadratic in the tools, and would make the result depend on their order.
- **A turn is the kernel's revolve, moved into place.** `Manifold.revolve` turns a cross section about
  its Y axis, which becomes Z. The profile is first carried into the axis's frame (distance from the
  axis as X, along it as Y, on whichever side it lies), revolved with `circularSegments` scaled by the
  angle, and placed back by one proper rotation whose X is the profile's side, Y the axis crossed with
  it and Z the axis, so the profile starts where it lies and turns by the right-hand rule. A profile
  on both sides of its axis fails, since the kernel would keep only one side.
- **A loft is a mesh built here** (`recipe-loft.ts`), since the kernel has no loft. Every section is the
  profile's loops placed by its frame (a circle divided into `circularSegments` corners from angle 0),
  each corner joined to the same corner of the next section by two triangles, and both ends capped by
  the kernel's `triangulate`; the mesh is turned outwards by its signed volume, so frames that run
  backwards or mirror close as well; it is closed by construction, and the kernel collapses what is
  degenerate in it, such as a profile with no area. Profiles whose loops hold different numbers of
  corners are refused, and so is a loft no thicker than its coordinates' precision: its volume over
  its largest placed section's area at most `2^-20` of its farthest coordinate, sixteen times the
  float32 rounding of a vertex there. Frames that coincide, or that slide a profile within its own
  plane, would otherwise give a mesh of no volume that draws as a sheet; the exact kernel fails the
  same lofts by its own precision. Frames that mirror where the first does not are refused before
  any of this, by the validator.
- **A half-space is never built as a solid.** It stays a node until a difference applies it, as
  `trimByPlane` against its reversed normal, which keeps the side the normal points away from.
- **`adjustZtoY` is folded into each root's matrix**, as the rotation taking (x, y, z) to (x, z, -y),
  so nothing extra is built and no solid is turned inside out.
- **Every root's status is read** after it is placed; anything but `NoError` throws naming the node
  and the root, and a value the WASM throws that is not an `Error` is rewritten into one naming the
  node. A triangle mesh that is not closed fails naming its node.
- **`emptyWhenFailed` keeps going.** A node that fails is left unbuilt, and so is every node built
  from it; a root resting on one, or whose placement fails, comes back as an empty solid in its place.
  Strict is the default, since a viewer wants the rest of a building but a modelling step wants to
  know.
- **Memory bounds a single build.** The 32-bit WASM holds at most 4 GB, and every placed root is a
  mesh of its own, however many roots share a node: a model of over a hundred thousand elements (some 16 million
  triangles) does not fit in one build. Build such a recipe in parts.
- **Nothing outlives a failure.** Every node's result is released once the roots are placed, and when
  anything throws, the roots already placed are released too, so a recipe that fails halfway leaks no
  WASM memory.
- **An open mesh is drawn, not built.** `recipes.surfaceMeshes` hands base's `recipes.surfaceMeshes`
  the roots a caller names, typically the ones `build` gave back empty, and returns them in the shape
  `manifoldToMesh` gives (positions only, so the renderer computes their normals), with an empty mesh
  for a root that holds a solid step. The renderers draw that shape through `drawAnyAsync` directly.
- **`recipes.meshes` gives a drawer what it batches.** Each root is followed to its source with
  base's `recipes.sourceOf`, its rigid transforms folded into the placement, and the executor builds
  the recipe once and hands back a copy of each source's solid (`executeRecipeNodes`), undefined for
  one that failed. Each solid is meshed once with creased normals (`creasedMeshData`, which
  `decomposeManifoldOrCrossSection` uses too), and every root becomes a placement: its mesh or -1,
  its matrix with `adjustZtoY` folded in, its tag and group. A root whose source failed and that is
  triangles alone is drawn as its surface (base's `recipes.surfaceMeshes`, placed already); a root built
  empty, such as a host its openings cut away, draws nothing, so a cut host never comes back uncut.
  A door type placed a hundred times is one mesh, which is what lets the renderers instance it.

## Tolerances and the distance from the origin

Manifold 4 keeps one number on a solid, a precision relative to its farthest coordinate, and works out
the distance it treats as nothing from that: float precision, 2^-23, for anything it builds. Left alone,
that distance grows as a solid moves away. A drilled plate of 20 units lost its hole at 5e7 units from
the origin and vanished at 5e8, with no error, and a tolerance set on a solid grew with the move.
`solid-tolerance.ts` holds the distance instead:

- **A transform keeps it.** `keepingTolerance` gives the moved solid the precision that makes the same
  distance at its new place, times the longest column of the matrix where that stretches. The kernel's
  finest precision, 1e-12, is the floor, so far away the distance is a trillionth of the coordinate.
- **A solid extruded or turned from an outline drawn away from the origin** takes the distance of its own
  size. One built from a mesh does not: its coordinates are 32-bit floats, and the kernel's default is
  what they carry.
- **A hull of points is made near the origin and moved back** (`hull-near-origin.ts`). The kernel wraps
  bare points at its default precision and gives no way to set another, so four points 10 units apart
  came back empty at 5e7. An axis moves only when all its coordinates lie within a factor of two of each
  other, where the subtraction and the addition are exact, so every point keeps its last bit.
- **A recipe settles it at each step that cuts or joins, and at its roots**, at no more than the
  recipe's `tolerance`, which already says what counts as equal. Its transforms are left to the kernel:
  they compose, so a chain that overflows is still reported broken. Keeping the distance through them
  was tried. A bolt hole then brought a finer distance than the plate it cuts, a boolean takes the
  finer, and the areas of a bridge girder moved away from the reference kernel's.

## Lofts and sweeps

`crossSection.operations.loft` and `sweep` give that mesh loft to any caller. `loft` takes
cross-sections (one, or one per frame) and frames, checks the frames as the validator checks a
recipe's (affine, not flattening, mirroring all or none) and lofts each cross-section's polygons
(`toPolygons`, outer loops counterclockwise and holes clockwise, as `triangulate` expects).
`sweep` drops repeated points from a path, rounds its corners by `roundedPath3` when given a corner
radius, in enough segments to keep each within `2 pi / circularSegments` of a turn, and places the
cross-section along it with base's sweep frames: tangents that halve each corner, X axes carried
along the path without twisting (from `xDirection` when given), and a corner frame stretched by the
mitre so the solid keeps its width through it. Both return the kernel's manifold, built by `manifoldOfMesh`.

## Drawing

The renderers draw a solid from `decomposeManifoldOrCrossSection` with `minSharpAngle`, which reads the
solid's plain mesh and computes its normals with base's `creasedMesh`: smooth across edges flatter
than the angle, split into one normal per face across sharper ones, so a cylinder shades round while a
box keeps its edges. The angle is the drawing option `minSharpAngle` (40 degrees) when
`computeNormals` is true, its default, and 0 when it is false, which shades every face flat by the
same path. The mesh comes back with six properties per vertex, the normal after the position.

The kernel's own `calculateNormals` is not used for drawing. In manifold-3d 3.5, on a solid built after
many others, as a recipe builds a whole building, its normals came back attached to the wrong vertices.
It did not happen on a solid built alone, which is why the tests build a recipe's solid and a moved and
turned one.

The renderers read the mesh through core's `manifoldMeshAttributes`, one path for all three: the
worker's normals when a vertex carries six properties, otherwise `creasedMesh` with the same angle on
the main thread. That covers a worker of an older release, which ignores `minSharpAngle` and sends
positions alone, and a mesh read some other way, so a cube keeps its edges whichever worker draws it,
where the engine's own normal computation would average them across the shared corners and shade it
round.

## Tests

`lib/api/__test__/kernel.ts` sets Manifold's WASM up once per process and every suite in a file
shares it; the service holds no state of its own beyond the kernel it wraps.

Every test runs with the kernel ledger (`lib/api/__test__/kernel-ledger.setup.ts`, the root
`scripts/README.md`): each outermost call through the service tree is checked for kernel objects it
made and left alive outside its answer. The ledger tells an object the kernel library leaks from one
of ours by where it was made, not by its class: an object manifold-3d's own script made and no call
from our code returned is the library's, counted apart and bounded per call and per class in
`scripts/kernel-ledger.allow.json` (`foreign`, empty since manifold-3d 4 deletes the vectors it
converts arrays through), and anything else left alive is the call's.
`kernel-lifetimes.test.ts` names the cases one at a time through `ledgerRun`.
