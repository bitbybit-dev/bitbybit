# Architecture - `@bitbybit-dev/core`

Why the engine-agnostic layer is built the way it is, where the code does not say so itself. The
rules that bite most often are in `CLAUDE.md` beside this file and are not repeated here.

## Draw dispatch

`DrawCore.drawableKinds()` is the one ordered table every renderer walks to decide what it was
handed. It is a single list rather than a chain written out in each renderer, because those copies
had drifted. The order answers what the checks cannot answer alone:

- `line` comes before `points`. `Base.Segment3` is `[Point3, Point3]`, so a two-element list of
  points is also a segment, and the order is what makes it draw as one.
- `jscadPath` comes before `polyline`. A JSCAD path carries `points` as a polyline does;
  `detectPolyline` now rules paths out itself, and the order still states it.

`manifoldMesh` and `manifoldMeshes` are the mesh a Manifold worker sends (`numProp`, a `Float32Array`
of vertex properties and a `Uint32Array` of triangles), told apart by those typed arrays: a mesh from
`manifoldToMesh` or `recipes.surfaceMeshes` draws without another worker call.

Each entry has a `phase`: a kernel shape has to cross to a worker and back, so it resolves only from
the asynchronous call. `resolveDrawableKind` looks the handler up before it runs the check, so a
renderer never asks about a kind it registered no handler for - a renderer without a node concept
simply leaves the node entries out of its handler map. A handler that needs the narrowed entity runs
its check again rather than casting; re-running a check is cheaper than a cast that could be wrong.

## Documents and their annotations

An assembly document drawn whole (`occtDocument`, the reference the worker gives a document handle,
`{ type: "occ-document" }`, which no other kernel object carries) is meshed by the worker's
`docToMesh` with `adjustYtoZ` false and the options' `adjustZtoY` (true by default, as
`occt.io.loadSTEPorIGES` turns the shapes it reads), so its parts stand Y-up, or in the document's
own axes, and wear its colours through the mesh's colour groups, and is drawn as any decomposed mesh
is. Its options are each renderer's `DrawOcctDocumentOptions` (`draw.optionsOcctDocument`): the
shape's meshing and colours with the document's own settings beside them, so a plain shape's
`DrawOcctShapeOptions` carries nothing that means nothing for it; a hatched section likewise takes
`DrawHatchedSectionOptions`. With `drawAnnotations` the renderer also asks
the worker for `assembly.query.getDocumentAnnotations` with the same `adjustZtoY`, at the options'
`precision` (`documentMeshInputs` and `documentAnnotationsInputs` are the one place each is asked
for), and draws them inside the document's node: both are turned by the kernel alike, so they line
up without a transform.

What a renderer draws of annotations is worked out here, once: `annotationsInView` keeps the
annotations a named saved view shows (and refuses a name no view bears, naming the views there
are), and `annotationsDrawingOf` turns them into polylines and, for filled letters, one triangle
buffer through base's `filledLoopTriangles` under the even-odd rule; with `annotationsFilled` false
the letters' loops join the polylines, closed. Both run before anything is drawn, so a refusal
leaves nothing in the scene. The renderers draw the lines as their edges are drawn (width and all),
and the letters unlit, two-sided and depth-tested, so the model hides what stands behind it as a
PMI viewer does; annotations cast no shadow. The saved views stay data: `views` carries each
view's eye, direction and up for a script that wants to point its camera.

## Hatched sections

What `occt.operations.hatchedSectionByFrame` returns (`hatchedSection`, detected by its `frame` and
its `shapes` of `caps` each carrying a `hatch`) is drawn from its data alone, with no call to the
worker: `hatchedSectionDrawingOf` hands every cap's hatch and the section's frame to
`hatchesDrawingOf`, which reads each hatch through base's drawing model, fills its outlines under the
even-odd rule (`filledLoopTriangles`), clips its pattern with `clippedHatchLinesOf` and places all of
it with the frame's axes. Pattern hatches fill `faces`, solid ones `ink`. The fills are lifted a
thousandth of the hatches' size along the normal, toward the side the cut took away, and the lines
and outlines twice that, so they show over the cut faces of the shapes drawn beside them and the
lines over their fill, in every renderer, without a depth bias of each engine's own. The renderers
draw the faces in `faceColour` with `drawFaces`, the outlines as edges with `drawEdges`, and the
lines and ink in `hatchColour`, the lines `hatchWidth` wide in the unit of `edgeWidth`; fills are
unlit and two-sided, and nothing of a section casts a shadow. `hatchesDrawingOf` takes any hatches
in any frame, which is how a drawing's hatches read from a DXF can be drawn the same way.

