# Architecture - `@bitbybit-dev/playcanvas`

Why the PlayCanvas layer draws the way it does, where the code does not say so itself. The rules that
bite most often are in `CLAUDE.md` beside this file, and what the three renderers share is in
`core`'s `CLAUDE.md` and `ARCHITECTURE.md`; neither is repeated here.

## Lines

- A polyline entity is updated in place only when the point count of each of its polylines matches
  the one it was drawn with (`bitbybitMeta.linesForRenderLengths`, written from
  `computePolylineSignature`); anything else rebuilds it.
- Locked vertex buffer storage comes back from PlayCanvas either as the raw `ArrayBuffer` or as a
  typed view over it. `float32ViewOf` reads and writes both through one `Float32Array` on the same
  bytes.

## Points

Points are spheres drawn with hardware instancing (`setInstancing`). An application without a
graphics device cannot instance, so `createFallbackPointsMesh` then draws one sphere entity per point.

## Design builds

What picking reads from a drawn design build: each part entity's `designPart` gives the part and the
component path of each hardware instance, and its faces entity's `faceRanges` where each face's
triangles sit in each look's mesh, in render order.

## Recipe meshes

A recipe drawn from its meshes is an entity with one child entity per merged batch, each a render
component of one mesh instance. PlayCanvas draws no instances here: its standard material reads no
per-instance colour, so a placed mesh is copied into a batch like any other. A batch mesh carries
colours of four components read as linear (`vertexColorGamma` off), its see-through material blending
with `opacityVertexColor` from the alpha channel. `pc.Mesh` sets a whole attribute at a time, so a
state change writes the runs into a copy of the batch's indices or colours and sets the whole array
once per call. A pick names its element from the mesh instance and a triangle the caller found, since
the engine's picker reports mesh instances, not triangles.

## Scene controls

`PlayCanvasSceneControlsHost` is the engine half of core's scene controls.

- **They have a layer of their own,** which only the given camera has, and `dispose` takes it out again. Nothing that walks
  the scene meets their meshes.
- **They keep up with an application that draws only when asked** (`autoRender` off), and end with it.
- **The camera's clipping planes cut the controls** as they cut the scene. Keep the near plane in front of them.
- **Parts are picked by their triangles,** also in a scene of metres with parts of a millimetre, and a morphed one where its
  shape has moved to. A skinned mesh, and copies whose triangles cannot be read, are met at their box.
- `meshes` gives graph nodes, since a mesh instance has no name: the entity of a render component, the inner nodes of a
  model component.

## Tests

`lib/api/bitbybit/draw-recipe-meshes.test.ts` draws recipe meshes on the `NullGraphicsDevice` and reads
the indices and colours back from the mesh after hiding, showing and colouring an element.

- A mocked engine class that the code under test constructs with `new` is written as a `function`
  expression inside `vi.fn`, never an arrow, because an arrow cannot be constructed (`MeshInstance`
  in `__mocks__/playcanvas.mock.ts`).
- `createMockContext` types its graphics device stand-in as the null device PlayCanvas ships, because
  the engine creates buffers through the concrete device; that is what makes the stand-in's members
  checkable at all.
- The mock camera has never rendered, so it has no viewport: `screenToWorld` hands the screen point
  back unchanged, which is enough for pans that read only the difference between two points, and
  `aspectRatio` is 1.
- The mock application's `mouse` and `touch` may be `null`, as a browser may provide neither, and the
  camera has to cope with their absence.
- `partialMock<T>` in `__mocks__/test-helpers.ts` asserts once, from `Partial<T>`, so every member a
  double supplies is checked against the real type. `asMockApp` reads an engine-typed handle that the
  mocked module built as the recording stand-in it is.
