# CLAUDE.md - `@bitbybit-dev/core`

The engine-agnostic layer: everything the three renderers share, plus the verb wrappers. Shared
package conventions are one level up in `packages/dev/CLAUDE.md`.

## The shared draw layer

`DrawHelperCore` is the base class all three renderer helpers extend, and
`createSharedServices(context)` builds every service that is not engine-specific. Adding a
non-engine service directly to one renderer's `BitByBitBase` gives it to that package alone; the
other two silently lack it.

**Reverse a triangle once, not twice.** There are two ways to flip which side a surface presents:
reverse the winding, or negate the normals. `prepareBackFaceMeshData` does both, through
`mergedMeshBuffers` (`lib/api/mesh-buffers.ts`), and a part without normals gets them worked out from
its own front triangles before they are negated, which is the same as working them out from the
reversed winding; negating normals that were already worked out from a reversed winding would turn
them round twice. Manifold back faces take their indices from the original `triVerts`, not from the
front mesh's reversed copy, for the same reason.

**Surfaces are joined into typed buffers once.** Every list of faces a renderer draws is joined by
`mergedMeshBuffers`: through `mergeMeshParts` for plain faces and back faces, through `lookMeshesOf`
for one set of buffers per look (PlayCanvas, and three.js's design batches), and through
`lookedMeshOf` for every look in one set with each look's span (BabylonJS and three.js). It counts
first, then writes each `Float32Array` and `Uint32Array` in one pass, winding the triangles the
other way when asked, so nothing copies the result again or turns it round after uploading it. A
Manifold or JSCAD solid arrives as one mesh and is uploaded as it comes. Never join face arrays with
`push(...face)`: a spread passes every number as an argument, and one finely meshed face (about
50,000 points) overflows the call stack.

**A mesh is checked before anything of it is drawn.** `checkDrawableMesh` (`lib/api/mesh-checks.ts`)
refuses a face whose positions or indexes are not lists of numbers in threes, or whose triangles
point at a vertex the face does not have (indexes count the face's own vertices from 0), and names
it by its `faceIndex`, not its place in the list. Faces that share a `faceIndex` are each drawn. Every renderer calls it before it adds a node to the scene,
and on every mesh of a list before it draws the first, so a refused mesh leaves nothing behind
however often it is retried. `checkKeptDesignMesh` refuses a mesh handed back to
`keepDesignMeshes` that can no longer be drawn: the meshes `keptDesignMeshes` hands out are the
drawer's own, views into buffers the worker handed over, which survive a structured clone but come
back as plain records from JSON and empty once transferred to another thread. A part whose
positions or indexes are missing is left out of a merge with a warning (`drawableMeshParts`), the
same in all three renderers.

**The colour array is dense, one slot per polyline.** A draw call carries one shared colour and any
polyline may override it with a colour baked onto its geometry. The array is built by filling every
slot with the shared colour first, then overwriting the ones that have their own, so slot *i* always
describes polyline *i*. Built sparsely, the gap-filling strategy spreads one polyline's colour over
every uncoloured polyline after it.

**Colour is normalized 0-1**, scaled to bytes at the draw boundary. That boundary is where the
convention is enforced: a component outside the range is reported and clamped, because the scaling
otherwise produces a hex string of the wrong length that no engine reads as a colour.

**Drawing a tag returns the tag.** A tag is an HTML overlay positioned from the scene, not geometry,
so it can never satisfy a check for the engine's own object type. Routing a drawn tag through a step
written for scene objects fails for every tag rather than some, which is why the tag path has its own.

The renderers' entry points now say so in their types: `Inputs.Draw.Drawn<E, T>` maps the entity a
caller passes to what drawing it produces - a tag to the drawn tag, a list of tags to the list, an
overlay the application resolves to something disposable, everything else to the renderer's own object. A subclass
that adds entity kinds overrides the protected `drawResolved` / `drawResolvedAsync` seam rather than
the public method: two unresolved conditional types over the same `E` have no provable relation, so a
narrower override of the public signature cannot typecheck however correct it is.

**The three renderers' `Draw` namespaces are held to each other by a check, not by sharing.** Each
package owns a copy, and has to: a namespace cannot be merged across modules, and the declarations
name types that resolve per renderer - its own scene object, and its own `Base`, which extends the
shared one with `Texture` and `Material`. There is no package that could host them and still
typecheck them. So `npm run check:draw-parity` compares the copies instead: every declaration that
appears in more than one renderer must be identical once documentation is stripped, unless
`scripts/draw-parity.allow.json` says why it differs - the engine's metadata carrier, the update
slot's property name, BabylonJS's node arms. An entry that stops differing has to come off the list,
so it only shrinks. Documentation is not compared, deliberately: doc drift is worth fixing but
changes nothing a consumer runs, and failing on it would make the gate noisy enough to route around.

**`size` means two things, and no single default serves both.** On `DrawBasicGeometryOptions` it is
a point's diameter in world units *and* a line's width - pixels in the Three layer, world units at a
hundredth in the BabylonJS one. The default is calibrated as a diameter (0.1), so a polyline drawn
with an explicitly constructed options object asks for a line far thinner than a pixel and renders
too faint to see, in BabylonJS as much as in Three. The paths that matter escape it because
`defaultPolylineOptions` overrides `size` to 2, which is why this reads as a latent trap rather than
a visible bug. Splitting the two meanings is a public-surface change and has not been taken. It is
also why a draw layer never lays a partial options object over `DrawBasicGeometryOptions`: a point,
line or polyline hands its options to the helper, which fills the gaps from its own DTO
(`DrawPolylinesDto` gives `size` 3), while OCCT and Manifold options are laid over their options
class, the values `optionsOcctShape` and its siblings give.

## Looks and placements

`draw-appearance.ts` holds what the renderers share for a shape with its appearance and a design
build, above the engine objects: the looks of a shape's faces (`lookGroupsOf`: the base look
first, the last `faces` entry listing a face wins, a look no face wears is dropped), the faces of
each look merged into typed arrays with each face's index range kept for picking (`lookMeshesOf`,
or `lookedMeshOf` for all of them in one set),
the edges as segments (`edgeSegmentsOf`), the colour of each edge (`edgeColorsOf`: the last `edges`
entry listing it, else the appearance's `edgeColor`, else the fallback, which `defaultEdgeColor`
derives from the face colour when the options carry `edgeContrast`), and where each part is placed
(`partPlacementsOf`: a build without components places each part once, at the origin).
`samePlacements` and `designSignatureOf` (the looks, the shapes and the drawing options) are the tests
that decide a redraw only moves instances. The meshes a drawer keeps across builds are weighed by every number they
hold, uvs and surface analysis values included (`meshNumbersOf`), and reused only for the same
meshing options (`designMeshingTextOf`: the settings that change the mesh, not the look). A part's mesh is kept under `designMeshKeyOf`, its
`shapeHash`: a variant's id survives an edit to its source that keeps its values, its shape hash
does not, so keying meshes by id would show the old shape after such an edit. `detectShapeWithAppearance`
and `detectDesignBuild` check the shape of what arrives - integer face and edge indexes, colours as
strings, a 16-number world matrix per component - because the drawers trust it from there on.
A Manifold mesh drawn with the `look` option wears one look, the appearance's base look
(`baseLookOf`), in the material an OCCT face in that look wears; `lookedSolidMeshOf` places the
coordinates the mesh carries, or lays them at draw time as `mesh.mappedMesh` does.