## Sheet metal parts in their looks

A sheet metal part (`detectSheetPart`: a shape with its appearance that carries its `roles` and its
`record` text) is drawn as any shape with roles is, unless its options are sheet options
(`isSheetDrawOptions`: they give any of `SHEET_OPTION_KEYS`, as each renderer's
`draw.optionsOcctSheet` makes them). The decision rests on the options because the entity alone
cannot make it: the same part drawn with OCCT shape options, or none, must draw as before, so it
lives in the renderers' shape-with-appearance handler rather than in `drawableKinds()`.
`sheetDrawOptionsOf` lays the sheet options over the renderer's shape options for the call (in
BabylonJS those take the scene's drawing defaults first), and the renderer's `drawSheetPart` asks the
worker for `occt.fabrication.sheetMetal.colorByKind` with the colors in its own words (`sheetLooksInputsOf`) and,
only with `drawBendLines`, for `occt.fabrication.sheetMetal.bendLines` (`sheetLinesInputsOf`), both at once. It
checks both answers where they arrive (`isShapeWithAppearance`, `isShapeReferences`), draws the part
with the appearance it was handed, and draws the bend lines as edges alone in their color and width
(`sheetLinesDrawOptionsOf`) as a child of the part's node, so one drawn entity holds both and hiding or
replacing it takes both. A list holding sheet metal parts is drawn the same way by `drawSheetParts`:
every part's `colorByKind` (and `bendLines`) is asked for at once, `lookedShapesOf` puts each answer
in its part's place, and the whole list is drawn as one list of shapes with their appearance, one
meshing call and one node, its bend lines a child of that node. A list may mix sheet metal parts with
plain kernel shapes (the `occtMixedShapes` kind, any list of both shape references and shapes with an
appearance, each reference drawn as a shape without one, `asShapesWithAppearance`); under sheet
options its other shapes take the region color as their face color and the sheet's edges
(`sheetPlainOptionsOf`), so nothing in it takes the shape options' default red. A single shape that is
not a sheet metal part reads sheet options as shape options, as any options of the wrong kind are.

## JSCAD paths

A JSCAD `Path2` is drawn as a polyline through `pathToPolylinePoints`, which corrects three things a
plain read of `points` gets wrong:

- It supplies z = 0. The points are `[x, y]` pairs; read as three-element points, each takes the
  next point's x as its z and the whole line skews.
- It closes a closed path explicitly. The segment back to the start is implied by `isClosed`, not by
  a repeated point.
- It applies `transforms`. JSCAD accumulates a translate or rotate into `transforms` and leaves
  `points` untouched until something asks for them, so a moved path still carries the coordinates it
  was built at; reading `points` directly draws it at its original pose while the solid built from
  the same path draws where it was moved. The matrix is column-major and the path is flat, so only
  the four terms that touch x and y are used.

Each renderer's `handleJscadPath` resolves this before handing the points to its polyline handler, so
a path gets the options, metadata and update handling every polyline gets.

## Frames

A frame or a list of frames is drawn as one set of lines in one draw call, however long the list is
(`frameMarkerLines`). Whether the entity is one frame or a list is read from the entity, so a drawing
can be redrawn with either. A frame whose axes cannot be squared draws nothing; when no frame of the
list can be squared nothing is drawn, and an updatable drawing that was handed back is removed.

### Mechanisms and collision reports

A pose of a mechanism is drawn as the lines of its links, the axes of its joints with a sign for how each one moves, and
a red mark on every joint a limit holds back. A new pose moves what is drawn rather than drawing it again. `MechanismDrawings`
does this for every renderer, which only draws, fastens, places and removes (`MechanismScene`). A camera or a label an
application fastens to the drawing stays there.

- **A link that has a shape is drawn with it in place of its line.** Until its file is loaded the link stays a line, and it
  does so too when the file cannot be loaded or read, with the reason in the console: a robot without its body still moves
  right, and a scene must not break over a file that went away. An add-on that cannot be loaded is left out.
