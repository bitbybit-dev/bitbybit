# Architecture - `@bitbybit-dev/babylonjs`

Why the BabylonJS layer draws and sets up a scene the way it does, where the code does not say so
itself. The rules that bite most often are in `CLAUDE.md` beside this file, and what the three
renderers share is in `core`'s `CLAUDE.md` and `ARCHITECTURE.md`; neither is repeated here.

## Back faces

Two-sided drawing adds a back-face mesh behind the faces. Kernel geometry gets its winding reversed
and its normals negated, with a clockwise `sideOrientation`, or counter-clockwise when
`scene.useRightHandedSystem` is set. JSCAD geometry is right-handed: in a left-handed scene its back
material keeps Babylon's default orientation, and in a right-handed scene the mesh keeps its winding
and only has its normals negated (`prepareBackFaceMeshDataNoWindingReversal`). The back-face material key carries both the JSCAD flag
and the scene's handedness, so the conventions never share a material.

## Lines

A greased polyline drawn before is updated in place only when it has the same number of lines, each
with the same number of points, coloured the same way (one colour, or a colour per point). Anything
else rebuilds it, because its colour texture is laid out per point. `metadata.linesForRenderLengths`
holds the point counts that check compares.

A greased line that is redrawn gives back the buffers it no longer uses (`greased-line-buffers.ts`). Remove that once
Babylon.js does so itself.

A line is never drawn thinner than one screen pixel (`line-least-width.ts`). Its width is in model
units (`edgeWidth / 100`), so on a large model, or far from the camera, a line can be narrower than
a pixel; the antialiasing then blends it into the background, and a coloured line on a dark scene
shows as faint dark dots instead of its colour. Every line the drawer makes wears a material plugin
that runs after the greased line's own vertex code (priority 201 against its 200), measures the
half width it was given in render pixels, and widens it to half of `LINE_LEAST_WIDTH_PIXELS` divided
by the hardware scaling level when it is narrower, so the least width is one pixel as the canvas is
shown whatever resolution it renders at. A line at least that wide is left as it is, and a width of
0 stays invisible. The resolution is bound per draw from the engine, the render target's when one
is bound, rather than read from the greased line's own uniform, which keeps the size the canvas had
when the line was made. The plugin reads the greased line's local `grlNormal` and `grlSide` in both
GLSL and WGSL; `line-least-width.test.ts` fails when an engine upgrade renames them. The plugin is
not serialized: a saved or cloned material leaves it out, because Babylon makes a saved plugin again
by its class name, which an app reading a `.babylon` file without this package would not know and
warn about. three.js holds its lines to a pixel too (`LINE_WIDTH_MIN_PX`).

A polyline is drawn as separate segments, each running straight to its corners, also where it ends at its own start.

## Design builds

What picking reads from a drawn design build: each part's faces mesh and edges line carry, in
`metadata`, the part and the component path of each thin instance. The faces mesh also says where
each face's triangles sit (`faceRanges`), and the edges line which edge each of its lines draws, as
`shapes.edge.getEdges` numbers them (`edgeIndexes`).

## Recipe meshes

