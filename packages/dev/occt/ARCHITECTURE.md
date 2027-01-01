# Architecture - `@bitbybit-dev/occt`

What the code cannot say for itself: why something is done the way it is, the OCCT behaviour it works
around, and the numbers behind its limits. `CLAUDE.md` beside this file covers the build, the embind
rules, failure reporting and the assembly manager; `lib/services/design/README.md` is the design
record of `occt.design`.

## Kernels older than the package

The package runs on kernels built before some of its functions existed - a pinned or a custom
build - so it detects what the loaded kernel has instead of assuming it.

- **A missing function** is checked by presence. Without `DocumentToMeshBuffers` a shape is meshed
  through the kernel's JSON instead, which carries no iso curves and no surface analysis; without
  `IsoCurvePolylines` or `SurfaceAnalysisAtMeshNodes` the mesh comes back without what they add;
  without `TransformByMatrix` a stretched kept mesh goes through the general transform as before.
- **A function that gained trailing arguments** is recognised by its arity (`fn.length`), and the new
  arguments are passed only when the call takes them (`finenessFor`, `upFor`). A buffer mesh call
  without the fineness arguments meshes at 0.5 rad with an absolute precision. A glTF export call
  without the up-axis argument writes every document as z-up, so a y-up export is refused on such a
  kernel as an input error rather than written turned.

## Meshing

- The angular deflection is checked to lie from 0.001 to pi radians before any call: a kernel
  refuses an angle outside that range, and the JSON path it would fall back to meshes at 0.5 rad, so
  a wrong angle would otherwise pass unnoticed.
- **A precision share sizes the precision per shape** (`sizedFor`): a shape meshes at the larger of
  `precision` and `precisionShare` times the longest side of its box, so a 20 m hull and a 10 mm
  bolt drawn at a share of 0.00005 and 0.05 mm mesh at 1 mm and 0.05 mm, each as fine as it looks.
  This is how OCCT's own viewer sizes its deflection (`Prs3d::GetDeflection`, the longest side
  times its coefficient). The box is `BoundingBoxOf`, which reads no triangulation, so a shape
  measures the same with or without a kept mesh. The faces, the edges, the iso curves and the JSON
  path all take the sized value. Nothing is measured at a share of 0, under `relativeDeflection`
  (OCCT then sizes every edge and face by its own size, which meshes small features far finer), or
  when `precision` is not above 0, so the kernel's refusal of 0 stands. A box that is empty, open
  or not finite keeps `precision`. Documents are meshed by the kernel one free shape after another,
  so they take no share. The clash meshes size their error from the box diagonal instead
  (`meshErrorFrom`): theirs bounds how far two meshes may stray from each other, not how a shape
  looks.
- The kernel refuses a zero pull direction whatever surface analysis it measures, so the analyses
  that read none are handed `[0, 1, 0]` (`UNREAD_PULL`). Draft angles come back in degrees.
- The buffer path copies the mesh out of wasm memory and frees the kernel's copy. Every array is
  checked against the face and edge records it belongs to (`checkLengths`, `checkContents`), so a
  kernel with another record layout fails there instead of drawing a mesh with holes. Colour groups
  are rebuilt as the JSON path writes them: each `#rrggbbaa` colour, in sorted order, with its faces.
- **Drawing takes the buffers layout, scripts the lists.** `shapeToMesh` gives what the kernel's JSON
  describes, plain number lists and every position again as a point (`vertexCoordVec`), because users'
  scripts read it so. The drawers ask the worker for `shapeToMeshBuffers` instead (`MeshingService`,
  `decodeMeshBuffers`): the same walk over the records (`decodeWith`), but each kind of number is made
  single precision once for the whole shape and every face holds views into it, with no points again.
  A mesh of 2,000 cylinders is 13 MB that way where the lists are 28 MB, and its buffers are handed to
  the main thread rather than copied. Where the kernel answered as JSON, `meshBuffersFromLists` turns
  the lists into the same buffers.
- **Edges are read from the faces' mesh.** The kernel takes an edge's points from the triangulation of
  a face it bounds, the nodes the mesher already placed along it, so a drawn edge lies exactly on the
  faces; only an edge no meshed face carries (a wire, a free edge) is sampled, with the mesh's own
  angular deflection and its precision as the chordal one. Sampling once took the precision as the
  angle, which traced a small circle in 630 points and made edges most of a large model's mesh.
- **A kept shape is drawn again without the mesher.** With a retention budget set, a redraw whose
  faces all kept their triangulation for the same settings skips OCCT's mesher, whose own check of
  kept faces cost more than a second on an assembly of 130 detailed parts, and reads each face's
  normals and centre as they were worked out the first time. That redraw went from about 1.5 s to
  under 0.1 s; a first draw costs what it did.

## Faces

- `OutlinesOnFace` takes every outline in one call, as flat lists (`OutlineList`): per outline its
  corner count, its corners as x and y pairs, the radius its corners are rounded with, and a
  placement in the face's parameter space, `u = x * scaleU + shiftU`, `v = y * scaleV + shiftV`. The
  kernel leaves out outlines that reach outside the face's trims or into its holes.
- `FaceNormalsAtUV` turns a normal over where the face is reversed or mirrored, so every normal
  points out of the material.
- Point queries (`FacePointsAtUV`, `FaceNormalsAtUV`, `ClosestPointsOnShape`) take all their points
  in one call, which prepares the shape once rather than once per point.

## Fillets

- `FilletWireCorners` rounds each corner of a wire in the plane of the two edges that meet there, and
  reads a radius of 0 as a corner to leave sharp. A radius of 0 or less that the caller asked for is
  therefore refused before the call; passed through, it would come back as a wire rounded nowhere.
  The corners it could not round come back counted from 0 and are reported counted from 1.
- `fillet2d` on a wire tries OCCT's 2D fillet first. When that is not done and every given radius is
  above 0, it falls back to `FilletWireCorners`, reading its inputs as the first path does: corners
  counted from 1, a `radiusList` without `indexes` giving each corner in turn its radius, listed
  corners taking the entries of `radiusList` in their order along the outline, and listed corners the
  wire does not have passed over. `fillet3DWire` counts `indexes` from 0.
- Edge indexes are checked against the numbering of `shapes.edge.getEdges` before rounding or
  bevelling, so a history always describes edges that were made.

## Booleans and features

The booleans and the feature kernels (holes, bosses, pockets) often return a compound that holds a
single solid. The services unwrap a compound that holds nothing but one solid, however deeply
nested, and return any compound that also holds a face or a wire as it is.

`operations.extrudeUntil` ends the profile at a body, which stops it with the faces it has, or at a face, which stops it
with the surface it lies on, also beyond the face's own edges. A piece that is not stopped is refused, or left out with
`skipUnstopped`. The design build runs the same code.

## Offsets

- `BRepOffsetAPI_MakeOffset` in open mode offsets a wire within a face, and would offset the face's
  own boundary too. An open offset on a face therefore lies in an unbounded plane through that face,
  with its normal (`planeFaceOf`). The face must be flat and the wire must lie in its plane; otherwise
  the maker fails, and it can crash when the wire runs across the face.
- On an unbounded plane face the maker offsets to the left of the wire seen from the face's normal,
  whatever the sign of the distance.
- Its result is a wire or a compound holding one; anything else is a failed offset.
- `operations.thickenPlanarShell` is not an offset: it hands the kernel's `ThickenPlanarShell` the
  shape, one thickness a face (or none) and its settings as JSON (`thickness`, `side`, `output`,
  `cuttingHoles`, `services/base/planar-thickening.ts`), and gets back one solid, or with `output`
  each face's piece apart in a compound. A face that is not planar, a hole that would cut a mitre, a
  thickness a face cannot hold or a vertex where the thickened faces do not meet is the kernel's
  refusal, renamed for the method called ("ThickenPlanarShell: face 0 is not planar" reads
  "operations.thickenPlanarShell: face 0 is not planar") and given its allowed range as the Voronoi
  refusals are. The faces are numbered as the kernel lists them (`TopExp::MapShapes`), which is how
  `thicknesses` and the report's `faces` line up. `thickenPlanarShellWithReport` parses the record:
  per face its thickness, its mitres, square cuts and walls, its tunnels and the holes it closed, and
  the corner faces left where two pieces end apart.