`bitbybit.draw.look` (`lib/api/bitbybit/look.ts`, built here and handed to each renderer's `Draw`)
makes looks of the texture library's material presets and dresses a shape in a look. Its table, `lib/api/bitbybit/look-presets.constants.ts`, is generated from the
library's index, never edited by hand: the SHA-256 of each file is
what the texture cache and a design document trust. A preset folder never changes once published,
so a new image is a new folder version, and `look.test.ts` holds the table to the preset enum.

## Handedness

JSCAD geometry is right-handed; OCCT and Manifold geometry is left-handed. What decides how a surface
must be presented is the pair - what the geometry is, and what the scene expects - so **the back-face
material cache is keyed on both the geometry flavour and `scene.useRightHandedSystem`**. Keyed on one
alone it hands out a material built for the opposite convention, which draws black or inside out.

## verb

`bitbybit.verb` is deprecated and comes out in the next major; `packages/dev/CLAUDE.md` explains why.
Do not invest in it: NURBS curves and surfaces as values are base's `bitbybit.nurbs`, and modelling
with them is OCCT's.

## Settings

`createSharedServices` builds the one `setSettings` every renderer's root object exposes, and the
`setConventions(level, engineSettings)` each root delegates to with its own engine settings: it
checks the settings, tells the OCCT, JSCAD and Manifold worker managers, then sets them on base and on
the context, all before it returns, so a refused setting changes nothing and every call made after it,
to any kernel, works by them. Nothing waits for a worker's answer: a manager posts the settings and a
worker holds them, with every other call, until its kernel is ready, so awaiting `setSettings` or
`initBitByBit({ conventions })` never waits for a kernel to load. A worker that refuses them all the
same (one built before a setting existed) says so through its manager's `errorCallback`, or on the
console; the other kernels keep the new settings. Engine code reads `context.settings`. The behaviour is
tested once, here (`shared-services.test.ts`); each renderer's suite tests only its engine settings and
that it delegates.

## The conventions surface

`lib/api/conventions-surface.ts` lists every operation whose results depend on the conventions
level, as dotted paths (one ending in a dot stands for a whole service), with `isConventionSensitive`
for a path and `conventionSensitiveMentions` for source code. The list is written once, as
`CONVENTION_CHANGES`: each level's changes in words, with the operations each one changes, and
`CONVENTIONS_SURFACE` is their entries. A new operation on the surface therefore comes with the
sentence that tells a reader what the level changes in it. Content that uses none of them runs the
same at every level. Three guards keep it true: every registered operation whose inputs name an up
axis or a hand must be on it, every entry must exist, and every public operation whose code reaches a
read of the coordinate-system setting must be on it. That last one follows the calls with the type
checker over the packages' sources (`lib/api/__test__/coordinate-system-readers.ts`), from the
kernels' registered operations and the three renderers' root objects down through any helper, class
or package, so a new caller of an old reader fails as much as a new reader does. An operation that
reaches the setting yet keeps its result is listed in the test with the reason, and leaves the list
when it stops reaching it.
An application adds the entries of what it builds on top through the functions' `more` argument.