- **A robot looks the same in every renderer.** Parts, names, triangles, normals and plain materials of a file are read, and
  what else it holds is left out in all of them.
- **A body that cannot be made is refused with nothing left behind,** and an earlier drawing stays as it was.
- **A collision report is drawn apart from the mechanisms,** so neither has to know of the other: the warned bodies in the
  color of the warning, the lines in which they cross or the shortest way between them, and a label for each place. A
  report drawn again goes into the drawing it was drawn in before, and keeps its look when none is given.
- **Widths of lines differ by engine.** Babylon.js measures them in the model, three.js in pixels, and PlayCanvas draws every
  line one pixel wide, so each package has its own `MECHANISM_LINE_WIDTHS`.
- **`moveWithLink` fastens anything already drawn to a link.** It works in the space of the object's parent, so a robot and
  everything on it can be moved as one. The handles and the labels of a collision do not follow: put a live mechanism
  elsewhere by moving the mechanism and not its drawing.

## Tags on the page

A tag is an element of the page, and only the app knows its camera, so `bitbybit.tag.placeTags` takes a function that says
where a point is seen and does the rest for every app alike: the words, the look, the plate, the size by the distance and
hiding what is out of sight.

## Material caches

Each renderer shares its face materials through a `MaterialCache` under `getMaterialKey` - colour, alpha
rounded to `CACHE_CONFIG.ALPHA_PRECISION` places so float noise cannot split a key, z offset and the
unlit flag - with a separate cache for the unlit material type where the engine has one. A look's
colour text is `lookMaterialKeyOf` and a decal's `decalMaterialKeyOf`: what the material is made of,
and not where its images lie, which is in the texture coordinates.

A cache holds at most `CACHE_CONFIG.MAX_MATERIALS`, and at most `CACHE_CONFIG.MAX_DATA_LINK_MATERIALS`
whose images are data links. Past a limit it frees the oldest inserted material, or the data-link one
asked for longest ago, but **never one a surface in the scene wears**: a design rebuild keeps the parts
that did not change without asking for their materials again, and a drawn shape is the caller's until
the caller removes it, so what is still worn cannot be told from what was asked for. The renderer tells
the cache which materials are worn (`MaterialEngine.worn`, read from its scene) and how one is freed.
While more are worn than a limit allows, the cache holds more. It looks once per drawing, in a
microtask, so a drawing has to put a material on its surface before it awaits anything.

## Surface analysis

`withSurfaceAnalysisRange` fills a missing `analysisMin` or `analysisMax` from every mesh of a list,
so the meshes of one draw call share one colour scale. `surfaceAnalysisColors` maps each value onto a
blue-cyan-green-yellow-red ramp and writes the result as vertex colours in linear light, the space the
engines' shaders read vertex colours in; a NaN value, and every vertex of a face without values,
keeps the fallback colour. Each renderer draws analysed faces with its OCCT face material in white,
so the vertex colours show unchanged.

Every renderer remembers, per drawn result, the range its analysis colours ran over: each draw of
shapes, shapes with their appearance, kernel meshes or a design build ends with
`keepSurfaceAnalysisRange`, and `surfaceAnalysisRangeOf(drawn)` gives the range back for a legend.
The memory is a `WeakMap` on the drawer, so it goes with the drawn object; a result drawn again
without an analysis forgets it.

## Shared constants

`constants.ts` holds the draw defaults the three renderers share: material values per geometry kind,
geometry and colour defaults, cache limits. A number more than one renderer needs belongs there, so
the renderers cannot drift apart; each renderer's own `constants.ts` re-exports it and adds only
engine-specific values.

## Inputs

`inputs/index.ts` re-exports the base and kernel input namespaces by name and leaves `Base` out:
core's own `Base` (`base-inputs.ts`) re-exports the base package's types and adds core's - the colour
map strategy and the Verb types - and a second `Base` would collide. The renderers do the same one
level up, over core. `inputs/inputs.ts` only re-exports `index.ts`; it exists so older deep imports
keep resolving.

In the Verb fragments under `inputs/verb/`, a blank line separates the imports from the body, and the
assembler drops the imports. `namespace.ts` holds only the JSDoc that `scripts/gen-inputs.mjs` places
above `export namespace Verb`, so that block is public documentation even though nothing follows it
in the fragment.

## Workers