## Transforms

- Public matrices are flat arrays of 16 numbers in column-major order (`Base.TransformMatrix`), as
  glTF, WebGL, Babylon.js and three.js write them and as `getLabelTransform` returns them. A point
  transforms as `p' = M * p`, and a list (`Base.TransformMatrixes`) applies first to last.
- A scale factor that is not finite or is below 1e-100 in size is never handed to the exact
  transform: a curved shape scaled that close to 0 shrinks to a point, and the kernel never returns
  from building it.
- `transformByMatrix` stretches and shears a shape that holds a face without a surface (a mesh kept as
  its triangles, found by `GetFaceSurfaceType` reading `unknown`) through the kernel's
  `TransformByMatrix`, the transform step recipes place their roots with. The general transform moves
  such a mesh's triangles but leaves their normals as they were, and under a mirror it leaves the
  triangles wound the old way, so the mesh comes out inside out (a volume of -1/3 for a tetrahedron of
  1/6 stretched to twice its width). Every other matrix keeps the path it always had: moves, turns,
  mirrors and even scales go through the exact transform, whose triangulations move with the shape,
  and stretches of ordinary shapes through the general one, with its B-splines and its handling of
  factors near 0 and past 1e13, which `TransformByMatrix` would refuse.

## Wires

- A point that splits a wire is projected onto every edge and the nearest projection wins; an edge
  the projection fails on is passed over.
- The split parameter snaps to the edge's first or last parameter when the point lies within 1e-7 of
  that end (`snappedToEdgeEnds`). A split at a vertex then matches the split the wire's own ends
  make; without it a rounding error inside the edge cuts off a piece of length 0.

## Sections and slices

Slicing turns the shape so the slicing direction is the Y axis, slices each solid in one kernel call
(`SliceByFrames`) and turns the faces back onto the direction. A plane given twice receives the same
face twice from the kernel, which is kept once; a shape too thin to slice gives an empty compound.
One call refuses to cut more than 100000 slices (`MOST_SLICES`): a step too small for the shape, or
for its distance from the origin, would otherwise loop for a very long time.