A recipe drawn from its meshes is an invisible root mesh with one child per merged batch and one per
instance group, every child pickable. A batch is a mesh whose indices are written reversed (the
plan's `reverseWinding`), with an updatable index buffer and an updatable colour buffer of four
components, placed at the batch's centre; a group is a mesh with thin instances, a `matrix` and a
`color` buffer. Both use a white `PBRMetallicRoughnessMaterial` cached by its surface, the
see-through one blending with `hasVertexAlpha` on the mesh. Hiding writes the run's indices into a
full copy kept per batch and uploads it with `updateIndices`: Babylon's partial update replaces the
CPU copy that picking reads with the part it was given, so a partial upload would leave hidden
elements pickable. Colours change through `VertexBuffer.updateDirectly` over the run alone; an
instance hides by a matrix scaled to zero at its own place, and takes a colour through
`thinInstanceSetAttributeAt`. A pick names its element from `faceId` in a batch and
`thinInstanceIndex` in a group. The state lives in a `WeakMap` beside the drawer.

## Nodes

Drawing a node parents an axis triad to it. The node is not geometry, so pickability and casting and
receiving shadows apply to the triad's lines (`applyNodeSettingsAndMetadata`). Sending a node through
the mesh path instead writes members onto an object that has none and registers a non-mesh as a
shadow caster, which the shadow map then walks as geometry.

The settings go to the triad the caller passes in, never to the node's own meshes. Any transform node
can be drawn - a loaded model hangs its whole mesh tree off one - and asking the node for its meshes
would make every mesh of the model unpickable and register each one again as a shadow caster.

## Scene

- The projected ground material allows `PROJECTED_GROUND_MAX_LIGHTS` lights. It reads lights only for
  their shadows, yet every scene light takes one of its light slots, and Babylon's default of four
  drops the shadow of the fifth light.
- `createPbrSkybox` builds the PBR skybox that `scene.createDefaultSkybox` would, without calling it:
  that helper is registered together with the VR and XR experience helpers, which a bundle that only
  views models would otherwise have to ship.

## Scene controls

`BabylonSceneControlsHost` is the engine half of core's scene controls.

- **What the application draws cannot cover them**, while the strokes on a surface still hide behind its objects.
- **Our meshes must not change what the application measures, shows or exports.** They are no part of the scene's extents,
  of a glow layer or of a file this package writes.
- **The scene's clip planes do not cut the controls.** They cut the light around a part as they cut the part.
- **A part is picked on the faces its material draws,** so a hand in a room reaches through a wall it cannot see. A mesh with
  bones is picked and measured where it stands at rest.
- **`clearAllDrawn` and `scene.dispose()` end the controls of the scene.**
- **Their colours stay as chosen,** also in a scene whose picture is toned afterwards.

## Tests

`lib/api/bitbybit/draw-recipe-meshes.test.ts` draws recipe meshes on the `NullEngine`, picks them with
real rays, and checks that a hidden element lets a ray through and a shown one stops it again.

- Coverage is measured over `lib/api`. `lib/gui-enriched-babylon.ts` is outside it on purpose: it is
  a re-export shim over `@babylonjs/gui` with no logic of its own.
- `__test__/headless.ts` builds a real scene on the `NullEngine` carrying what an attached scene
  carries: the `shadowGenerators` metadata the draw paths record into, a camera under the name the
  camera API adjusts, and the root transform node. A suite built on it asserts what the engine ends
  up holding rather than which call was made.
- `instanceOf` in `__mocks__/babylonjs.mock.ts` narrows a double with an `instanceof` check instead
  of an assertion. Where `@babylonjs/core` is mocked its classes are these doubles, so a suite that
  forgot the mock fails there, by name.
- `MockTransformNode` is deliberately not a mesh. The synchronous draw path skips detection when it is
  handed a `BABYLON.Mesh`, treating it as an update, so the node branch can only be reached with
  something that is a node and not a mesh.
- `MockMeshMetadata` is the set of keys this package writes into `mesh.metadata` and reads back, not
  an engine type; Babylon types `metadata` as `any`.
- `MockMesh` keeps `_parent` and `_scene` non-enumerable, so serialising a mesh to JSON does not
  recurse through its parent and scene.
- The line-system mocks update and return the `instance` they are handed and record their points and
  material options. A mock that built a fresh mesh every time reported zero vertices, which kept the
  update paths and every colour and width decision out of reach of an assertion.
- `MockMaterialPluginBase` adds itself to the material's `pluginManager`, as Babylon's does, so the
  least-width plugin every line wears can be found with `getPlugin`; its shader code is pinned on the
  `NullEngine` instead.
- `partialMock<T>` in `__mocks__/test-helpers.ts` asserts once, from `Partial<T>`, so every member a
  double supplies is checked against the real type. `contextWithSceneDouble` is the one place a
  `MockScene` meets a `Context`; take the `MockScene` it returns rather than reinterpreting
  `context.scene`.