`worker-utils.ts` starts each CDN worker from a small blob script. The JSCAD and Manifold workers are
classic scripts, loaded with `importScripts`. The OCCT workers are ES modules, loaded with a static
`import` rather than `import()`, so the module and its message handlers are registered before the
`initialise` message is posted.

## IFC built with OCCT

`ifc` is the IFC worker's API with `geometry` replaced by `IFCWGeometry`, as `occt` is the OCCT
worker's with `io` replaced. Its `toShapes`, `toDocument` and `toStep` join two workers, which only
this layer knows together: the IFC worker describes the model as a recipe, and the recipe crosses the
main thread to the OCCT worker's `recipes.build` or `recipes.buildDocument`. The main thread only
forwards it; the IFC packages stay free of OCCT types, and the OCCT worker gains nothing for IFC.
`toStep` deletes the document it builds whether the export succeeds or not, since the caller never
sees it. `groupByClass` reaches the IFC worker's recipe rather than the OCCT build, since the IFC
package decides the groups and the document only nests what the recipe groups.

## Recipe meshes

`manifold.recipes.meshes` gives a recipe as meshes and placements: each step several roots place,
through transforms that only turn and move, meshed once, and every root a mesh, a matrix and its tag.
`recipeDrawPlanOf` (`draw-recipe.ts`) turns that into what a renderer uploads, so a building of a
hundred thousand elements is a few draw calls rather than a hundred thousand:

- **Elements.** Roots sharing the value of the element tag (`globalId` by default) are one element,
  so an IFC element of several styles shows, hides, colours and picks as one. Each element lists its
  parts: a run of a merged batch, or one instance of a group.
- **Instance groups.** A mesh placed by at least `minInstances` rigid matrices with one alpha is one
  group: the mesh once, and a matrix, a colour and an element per instance, the matrices relative to
  the group's centre.
- **Merged batches.** Every other placement is copied into a batch, its positions placed and
  measured from the batch's centre so that single precision stays exact far from the origin, its
  normals turned by the inverse transpose (a mirror reverses its triangles), its colour written per
  vertex. Batches split by whether they let light through and at `maxBatchVertices`. Each placement
  is one run of triangles and one of vertices, both contiguous, and `recipeDrawElementAt` finds a
  triangle's element by a binary search over the runs.