**A hatched section is one call over the existing cut.** `operations.hatchedSectionByFrame` (`@beta`,
`lib/services/base/hatched-sections.ts`) slices each shape with the frame's plane through
`SliceByFrames`, as `sectionByFrames` does, and for each cut face moves it onto the ground (the
frame's direction onto X, the normal crossed with the direction onto Z, through base's
`frame.matrixFromTo`) and traces it with the drawing tracer (`DrawingService.pathsOfShape`, exact
curves within `curveTolerance`). That trace is the face's hatch in the frame's coordinates, the same
coordinates `hiddenLines` of the frame draws in, so the two write to one DXF or SVG. The hatch lines
are base's `io.drawing.clippedHatchLines` of that hatch, lifted back with `frame.pointsToWorld` and
made into line edges, one compound per face. With `neighbourAngles` the shapes are hatched in list
order, each at the first of `angle` plus 0, 90, 30, 120, 60 and 150 that no earlier shape whose cut
faces come within `spacing` of its own has (a box test first, then the kernel's distance), so all
the faces of a shape share its angle and adjacent parts differ, as ISO 128-50 asks. The frame comes
back squared (`frame.create`), which is the frame the hatch coordinates are in.

## Clashes

- `analysis.clashes.betweenShapes` measures a pair exactly only when it cannot be ruled out more
  cheaply, and answers what measuring every pair would. Two shapes whose kernel boxes are farther
  apart than the clearance cannot clash. Meshes then rule out the rest, but only between shapes that
  are one solid whose every face carries a surface: free edges and vertices are never meshed, ray
  parity cannot tell inside from outside in a compound of overlapping solids, and a face that holds
  only a mesh is meshed and measured by no surface, so any other pair is measured. Shapes are meshed
  lazily, only once a pair of them survives the boxes.
- Each shape is meshed at a thousandth of its box's diagonal, and the meshes go into box trees
  (base's mesh proximity helpers, whose tolerances are relative to the triangles they compare, so a
  part modelled in metres is measured as one in millimetres). A pair whose meshes stay farther apart
  than the clearance plus twice both meshes' error cannot clash, unless one lies inside the other,
  which a point of each tested by ray parity against the other settles; that far from the other's
  mesh the parity cannot be fooled by the mesh's error.
- Meshes already within the clearance less that margin go straight to `ClashesBetween`'s exact
  distance and shared volume. A pair in the band between, or whose meshes cross where the clearance
  is smaller than the margin, is meshed again four times finer, up to twice, within a triangle
  budget and never finer than a precision of 1e-6 (the kernel meshes nothing finer than 1e-7),
  since a coarse mesh of a big part cannot rule out a gap of a tenth of a millimetre; meshes that
  still cross are measured. Where the finest meshes still cannot tell, the kernel classifies eight
  points of each mesh, spread through it, against the other shape, which settles one inside the
  other near its wall where ray parity could be fooled. A point the kernel cannot classify (it
  answers unknown for every point of some valid solids) is left to ray parity, but only at a point
  farther than twice the mesh's error from it; with none that far, the pair is measured. Then
  `FacesWithin` names the faces that really come within the clearance, and only a pair with a point
  inside or such a face is measured. A mesh that comes out empty at any level is measured too.
  `prefilter: false` measures every pair.
- Pairs are measured one at a time, so a kernel failure would name positions 0 and 1. A kernel
  failure on the way therefore measures the whole list the way `prefilter: false` does, which fails
  naming the pair by its positions in the list, or answers; any other error is thrown as it is.
- When one tree's node is a leaf, each of its triangles walks the other tree on its own, pruned by
  the triangle's box and its plane: a big flat face meshes to long triangles whose boxes cover their
  neighbours, and testing them as a leaf made a gear against a crankcase take a minute.
- `design.clashes` meshes each built part once and places the mesh by each component's world matrix,
  its kernel box by the box of the placed corners and a point by the inverse placement before it is
  classified against the part's own shape. What it learns is kept by the parts' shape hashes, never
  their ids, which outlive an edit: the kernel boxes (shared with `design.section`), whether a part
  is one solid, its meshes at each level within a byte budget, and measured pairs. A pair of parts at
  the same relative placement and clearance is answered from what was measured, its points kept in
  the first part's frame, so a sweep through a motion measures only what moved. A kernel failure
  while ruling a pair out measures it exactly; one while telling a thread apart keeps the measured
  clash.

## Drawings

- The kernel builds a projected drawing on the XY plane, and its edges carry curves on that plane
  only. `BRepLib_BuildCurves3d_Simple` builds their 3D curves before the drawing is turned onto the
  XZ ground plane; turning it first loses the edges (`DrawingPathsOf` then throws).
- `io.shapeToDxfPaths` reads a shape's paths in one kernel call (`DrawingPathsOf`), seen along Y: the drawing's y runs along Z, and along -Z in a right-handed
  system (`groundAsDrawingPlane` in `lib/services/base/file-axes.ts` turns the shape a half turn about
  X first), which is base's ground row (`base/ARCHITECTURE.md`, "The coordinate system"). With `exactCurves`, the default, ellipses lying flat and every
  B-spline, Bezier, conic and tilted circle come back exact (a projection is affine, so projecting a
  B-spline's poles projects the curve), and offset curves as cubics within `curvatureDeflection`;
  the service decodes the flat array into base's drawing segments, an ellipse turned to run
  counterclockwise, since base's ellipse runs from its start to its end that way.
- `io.saveShapeSvg` and `io.saveShapeDxf` draw a view with the same pipeline: hidden lines, 3D
  curves built, turned upright by a quarter turn about X so the view's y becomes the paths' y (the
  other way in a left-handed system, whose views are drawn with their y mirrored), read
  exactly, then written by base's writers (`lib/services/base/view-drawings.ts`). Hidden edges are their own
  layer, `hidden`, in the `HIDDEN` line type, drawn first so the visible ones lie over them.
- The SVG writer negates every y, since SVG's y axis points down.
- `io.loadDxf` and `io.loadDxfStructured` read the file with base's reader (`dxfTextOf` for bytes, then
  `readDxfDrawing`, which keeps the splines given by fit points) and build it in one kernel call, `ShapesFromDrawing`. The call takes a flat array that
  `lib/services/base/dxf-drawing-numbers.ts` writes: one group per layer, colour and line type, and
  each segment as a line, a conic on its principal axes, a clamped B-spline, or fit points to
  interpolate. The kernel joins each group's edges into wires within `joinTolerance`, at a cost in proportion to
  the edges; where three or more ends meet, a wire takes the edge given first, so the wires depend
  only on the edges and their order.
  `joinTolerance` may be at most 0.001 or a hundredth of the drawing's span, whichever is larger.
  A segment with a number that is not finite or is 1e100 or more (OCCT's infinity) is left out with
  a warning naming its layer, before the kernel sees it, as is a spline of a degree above 25 or too
  many fit points, and the edges one load sends the kernel are limited (see "Size limits").
- With `makeFaces`, `lib/services/base/dxf-loader.ts` groups the closed wires that lie flat by
  height and makes even-odd faces of them with the SVG reader's face builder, whose warnings it words
  for DXF, all heights and layers of one load sharing one face work limit. Every other wire stays a
  wire.
- A DXF file stands Z up, so the drawing is placed as a Z-up file is read (`shapeInModelAxes`): its
  XY plane lies on the ground with the drawing's y along Z (along -Z in a right-handed system, the
  inverse of `shapeToDxfPaths`), and an elevation or a 3D entity's z stands up along +Y in every
  system. With no coordinate system set, and in a left-handed one, that is a swap of y and z, a
  mirror, so a face that faces the file's +Z faces +Y; for a flat drawing it puts every point where
  `drawingOntoGround`, the quarter turn `svg.loadSVG` makes, puts it. A view drawing from
  `saveShapeDxf` puts the view's up on y instead, so a top view (normal +Y) reads back mirrored in Z.
- `unit` scales the drawing from the unit the file states (`math.convertLength`), and the join
  tolerance, given in the file's units, is scaled with it.

## Files

- BREP text is recognised by its header (`CASCADE Topology V<n>`, optionally after the
  `DBRep_DrawableShape` line OCCT's DRAW writes before it) and its ending (the `TShapes` table, then
  the reference to the shape it holds). Text the kernel finds damaged is refused as an input error
  that says where.
- Mesh exports work on a copy of the shape without its mesh, so they triangulate at their own
  precision and leave the caller's mesh alone. With a coordinate system set, the copy is moved into
  the file's axes by base's table (`shapeInFileAxes`): a quarter turn about X for Z up in a
  right-handed system, y and z swapped in a left-handed one, and X mirrored there with the flag off.
  With none set, `adjustYtoZ` places the copy with y and z swapped, which turns Y-up into Z-up. A swap
  or a mirror reverses the hand, so the mesh writers turn the triangles of a mirrored placement to keep
  them facing out, and a placement moves a face that carries only a mesh too. An STL's bytes are
  mapped after the fact by base's `stlWithAxes` (`stlInFileAxes`, `stlInModelAxes`), which maps every
  normal and corner and reverses each triangle's winding under a mirror, binary or ASCII; a binary
  file is told by its count, and bytes past its triangles are copied as they are.
- **Units.** Every unit an export or an import takes is optional, and leaving it out writes and reads
  exactly what the call did before it had one.
  - STEP: the shape writer cannot declare a unit, so a shape modelled in another unit is scaled into
    millimetres and written by the same plain writer; the file states millimetres and its sizes are
    true. A document's export (`exportDocumentToStep`) is likewise written at its true size in
    millimetres, its `lengthUnit` scaling the numbers into them.
  - STEP and IGES loading: OCCT's reader brings every file in as millimetres, whatever it states,
    and `unit` scales the shape from there. `fileLengthUnit` tells what a file states: the `LENGTH_UNIT`
    of a STEP file's global context (an SI prefix, or INCH as a conversion-based unit) or the unit flag
    of an IGES file's global section, after unzipping a compressed one, and undefined when it cannot
    tell.
  - glTF is in metres by its specification: with a `unit`, a document's GLB gets one root node, "unit
    scale", that scales the scene's old roots, and no mesh is rewritten (`glbWithRootScale` in base,
    which Babylon's GLB export uses too).
  - An SVG with a `unit` states its `width` and `height` in it, margins included; metres are written as
    centimetres, which SVG has and metres it has not.

## Documents, PMI and validity

- DTOs that take a document handle leave its lifetime to the caller, who frees it with `delete()`
  (`deleteDocument()` through the worker).
- A root of an XCAF document cannot be placed. When a root assembly node carries a placement other
  than the identity, `buildAssemblyDocument` puts every root node under one top assembly named
  "Assembly", as the builder names the one it makes for loose instances, and keeps the placement
  relative to it.
- The kernel writes product manufacturing information as JSON, where a value JSON cannot hold (an
  infinite or undefined number) is null; it is read back as NaN.
- **Annotations come in two texts.** `getDocumentPmi` reads the values (`DocumentPmiJson`);
  `getDocumentAnnotations` (`@beta`) reads how they are drawn (`DocumentAnnotationsJson`): each
  annotation's plane, text point, `lines` (polylines, flat x, y, z in the kernel's text) and `fills`
  (letters as closed loops under the even-odd rule, the rims of the file's triangles), `facing`, and
  the saved views with the annotation labels each shows. Both name an annotation by its label, so
  the two join on it. The kernel's own JSON is in the kernel layer's `BitbybitXCAF.md`.
- **Annotations are read in the document's own axes and units**, the call passing no turn and a
  scale of 1: that is where `getShapeFromLabel` and `docToMesh` (with `adjustYtoZ` false) put the
  parts, so a drawing of both lines up. `adjustZtoY` on both turns them together from the file's
  Z-up into Y-up by the matrix `io.loadSTEPorIGES` turns a shape by (`documentInModelAxes`: a
  quarter turn about X in a right-handed system, Y and Z swapped otherwise): the mesh after the
  kernel made it (`meshTurnedBy`, which winds each triangle the other way when the matrix mirrors, so
  the faces keep facing out), the annotations and the saved views through the same placer that
  places a product's copies. An annotation of a component comes from the kernel in its
  product's axes with one matrix per placement of the product; `lib/services/assembly/annotations.ts`
  moves a copy to each placement through base's `point.transformPoints`, directions turned and made
  unit length, and numbers the copies `instance` in the product tree's order. A free shape's product
  has the one identity placement, so its annotations come once, with `product` and `instance` 0; an
  annotation that belongs to no product comes as written, without either.
- The rims the kernel writes run against the way their triangles face (`facing` is the side the
  letters read from); base's `mesh.triangulateLoops` fills them under the even-odd rule all the same,
  and the renderers draw the letters two-sided.
- **PMI is written in one call, all or nothing** (`@beta`, since 2026-11-22). `assembly.manager.addDocumentPmi`
  takes typed dimensions, datums and tolerances (`createPmiDimension`, `createPmiDatum`,
  `createPmiTolerance`, each of their `shapeRefs` a `createPmiShape`), checks what it can (the item kinds, a whole
  index in range, a picture's two ends and its plane) and hands one JSON to the kernel's
  `AddDocumentPmiJson`, which refuses the whole text or adds every item; a kernel refusal comes back
  as an `InputError` naming the item (`datums[0]`, `dimensions[1].shapeRefs[0]`), so the document is never
  left half written. It answers the document it wrote into, as `setDocLabelColor` and
  `setDocLabelName` do, so the changed document is what a caller passes on to an export or a read; the
  labels the items got are `getDocumentPmi`'s to list. One call rather than three because the kernel's rules cross the lists: a
  tolerance's frame names letters of datums in the same text, and a datum no tolerance refers to is
  refused, since OCCT's STEP reader keeps a datum only through the tolerances that refer to it. The
  builders follow the neighbouring `createPart` and `combineStructure`: they describe, the last call
  writes. `lib/services/assembly/pmi.ts` holds the writer, its kernel JSON types `pmi-types.ts`.
- **A shape is named the way the open API numbers it.** The kernel numbers a part's faces, edges and
  vertices each once, in `TopExp::MapShapes` order. `shapes.edge.getEdge` counts the same way
  (`EdgeAt` over the distinct edges), so an edge index goes to the kernel as it is. `shapes.face.getFace`
  and `shapes.vertex.getVertices` count every occurrence the walk meets: the same order for the faces of
  a solid or a shell, where each face occurs once, but a box's corner occurs six times among its
  vertices. So a face or vertex index is taken to the shape at that place in the counting the user has
  and then to its place in the kernel's distinct list (`IsSame`); `manager-pmi.test.ts` pins that every
  occurrence of one corner lands on the one vertex the kernel labels.
- **What is read can be written.** `getDocumentPmi` names every shape twice: by label entry, as the
  kernel gives it, and in `shapeRefs` / `otherShapeRefs` as the `PmiShapeDto` the writer takes; a
  tolerance adds `datumLetters`, `diameterZone` and `material`, a datum `letter`. The kernel's
  `DocumentPmiJson` gives only the entries, so `PmiShapeNamer` (`pmi-shape-refs.ts`) works the rest
  out: an entry that is a part's label (`GetDocumentPartsFromDoc`, type `part`) is the whole part;
  otherwise its part is the longest leading run of its tags that is a part's label (a sub-shape label
  sits under its part), its kind is the shape's type, and its index is the first place the shape takes
  (`IsSame`, narrowed by `TopoDS_Shape_HashCode`) in the counting the writer reads it back in - the
  part's `FacesOf(shape, false)`, `EdgesOf(shape, true)` or `VerticesOf(shape, false)` - so it lands on
  the same `TopExp::MapShapes` place when written. A list is empty when one of its shapes is no part,
  face, edge or vertex of one (a component, a wire), and the writer refuses an empty list. On the
  write side the DTOs use the same names, a `PmiPresentationDto` is what `getDocumentAnnotations`
  reads (its plane optional, its own `name` kept, one with no lines and no fills counting as none),
  and a datum letter names one datum in a document. A STEP file holds one datum per letter for all
  its parts: the export writes a second `A` (another face, or another part) as the first, and ties the
  tolerances that named it to that one, so the writer (`pmi-datum-letters.ts`) refuses before the
  kernel runs a letter given twice in one call, a letter the document already has on other shapes
  (naming that datum), and a tolerance naming a letter the call does not give. The kernel links a
  frame only to the datums of its own call, so a datum the document holds is given again on its own
  shapes: the kernel lists datum labels of one letter on the same shapes as one datum, with every
  frame naming the listed label, and the STEP file writes it once (`manager-pmi.test.ts` pins both
  sides, and what the kernel makes of `A` on two parts). The kernel lists every datum of a document
  once, a STEP file's too, so what is read never repeats one. Read, then write, is the type cast to its enum and each annotation joined by
  label (`manager-pmi.test.ts` reads a STEP file the API wrote, writes it into a fresh document of the
  same part shape, writes that to STEP and reads the same PMI and pictures).
- **PMI is removed in one call too.** `assembly.manager.removeDocumentPmi` hands the document to the
  kernel's `RemoveDocumentPmiJson`, which takes out every dimension, tolerance and datum (a datum's
  further labels included) with their pictures, and the saved views that showed nothing else, and
  answers the document. The document then writes the STEP text of one that never held
  PMI, and the kernel sets its label counters back, so `addDocumentPmi` after it gives the labels, the
  PMI and the STEP text of a first add (`manager-pmi.test.ts` pins all three): calls of
  `addDocumentPmi` add up, and remove, then add, writes a document's PMI again. Here, in the
  package, every change is made in place on the document given. Through the worker a document is a
  value: a call that changes one makes a new version of it, which the call answers and which always
  reads as that change left it, and the document as its creating call made it is never changed; a
  script's reference to that document reads the latest version of the run, and a run begun with
  `startedTheRun` starts from the document as made. A script run again therefore writes its PMI once,
  whether or not it removes first, and its STEP export holds what that run wrote
  (`occt-worker/ARCHITECTURE.md`, "Assembly documents are values").
- **A dimension draws its own picture** when it has `start` and `end`: base's
  `io.drawing.dimensionPicture` draws it in a plane - the `normal` given, or +Z, or -Y when `start` to
  `end` runs along Z - whose X axis is the measured direction, and every point is lifted into that
  plane with `frame.pointsToWorld`. Its lines and text strokes become the presentation's lines, its
  arrowheads the fills, and the plane is stated at the text point, which is what a STEP file keeps
  as the plane's origin anyway. A caller's own `presentation` replaces the picture; without either the
  dimension has none. Datums and tolerances take a caller's presentation only: no frame or datum
  symbol is drawn for them yet.
- **The STEP export writes AP242 with the PMI** when a document holds any, and is unchanged
  otherwise (the kernel layer's `BitbybitIO.md`). The PMI of each part is stated in that part's own
  context and units, so PMI on several parts reads back on each, and PMI without a dimension takes
  the part's units (`manager-pmi.test.ts` reads both back). An angle's plus and minus tolerance is in
  degrees, as its value is.
- The tests make their own PMI. `query-pmi.test.ts` adds STEP entities to a box the kernel wrote -
  semantic dimensions, tolerances and a datum, a tessellated presentation (a curve set and a ring of
  triangles) with its annotation plane, a polyline presentation, a size type, a range, a value too
  large to hold and a saved view (`CAMERA_MODEL_D3` in a `DRAUGHTING_MODEL`), which the kernel does not
  write. `manager-pmi.test.ts` writes them through the API: `lib/__test__/pmi-block.ts` builds a 60 x 40 x
  15 block with a bore 10 through and a counterbore 18 x 6 deep, adds seven dimensions, datums A, B and C
  and seven tolerances, writes STEP and reads it back, and every value, type, face, datum frame, zone,
  material condition, plane, text point, line segment and arrowhead comes back. No third-party test
  file is needed for the open tests.
- The kernel's validity report numbers each kind of sub-shape in its distinct list, each sub-shape
  once, while the getters of vertices, wires, faces, shells and solids count every occurrence.
  `shapeFix` maps a reported index to the first occurrence, grouping occurrences by the kernel's
  shape hash (taken modulo 2147483647).

## SVG import

- **The SVG is read in base** (`packages/dev/base/lib/api/services/helpers/files/svg/`, `normalizeSvg`;
  `base/ARCHITECTURE.md`, "Reading SVG"): the XML, the path mini-language, transforms, viewports
  and units, `<use>` and the style cascade, reduced to a scene of elements whose subpaths are lines,
  quadratic and cubic Beziers and elliptical arcs, in the root's user space, y down. This service
  builds that scene into shapes (`lib/services/svg.ts`, with `lib/services/base/path-builder.ts` and
  `lib/services/base/drawing-faces.ts`), and builds at most 20,000 of the elements it draws, with a
  warning.
- **One native call builds a whole drawing.** The path builder encodes every group into flat buffers
  for `BuildShapesFromSegments`, which makes each segment exact geometry (a low-degree Bezier, a
  rational conic arc), optionally joins each open subpath into one B-spline, and returns exactly one
  compound child per group, in order: a group whose subpaths make no wire (a circle of radius 0, a
  line of length 0, a path that only marks a dot) is an empty compound, which the path builder reads
  as no shape for that group, so the shapes stay with the elements and styles they came from.
  Building a subpath costs in proportion to its segments. A subpath with a number of 1e15 or more, or one
  that is not finite, after transforms is left out with one warning, since OCCT cannot build curves
  that far out; any other failure in the call comes back as an `InputError` and its exception is
  released.
- **A subpath is closed** when it has a close command or ends within `tolerance` of its start (the
  end is then snapped onto the start, unless it is an arc), and it reaches the kernel as closed
  either way, so the kernel keeps its exact edges instead of joining them into one B-spline as it
  does an open subpath. Faces are decided per subpath: in a filled element the closed subpaths become
  faces and the open ones stay wires beside them in one compound.
- **Faces follow the fill rule**, not "the largest wire is the outside": an element may hold several
  disjoint regions, holes, and solids inside holes, and SVG does not constrain winding. The face
  builder samples every closed subpath into a polygon in TypeScript, with the polygon arithmetic in
  base's `packages/dev/base/lib/api/services/helpers/geometry/polygon-nesting.ts` (exact points on lines, Beziers
  and arcs, placed as the path builder places them; when the kernel dropped a degenerate subpath and
  the wires no longer line up with the subpaths, it samples the wires instead). Each polygon gets a
  point guaranteed to be inside it: the middle of the widest span of a few horizontal scanlines,
  which holds for a U or a C where the centroid falls outside. One loop holds another when it has the
  larger area, its box holds the other's box and its polygon holds the other's interior point; two
  of the same area that hold each other's interior points lie on one another, and the later is
  nested in the earlier, so the fill rules decide them (opposite windings under nonzero, or any two
  under even-odd, paint nothing) instead of two coincident faces; pairs
  are found by sweeping the boxes sorted by their left edge, so thousands of side-by-side subpaths
  cost close to nothing and no kernel classifier runs at all. The fill of each loop's inside follows
  from its ancestors (`evenodd` by the depth's parity, `nonzero` by the summed winding of the
  original orientations); a loop is a boundary only where the fill changes across it, so in nonzero a
  hole under two filled levels is cut from the outermost one and the filled loops between are passed
  over. Each filled boundary becomes a face with the unfilled boundaries directly inside it as holes,
  turned so OCCT cuts them. A face that is not valid, usually an outline that crosses itself, is not
  returned: its wires are, with a warning (the kernel's `MakeFaceFromWires` checks a face with holes
  itself; a face of one outline is checked after it is made). Checking a face costs more than its
  size, so the nesting, the sampling and the checking of every face of one import share one work
  limit, and a region with too many holes or edges is returned as its wires, each with a warning
  (see "Size limits"). Subpaths that cross one another are warned about rather
  than resolved into a planar arrangement, and a closed subpath enclosing no area stays a wire with a
  warning.