- **Colours are linear** (`srgbToLinear` on a tag's `rgba`), as every renderer reads vertex and
  instance colours, and `reverseWinding` writes the triangles in the order a renderer that reverses
  kernel meshes expects, so a state change writes the run's indices as they are.

Element state is the runs, not a shader: `recipeDrawRangeIndices` gives a hidden run triangles of
no area at its first vertex and a shown one its planned indices, and `recipeDrawRangeColors` a run's
vertices in one colour. A change costs the element's own vertices, works with each engine's stock
material, and leaves CPU picking right, since the engines pick on the CPU copy of the indices. This
is how xeokit's batching layers keep per-object colours and flags; a state texture would need a
shader patch in each of three engines. `detectRecipeMeshes` checks what arrives (every mesh index
in range or -1, sixteen finite numbers, a tag object, an integer group), because the planner trusts
it from there on.

## Live values in a scene

The live values themselves are base's (`lib/api/live` there). `lib/api/live` here is what a scene does with them, and
`context.live` is the one place that holds it, so a run of a script ends with one call, `context.clearRenderLoop()`.

- **The frame loop is used only while there is something to do.** A page that slept does not jump when it wakes.
- **A live value keeps one object in the scene,** with what is drawn now under it. What can be changed in place is, and
  otherwise the last drawing stays in sight until the next is there.
- **A list may change.** When an item, or how many there are, changes, `LiveScene.overLists` does the work again. An app
  that runs scripts step by step calls it, so that a script plays the same everywhere.
- **A step that starts something ends it.** A recipe or a component that is done again stops what it started the time before.
- **`isWorkingAgain` tells a repeat from a first time,** for work that is only to be done when a person asks for it, such as
  a long calculation.
- **What people can take hold of is drawn with it.** A live value with `handles` gets scene controls when it is drawn and
  loses them with its last drawing. They hide with the drawing, and need a renderer that knows the camera. A scene that
  renders on demand rests again when the hand lets go.
- **`LiveBodies` moves a drawn object** by a live value without drawing it again.
- **Work rests while its object is out of the scene** and ends when that is gone, so nobody has to stop anything. Physics alone
  runs on with its clock, drawn or not, since a script may read it without drawing it. What ends it is its `dispose`, the recipe
  that made it or the end of the script's run.
- **What holds memory of its own is disposed of at the end of a run.** `LiveScene.disposesOf` is told of every live mechanism and
  every live physics scene, and `clear` disposes of those nobody else has.
- **Shapes and manifolds are given back** once a newer answer has replaced them and nothing works with them any more. A
  shape made on the way and not returned stays until the cache is emptied.

## Scene controls

`lib/api/scene-controls` draws rails, dials, dividers, pads, arrows, planes, gizmos, shapes, choices, picture cards
and clickable parts into a scene and turns pointer events into values. It is one module between two ports, so that each can
change without the other:

- **`SceneControlsHost`**, what it needs from an engine: a camera, a ray, a pick, the meshes and their bounds, triangles and
  pictures to show, a call before every frame. Each renderer package writes one. Whatever is the same in every engine
  belongs here, not in a host.
- **`SceneValuesPort`**, where the values live. The controls own none: they read a value with its limits, preview it while
  it is dragged and commit it once. One change can carry several values, and a store may answer with other values, or with
  more of them. `SceneValues` is a store for an application without one.

What holds for every control:

- **It imports nothing at runtime but base's helpers**, and `scene-controls-size.test.ts` holds that and its size, so that a
  page can load it on its own, without a kernel.
- **It looks the same with WebGL and WebGPU** and can be shown in a headset. No part of it is HTML but the text field one
  types into.
- **Pixels are CSS pixels.**
- **A control stays where it was put.** It fades while it faces away, and a straight rail becomes a pair of buttons while it
  points at the eye.
- **A plain scale is for a number that is a place, not an amount** (`plain`): the angle of a joint rather than a width.
- **A place that cannot be drawn shows nothing.** A place given once is refused with a sentence when it is added; one that a
  function gives is looked at in every frame, and the control waits until it is good again. `SceneControls.stands` tells
  an application whether to offer another way in meanwhile.
- **Directions carry their own scale,** one for all or one for each, for a model that is stretched.
- **A hand is followed along the line or the surface,** so a coil keeps its turn and a grip does not jump to the far side.
- **An arrow is three numbers pulled by one tip,** the parts of the vector along the directions its place gives. Typing its
  length keeps the direction. A click leaves it as it was. `readOnly` makes it no control at all: a click goes through to
  the part below, where a locked control answers and says why.
- **A plane is a mover for a flat cut.** Its offset is the distance from the origin of its frame, so a turn does not change
  it. `frame.aim` gives the frame of its numbers.
- **A gizmo moves and turns one thing about all axes,** for a position of three numbers and a quaternion. It stands where
  `describe` says the thing is, not where the hand is, because an arm may not get there. With an `offset` in its `place`
  it stands beside the thing, and its numbers stay those of the thing.
- **The nearest thing wins,** so a finger on the mark of a part opens the part however close a grip is.
- **Everything a control has in common** is in `ControlBase`: its lock, its waking and typing into it. `scene-control-makers.ts`
  is the one place that knows every kind.
- **The application may do anything in a callback**, such as removing the control that is being drawn. A callback that throws
  never stops the picture: what it belongs to hides until the callback works again, everything else goes on, and the mistake
  is reported once as an uncaught error. A throwing `onChange` leaves the hand its grip.
- **A choice fits the picture.** Options that have no room at once come in pages, with a button that turns to the next, and
  a choice opens on the page of what is chosen.
- **Two sets of controls may share a canvas.** A press goes to the one that takes it, whichever was made first.
- **A final value is never lost,** also while a model is being rebuilt; only a drag that has not ended is taken back. When the
  page itself changes the value later, the newer change holds.
- **Sets and progress are read from the options** of the values that have controls, so no second list can disagree with them.

## Tests

The suites run under jsdom because the tag service writes into the page. The IFC suite runs the IFC
and OCCT kernels through their worker mocks, so a recipe crosses the same message boundary it does in
a browser; it loads the Bitbybit OCCT Kernel through `locateFile`, since under jsdom the glue would read the
wasm from an `http:` URL. Coverage is measured over
`lib/api/bitbybit`, the API surface; `lib/asset-manager.ts` is outside it on purpose, because its
suite drives it through the API class rather than directly.