- **Placement**: the drawing is built in the XY plane, turned onto the XZ ground plane like the other
  on-ground primitives, anchored by its combined bounding box according to `alignment` (or, with
  `keepOrigin`, by the origin of the imported coordinates), then oriented to `direction` and moved to
  `center`. These steps move the compound of all the elements at once, so their number does not grow
  with the drawing; `loadSVGStructured` reads each element's placed shape back from it in order.
  `direction`, `center`, `scale`, `tolerance`, the enums and the SVG text itself are checked before
  anything is built.

### Size limits

Reading a drawing costs work in proportion to its file, and every place where one file could ask
for much more has a limit, counted in the unit of its real cost, one per call (base's `WorkBudget`:
a floor, a share per character of the file, a ceiling). None is fresh per element, layer or height,
so `<use>` and block inserts multiply nothing. Past a limit the reader keeps what it has built and
says in a warning what it left out; `loadSVG` and `loadDxf` return only shapes, so their structured
twins carry the warnings. Base's SVG and DXF readers have their own limits (`base/ARCHITECTURE.md`, "Size limits").

| Limit | Counted in | Size | Past it |
|---|---|---|---|
| SVG elements built (`services/svg.ts`) | elements | 20,000 | the rest left out |
| SVG outline points (`services/svg.ts`) | points sampled from closed subpaths of filled elements | min(2,000,000, max(250,000, 4 x the file's characters)) | that element and later filled ones as wires |
| SVG coordinates (`path-builder.ts`) | each number of a placed subpath | finite and below 1e15 | that subpath left out |
| Face work (`faceWorkBudgetFor`), SVG and DXF | steps of about 4 ns, charged before each kernel call from measured costs | min(1.5e9, max(2.5e8, 60,000 x the file's characters)) | the element or height in hand and the rest as wires |
| Holes and edges per face | holes, edges | 2,000 holes, 12,000 edges | that region as wires |
| DXF kernel edges (`kernelEdgeBudgetFor`) | edges, a spline 1 + poles / 8, fit points 1 + points / 8 (closed: 1 + points^2 / 1250) | min(200,000, max(60,000, 0.1 x the file's characters)) | that segment and the rest left out |
| DXF fit points | points per spline | 10,000 (closed: 5,000) | that spline left out |
| Warnings | lines per kind | 8 for DXF layers left out, 5 for unsupported SVG elements | the rest counted in one line |

## Design documents

- `design.build` refuses a document `validate` faults, and the builders rely on it: they do not
  check again that no component is moved by two joints, and they recurse into sub-assemblies because
  `validate` refuses an assembly that contains itself. Code that builds a document runs `validate`
  first.
- Ids that become part of a face's name - a sketch command's, a hole position's - match
  `[A-Za-z_][A-Za-z0-9_-]*`: never a bare number, and never the `.`, `:`, `@` or `#` the name grammar
  splits on.
- An operation's history twin returns its histories in input order: `shape` first, then `shapes`.
- A shell tries arc joins, then intersection joins, because neither is right everywhere: a filleted
  block opened at its top is valid only with intersection joins, one opened at its bottom only with
  arc joins.
- `toTypeScript` replaces control characters and line separators with spaces in any document text it
  writes into a `//` comment: a line break would end the comment and run the rest as code. It
  parenthesises the operand of a unary `-` or `!` unless that is an atom or another sign, because
  TypeScript refuses a sign directly before `**`.
- **A part that comes with its history** (`fromStructure`) never loses its shape: what could not be kept stays as a plain
  import, and the report says what was kept and why the rest was not. Parameters are declared in the documents that read
  them, and a value several documents read is the top document's, handed down.
- **A history may make several bodies** (a step's `body`): a tool has steps, shapes and picks of its own until a `boolean`
  uses it up. A step that cannot be kept costs its own body, and those made from what is lost with it.
- A pick of an edge or a face is a number on the given shape, and is named as any other reference on the rebuilt body.

## Where a feature family goes

`OCCTService`'s top-level branches are fixed, because every dotted path is kept in users' scripts. The kernel's
building blocks (`shapes`, `operations`, `booleans` and the rest) stay where they are, and a feature family built
from them goes under a branch named for what people make: `parts` by discipline (`parts.mechanical`),
`fabrication` by process (`fabrication.sheetMetal`) and `patterns` by family (`patterns.voronoi`). A new top-level
branch is the maintainers' decision; `lib/occ-service-branches.test.ts` pins the list.

## Standard parts

- A spur gear's outline is computed in base (`spurGearOutline`, kernel-neutral; public as points through
  `engineering.mechanical.gears.spurGearOutline`) as lines, arcs and cubic Beziers, read here by its deep path, and drawn through the pen in one kernel call. Each involute flank is a run
  of cubics fitted by arc length, split until no sample strays more than a ten-thousandth of the
  module from the true involute; the root fillet touches the radial root below the base circle or
  the involute above it, and shrinks until the two fillets of a gap meet short of its middle.
- The pen commands carry ids `<part>.<index>` (`tip`, `flank`, `root`), unique as the pen needs; a
  role comes from the outline move of the segment's command, never from parsing the id.
- A ring gear's outline is the edge of the space inside the ring, and that space is shaped like a
  spur gear whose teeth are the ring's gaps: the same flank code draws it with the ring's root as
  that shape's tips, which are rounded instead of the gaps, and turned half a pitch so a ring tooth
  lies along the frame's direction. Its tips must stay outside the base circle, where the involute
  starts, which rules out rings of fewer than about 34 teeth at 20 degrees.
- `spurGearWithRoles` takes the side roles from the extrude's history, `start` and `end` from its
  first and last faces, and after the bore is cut keeps each face's role through the boolean's
  history: the faces no gear face became are the bore. `ringGearWithRoles` makes the ring as one
  face, the outer circle with the teeth as its hole, and extrudes it, so the face that is not a
  tooth's is the rim; the face's edges are matched to the teeth's by `IsSame`. Both twins return the
  `axis` frame, the input frame turned by `rotation`. `lib/services/parts/mechanical/gear-pen.ts` is shared
  with the design documents' `gear` loop, so both draw the same outline.
- Fasteners are turned profiles, with a hexagon cut for a socket and intersected with a 30 degree
  chamfer cone for a head or a nut, all in one frame along +Z with the seat at the origin, then
  oriented onto the caller's frame. Their faces are named by where each sits in that frame (its
  surface kind and its box: its height along the axis and how far it reaches from it), which a
  boolean's history would only repeat; `analysis.signatures` would also integrate every face's area
  and centre, a second for a spring's swept coil. The booleans keep their edges, so a screw's
  plain shank and its threaded length stay two faces.
- Threads are cosmetic and modelled at the nominal diameter inside a nut and a tapped hole as well
  as on the screw, so a screw in its nut or hole touches it without sharing volume; `design.clashes`
  leaves that touch out where a joint holds the two together.
- A compression spring is a round tube swept along an interpolated helix with the Frenet trihedron
  (the corrected Frenet and constant normal sweeps break on that path), then cut flat by a cylinder
  as long as the spring. The helix runs three quarters of a coil past each end, so the cutting planes
  cross the wire's side: a plane through the centre of the tube's end cap left the boolean unable to
  cut at most lengths. Closed coils rise by 1.05 of the wire's diameter rather than touching.
- A ball bearing is a compound of separate solids, rings, balls, cage and shields, each named by its
  own rule and offset by the faces before it, since a boolean of them would weld what turns. The
  balls, raceways and cage follow typical proportions of the bearing's section, sized so nothing in
  it overlaps; only the boundary sizes come from the designation. Each ring's flat sides are named
  apart from the rest of it (`innerStart`, `outerEnd`), so a design document's connector can stand
  on one. A ball is no larger than the section leaves room for with its cage pocket
  (`CAGE_POCKET_ROOM`) and the shield gap: the inch R-series sections are narrower than the ISO
  ones, and an open one once had its cage cut through its balls.
- **Standards and units.** Each standard is its own class (`fasteners.iso` and `fasteners.ansi`,
  `machining.iso`, `machining.din` and `machining.ansi`, and so on): it looks its sizes up in base, in
  the `unit` the call names, and hands the numbers to geometry shared by every standard
  (`fastener-shapes.ts`, `machining-shapes.ts`, `parallel-key-shapes.ts`, `retaining-ring-shapes.ts`,
  `ball-bearing-shapes.ts`), so an ANSI screw and an ISO one are the same code on different numbers,
  with the same roles and connectors. Springs, dowel pins and flats take model units and no `unit`;
  a gear's sizes are in model units too, and its `unit` and `keyStandard` only size the keyway in
  its bore. A thread is cut in millimetres and then scaled into the unit (`thread-cutter.ts`), because
  its play and its helix accuracy are absolute millimetre values chosen for the kernel's tolerance; a
  spline takes its pressure angle and root round from the sizes, 30 degrees and DIN's root for
  DIN 5480, the flat root of B92.1 for ANSI.

## Sheet metal

- `fabrication.sheetMetal` is a thin layer over the kernel's sheet functions (`SheetPlate` ...
  `SheetCheck`): one method per function, the shapes passed as the kernel takes them, and one JSON
  settings object built from the DTO's flat fields
  (`lib/services/fabrication/sheet-metal/sheet-settings.ts`). The kernel reads the settings strictly and merges them over the record's own, a whole key at a time, so a field the DTO
  leaves out is left out of the JSON and the sheet's value applies. The relief and the corner relief
  are the exception: a later operation's own width or type is laid over the record's relief object
  here, field by field, since the kernel would replace the whole object.
- **0 reads as left out** for every optional size whose own range starts above 0 (`bendRadius`,
  `reliefWidth`, `gap`, `kerf`, a form's sizes) and for an optional K-factor: a value the kernel would
  refuse, or one no material has, so a caller that fills every number with 0 still builds. A closure's
  `gap` is the one optional size where 0 is meant: it welds the legs.
- The two words the kernel spells the British way (`centred`, `centreline`) are written from the
  enums' `centered` and `centerline`; every other enum value is the kernel's own word.
- **A part is a value.** `SheetPart` is the shape, the record text, the roles of the last operation
  and each region's frame read from the record. Every operation hands the kernel the part's shape and
  record and returns a new part; nothing is kept between calls. The kernel's histories are plain
  typed arrays and are dropped; only the shape is a kernel object.
- **Names.** The kernel names what a feature adds after the feature: regions `F`, `F.2`, ...; bends
  `F.b1`, ...; seams `F`, `F.m1` or `F.s1`; forms `F.<number>`; so a name is free when no id equals it
  or starts with it and a dot. A feature left unnamed (or named with an empty text) takes its
  operation's word and the lowest such free number (`sheet-records.ts`). A join reads both records:
  a feature of the second part whose name has the default form (`plate1`, `flange2`) and is not free
  in the first is renumbered in the second record before the call, its bends and seams following, so
  two parts made with default names join; a name the caller chose is never changed, and a clash of
  chosen names reaches the caller as the kernel's refusal.
- Shapes are checked for being a shape and not deleted; a null shape is handed on, so the kernel
  refuses it naming its function and argument. Every kernel refusal reaches the caller as
  `readKernelException` words it, with the exception type and the kernel function it starts with
  replaced by the method called ("Standard_NullObject: SheetHem: the edge is null" reads
  "fabrication.sheetMetal.hem: the edge is null") and the rest verbatim (`sheet-refusals.ts`, through
  `withKernelRefusals`, so the error stays one read from the kernel), as the rewordings elsewhere in
  the package carry no exception type either; a message that starts with no sheet function, such as
  OCCT's own, passes as it is.
- `SheetCut` and `SheetForm` copy the profile and curve wires they are given before building on
  them, so `cut` and `form` hand the caller's wires over as they are and they stay as they were (the
  lifetime case "cutting a hole through a sheet metal plate" pins it).
- The pickers read the record: a region's inside or outside face is the largest of the faces it
  lists, and the edge pickers choose among that face's edges through `select.edges`, nearest by the
  edge's middle or furthest along a direction, the longest of those lying as far. `endFaceToward`
  chooses among the planar faces beside a region's inside face that the record names for nothing
  (the walls), furthest along a direction by their centers, the largest of those lying as far: a
  flange's ends so picked are its role `legEnds`, which only the part the flange returned still
  holds, since a part's `roles` are its last operation's. A role lists its faces in ascending order,
  which says nothing of where they lie.
- `create` (`create.ts`) makes the list items the operations take, a bend table row and a flange
  segment, as plain data with the DTO's defaults filled in, the way `sketch.commands` makes pen
  commands; no kernel call.
- **Looks and bend lines read the record, never guess from geometry.** Each bend lists its faces by
  layer (`inner` the concave, `outer` the convex, `ends` through the thickness), its axis, its span
  along the axis and its radii; regions and formed regions list their `inside` and `outside` faces,
  forms their faces, all numbered as `getFaces` numbers them. A bend that turns `up` has its inside
  layer on `inner`, one that turns `down` on `outer` (`sheet-looks.ts`). `colorByKind` groups the
  faces as forms, then bends, then formed regions, then regions, the rest being the walls, and colors
  the edges `select.edges.between` finds from the bends' layers to the regions' faces (in the edge
  color by default, a tint for bends `#9fb8d6` and formed regions `#c6d2e0` over white regions being
  what tells them apart in a light look); it returns the
  part with an `appearance` under a new handle of the same shape, so a worker never caches one handle
  twice, and the next operation drops the appearance, since it numbers the faces anew. `bendLines`
  draws one straight wire per tangent line or center line, from the extreme ends, along the record's
  axis, of the edges between the bend and a region, or of each layer face's iso curve at half its U
  range (U runs round the bend on the kernel's cylinders and cones), so a bend that gussets split
  still gives one line across its whole width.

## Voronoi cells

- `patterns.voronoi` is a thin layer over the kernel's Voronoi functions: the cells (`VoronoiCells2d`,
  `VoronoiCells3d`), the dual (`VoronoiDelaunay2d`), the openings (`VoronoiPerforate`,
  `VoronoiFrames3d`, `VoronoiFoam`), the beams (`VoronoiBeams2d`, `VoronoiBeams3d`), the compsolid
  (`VoronoiCompSolid`), the seeds (`VoronoiSeeds2d`, `VoronoiSeeds3d`) and the field
  (`VoronoiField`). Each takes the domain shape, the seeds and weights as flat numbers (the per-cell
  factors or sizes too, where they apply) and one JSON settings object, and returns the shape with a
  JSON record; the field returns its numbers alone. The settings are written from the DTO's flat
  fields, every one stated, defaults included, an optional one only when it is set
  (`voronoi-settings.ts`); the kernel reads them strictly, so each call sends only the keys its
  settings know. Every settings object is written by `settingsJson` (`services/base/kernel-settings.ts`),
  which refuses a number that is not finite as an `InputError` naming its place (`affectors[1].radius`):
  JSON writes NaN and the infinities as null, which the kernel reads as a setting left out, so the
  call would otherwise run on the default.
- **One rule sizes every opening** (perforations, frames, foam): `shrink` `scale` (0.8 unless set)
  or `inset`. The one `scale` setting lies from 0.001 to 0.999, refused otherwise; a per-cell value
  may be anything from 0 to 1, 0.001 or less keeping the piece closed and 0.999 or more opening it
  at 0.999; an inset is at least the face's or the solid's tolerance. The kernel holds the rule; the DTOs state
  it and default the inset to 0.1, so switching to `inset` never starts from a refused value. The
  frames' `wall` and the foam's `windows` follow it with one value for every cell: a wall's share of
  its cell (`thickness`) and a window's scale (`windowScale`) lie from 0.001 to 0.999, a wall's or a
  window's inset is a distance defaulting to 0.1, and `sizes` keep sizing the windows of the frames and
  the voids of the foam.
- **Frames and foam each have two forms.** `frames3d` with `wall` `none` frames each face flat; with
  `scale` or `inset` each cell is one hollow solid inside itself, its windows tunnels to its inside,
  so neighbours touch face to face and the compound holds one solid a cell (`walls` then says whether
  the faces on the domain's boundary get windows), and the radius must be 0. `foam` with `windows`
  `none` seals every void; with `scale` or `inset` each face two voided cells share gets a window,
  the voids joined through them, so the foam is open-cell and the seeds go through the pairing
  distance as the frames' do. Either way the foam is still one solid, and the record gains each
  cell's `windows` and the totals `windows` and `wallWindows`; a walled frame's piece gives `hollow`,
  `windows` and `closedWindows` in place of a flat frame's window.
- **Grading goes through one field.** `affector` only assembles a plain descriptor (the shape, its
  radius, strength, falloff and mode), as `assembly.manager.createPart` assembles a part, so a caller
  can collect affectors into a list; `field` reads the descriptors' combined influence
  at points, and the seed methods grade Poisson spacing with them. The shapes go to the kernel as a
  list beside the settings, one entry each, `auto` sent as no mode. A descriptor crosses the worker
  boundary whole: the worker resolves a shape reference at any depth of its inputs. A caller grades
  any output by reading the field at the seeds and passing the values as `sizes`, weights or
  factors; no output knows about affectors.
- What TypeScript checks is only what the kernel cannot say well: a missing or deleted shape, a face
  that is not a face (the bindings would refuse the wrong class with no name), seeds that are not
  points of three numbers (flattened, a seed of two would shift every seed after it), and weights and
  factors that are not lists of numbers. Everything else - a face that is not planar, a seed outside,
  seeds too close, a weight or factor list of the wrong length, a factor or setting out of range, a
  word outside a setting's list - is the kernel's refusal, renamed for the method called as
  `sheetMetal` renames its own ("Standard_DomainError: VoronoiCells2d: seed 3 lies outside the
  face" reads "patterns.voronoi.cells2d: seed 3 lies outside the face", `voronoi-refusals.ts`).
  The kernel's settings reader says only that a setting "is not a number in its allowed range";
  when the value given lies outside the bounds its DTO declares, the renamed refusal names that
  range from the generated registry, in base's words ("patterns.voronoi.perforate: scale must be
  from 0.001 to 0.999", `services/base/allowed-ranges.ts`), and keeps the kernel's words otherwise.
- The cells, the dual, the perforations, the frames, the beams and the foam each have a `WithReport`
  twin that parses the record into `Models.OCCT` types: per seed its state, measure, placement,
  centroid and pieces, per piece its seeds and walls, and the number of booleans, with what each
  output adds (a hole's or void's fate and size, a frame's window or a hollow cell's windows, the
  beams' graph of nodes, struts and radii, the foam's skin and windows). The measure is `area` in the plane and `volume` in space, so each
  report is typed apart. The plain method drops the record; the compsolid has no twin, its record
  being the cells' own. The compound is cast to a compound, a perforation's shape to a face, the
  foam's to a solid and the compsolid's to a compsolid, the uncast handle released; the seeds come
  back as points read from the record, their compound of vertices released.
- Every domain comes back unchanged, cut or not, which the lifetime cases hold. The report says how
  each built cell met it: `placement` is `inside`, `crossing` or `outside`, and `booleans` counts the
  crossing cells cut to its boundary by a boolean, 0 when every cell was cut exactly.

## Reaction-diffusion and growth patterns

- `patterns.reactionDiffusion` (`field`, `contours`, `regions`, `perforate`) and
  `patterns.differentialGrowth` (`curve`) are thin layers over the kernel's `ReactionDiffusion*`
  and `DifferentialGrowthCurve` functions, built as `patterns.voronoi` is: each takes one planar
  face, the affector shapes as a list and one JSON settings object, and returns a shape with a JSON
  record, which the plain method drops and the `WithReport` twin parses. The field returns its
  values, which grid points lie inside the face, and the record.
- The settings are sent sparsely, because the kernel refuses a setting it would not read: the feed
  and kill rates only with the `custom` preset, the grade preset, its affectors and how they combine
  only when affectors are given (its rates only with a `custom` grade), a growth's `from`, `to` and
  `combine` only with affectors, and `level`, `length` and `startRadius` only when set
  (`reaction-diffusion-settings.ts`, `differential-growth-settings.ts`, through `settingsJson`).
- The three pattern families share what is not their own: the affectors `patterns.fields.affector`
  makes and the entries written for them (`patterns/pattern-settings.ts`), the checks of a face and
  of affectors (`pattern-inputs.ts`), the casts of a result (`pattern-outputs.ts`) and their types
  (`pattern-types.ts`). Refusals are renamed for the method called over each family's kernel names
  (`bindingsOfFamily` and `refusalNamingWithRange` in `services/base/kernel-refusals.ts`, which sheet
  metal, the planar thickening and the NURBS faces use too), naming a setting's range from its DTO.

## Recipes

- `recipes.build` hands the whole recipe to the kernel's `BuildRecipes` in one call: the steps and
  the roots' placements as JSON, the buffers as they are, the tags left out. One call per step from
  TypeScript cost 0.1 to 0.5 ms each, and a triangle mesh built face by face about 0.2 ms per
  triangle; inside the kernel the steps of one depth also build in parallel on the multithreaded
  kernel. A kernel without `BuildRecipes` is refused with a message, since nothing else builds a
  recipe here.
- The kernel reports each root as built or failed, naming the step that failed first in its chain
  and the reason. The package turns the first failed root into `occt.recipe.failed`, or an empty
  compound in its place when asked.
- A step whose `op` the kernel does not know fails the roots resting on it with "'<op>' is not a step
  this kernel builds; a newer kernel does", and the other roots build: a recipe written for a newer
  kernel loses only what it needs the newer kernel for. `checkRecipe` in `base` decides whether such a
  recipe reaches the kernel through `build` at all.
- An opening of a voids step that cannot be built is left uncut: the host is cut by the openings that
  were, and the kernel lists the left-out openings under the root's `uncut`. Without
  `emptyWhenFailed` the package treats such a root as failed, naming the opening and its reason, so a
  strict build still stops; with it the root comes back with the hole missing.
- A revolution is `BRepPrimAPI_MakeRevol` of the profile face, a whole turn being OCCT's closed
  revolution. A loft places a copy of its profile by each frame and joins the sections with a ruled
  `BRepOffsetAPI_ThruSections`, corner to corner (OCCT's compatibility check off when the sections have
  as many edges, since it would untwist what the frames twist), each hole lofted alike and cut out; a
  circle stays a circle in every section, so a loft of circles gives a cylinder or a cone. A union is
  one fuse, an intersection one common after another.
- A triangle mesh keeps its triangles by default: a shell holding one face with no surface, only its
  triangulation, which draws, bounds, measures and writes to STEP as AP242 tessellated geometry. A mesh
  turned into a faceted solid instead (`facetedMeshes`, or wherever a cut, a union or an intersection
  needs it, since a boolean cannot use a face without a surface) costs a B-rep face per plane, a few microseconds per triangle,
  and its validity depends on the mesh: exported meshes carry cracks and slivers. On a large exported
  building model of about three million mesh triangles, Manifold builds in 7 s, the kept triangles
  in 12 s and the faceted solids in 41 s, a few dozen of which fail OCCT's validity check.
- `maxTriangles` bounds the faceted build only: one mesh of millions (a scanned or vegetation
  stand-in) would otherwise hold up every other root. An infinite limit is passed as the largest whole
  number the kernel takes.
- A placement that only moves and turns shares its step's geometry, placing it by the shape's location
  rather than copying it, and a step's shape is let go once its last user is built: a building model
  places one mesh many times, through a mapped item and then the element's placement, and copying at
  both held three solids of every mesh. One chunk of furniture needed more than the 2 GB of the 32-bit
  kernel that way. A mirror or a scale still copies, since a location carries neither.
- A compound keeps its parts apart, so their volumes add: a door whose leaf and frame overlap measures
  the overlap twice, where Manifold's executor unions a compound and counts it once. Part by part the
  two agree.
- `booleans` refuses a shape holding a face without a surface (`occt.boolean.tessellated`): OCCT's
  boolean dereferences the missing surface and crashes the kernel.
- `recipes.buildDocument` builds parts, not placed roots. A placement in a document moves and turns
  only, so a root whose matrix does is an instance of its step's part, and a step placed by many
  such roots (a door type) is one part; a root that mirrors or scales is built in place as a part of
  its own. The plan looks through transforms that only move and turn (a mapped item) to the step
  under them and folds them into the root's matrix: the kernel would place that step by a location,
  and XCAF stores a located part as a reference to the same shape unlocated, a label without a name,
  which STEP then names after the translator. A recipe in a unit STEP cannot state (feet, say) is scaled to millimetres, which makes
  every root such a part. Instance properties are not written to STEP, so the tags become
  properties of a product assembly per group, which holds the instances.
- The recipe's groups become assemblies above the products, each in the assembly of its parent group
  and the top-level ones in the document's top assembly, with the group's tags as properties; a
  product sits in the assembly of its first root's group. A group none of whose products was built is
  left out, so a document of a few elements carries only the structure around them, and a group
  without a name is called `Group <n>`.

## Tests

`vitest.config.ts` runs a process per file because the kernel holds global state, and raises the
timeouts (30 s a test, 60 s a hook) because building through the real kernel is slower than a unit
test, and the first load of the wasm slower still.

Every test runs with the kernel ledger (`lib/__test__/kernel-ledger.setup.ts`): each kernel a test
creates is watched, and every outermost call through the service tree is checked for kernel objects
it made and left alive, outside its answer and the design builder's own caches. The root
`check:kernel-ledger` reads what the run recorded (`scripts/README.md`), and only a report a file's
whole run wrote: a run filtered by `-t`, by line or by `.only`, and a file that stopped before its last
test, leave a partial report that fails the gate. Measured over the whole suite,
it adds no time a run can tell apart from noise. `kernel-lifetimes.test.ts` names the cases one at a time, a success and a
refusal for each leak found, through `ledgerRun`, which nests under the suite-wide ledger.

The same harness holds every case to "nothing consumes what it was given". Every kernel object the
arrangement left alive is read before and after the call (`lib/__test__/input-contents.ts`): a shape by
its BREP text without triangulations, so curves, pcurves, tolerances, sub-shapes, placement and the
orientable, closed, infinite and convex flags all count, while the free, modified and checked flags,
which OCCT sets on any shape another one is built from, do not, and neither does a mesh, which meshing
stores on the faces by design and replaces rather than grows; a curve or surface by its values at fixed
parameters, a point or frame by its coordinates. The call itself goes through a watching proxy
(`call-watch.ts`) that snapshots its arguments, plain arrays, objects and bytes included, before and
after. A case that changes its input on purpose says so and why in its own `changesItsInput`, and still
has to change it. A refusal counts only as an `InputError`, a `KernelOperationError` or an Error read
from a C++ exception (`readKernelException` marks those, `kernel-exception-reads.ts`, without changing
them); a `TypeError`, a `BindingError` or an unmarked Error fails, and so does a trap anywhere along the
cause chain. A case whose name says why it is refused states the refusal it expects in `refusedBy`, by
property, code or message part, so one refused for another reason fails. The checks found that joining
edges into a wire gave a caller's edge drawn from a 2D curve on a surface a 3D curve it did not have;
`combineEdgesAndWiresIntoAWire` now builds the missing 3D curves on a BREP copy of the wire, only when an
edge lacks one, which leaves every other wire sharing the caller's edges as before.

The ledger sees kernel objects, not the C++ memory behind them; `kernel-heap.test.ts`,
`kernel-exceptions.test.ts` and `npm run heap` (`CLAUDE.md`) read the heap itself, the probe calling a
case a leak when its heap grows by more than 8 bytes a call on average over three windows. They found
that OCCT's sweeps put the result's pcurves on the edges of the profile they were given, so a profile lofted,
revolved or extruded again and again kept every earlier result's surfaces alive. `operationsService.loft`,
`loftAdvanced`, `revolve` and `extrude` therefore build on a structural copy (`BRepBuilderAPI_Copy_Shape`
without geometry) and hand that copy to the history readers, whose index lists come out the same; a
result no longer shares edges with the caller's profile. The sections of a loft are copied together in
one compound, so a section given twice, or two sections sharing an edge, stay shared in the copy as they
were. A copy stores the plane pcurves OCCT otherwise computes on the fly, so the rim of an extruded face
now carries a pcurve on its own cap: `shapes.face.fillPatch` takes that cap as the support of a tangent
rim edge given none, where it refused an edge on no face before.
