# CLAUDE.md - the published `@bitbybit-dev/*` packages

Seventeen packages, all published to npm: `base`, `occt`, `occt-worker`, `jscad`, `jscad-worker`,
`manifold`, `manifold-worker`, `ifc`, `ifc-worker`, `simulation`, `core`, `babylonjs`, `threejs`,
`playcanvas`, `cad-cloud-sdk`, `create-app`, `mcp`. They form a DAG: `base` is the root and depends on nothing;
`ifc` and `simulation` each sit on `base` alone, `occt` on `base` and `simulation`, and `ifc-worker` on `ifc` and `base`; `core` sits on
`base`, the three kernels, `ifc`, `simulation` and all four workers; `babylonjs`, `threejs` and `playcanvas` each sit on `core` and
carry their engine as a peer or hard dependency. The build order is derived from these manifests - see
"Building the packages" in the root CLAUDE.md; `npm run build-packages` at the repo root runs it.
Most packages also carry a `CLAUDE.md` for what is true of that package alone; this file, all of them.

## Per-package commands (run from the package directory)

```bash
npm run build       # tsc -b tsconfig.bitbybit.json - builds the siblings it references first
npm run build-p     # build, then stage dist/ for publishing (package.json, README, LICENSE, assets); plain build only compiles
npm run api:update  # every package but occt-worker: rewrite etc/<pkg>.api.md after a deliberate public-surface change
npm run typecheck:strict       # the strict typecheck (tsconfig.strict.json, generated with the build's references); must stay at zero
npm test            # vitest, single run (test:watch keeps it running)
npm run test:coverage          # the same with coverage; writes test-results/vitest.json and coverage/coverage-summary.json for the root test:report
npm run lint
```

## Things that catch people out

- **Test configuration is a `vitest.config.ts` beside the package**, and it says only what differs
  from `packages/dev/vitest.shared.ts`: the coverage globs, and where needed a jsdom environment, a
  process per file, or a module to stand in for another. Standing one module in for another goes
  through the shared `alias` option, not `resolve.alias`: Vite never shows an alias a relative
  import, and the emscripten glue is reached as a relative path from inside the package that ships it.
- **The shape of a DTO property is load-bearing for the declarations.** Every property is one of
  three kinds, each with one spelling, and `check:api-docs` holds them:
  - **required**, `line!: LinePointsDto;` - no initializer; the constructors assign conditionally,
    so that is a definite-assignment assertion. `@default undefined` or no `@default`.
  - **defaulted**, `tolerance?: number | undefined = 1e-7;` - the initializer is the default, and
    `@default` repeats it exactly (`default-mismatch`, `default-needs-initializer`,
    `default-tag-missing`). A default already makes it optional, so it never carries `@optional`.
  - **optional**, `indexes?: number[] | undefined;` - `@default undefined` and `@optional true`;
    left out, it stays unset and the service decides what that means.

  Constructors take every parameter as optional and assign it only when it is not undefined. Write
  the `| undefined` out: an inferred type prints differently under other compiler flags, and only
  that spelling lets a caller pass an optional straight through (`{ tolerance: inputs.tolerance }`).
  A class only ever returned keeps `size = 0;`, since its readers count on every property; the rule
  (`defaulted-spelling`) asks the `?` of a class some method takes. A singular/plural pair shares its
  common properties through an `abstract` `<Singular>SharedDto` (API_DOCS_GUIDE.md). Only `new Dto()`
  runs an initializer, so a public method whose DTO has defaults starts with
  `const resolved = resolveDto(Inputs.X.Dto, inputs) as Resolved.X.Dto;` and reads only `resolved`
  (`check:resolved-entry` holds it). Numbers beside a `unit` say `@lengthIn`, and `resolveDto` converts a default
  left out (API_DOCS_GUIDE.md). An internal method takes `Resolved.X.Dto`, a complete object with every default present.
  Index reads after a bounds or length check, or of a guaranteed regex group, carry a non-null assertion.
- **Each kernel's `lib/api/dto-registry.ts` is generated; do not edit it.** Every public operation,
  its DTO and what each property accepts; run `npm run gen:dto-meta` after changing a kernel method
  or a DTO's types (`check:dto-meta` in `npm test` fails on a stale one). Rules across properties are
  hand-written in `lib/api/validation` (`defineRules`, base/CLAUDE.md).
- **The worker API classes are generated from the kernel; do not edit them.** Every file under
  `occt-worker/lib/api/occt` and `manifold-worker/lib/api/{manifold,cross-section,mesh}`,
  `manifold-worker/lib/api/recipes.ts`, and the class files of `jscad-worker/lib/api` and
  `ifc-worker/lib/api` carries a GENERATED header. Change the kernel method (its doc, its signature,
  its position in the class) and run `npm run gen:worker-api` at the repository root;
  `check:worker-api` in `npm test` fails on a stale file. A new kernel API method appears in the
  worker on the next generation - and in the parity snapshot, which then needs `--update`, because a
  new dotted path is a public API addition. Hand-written members (downloads, File/Blob preparation,
  re-hydration, reserved commands) go into `lib/api-hand/<same path>.ts` with a marker line each; a
  `// replaces <path>` member without a JSDoc receives the kernel's. Every public kernel API method
  needs an explicit return type - the generator refuses an inferred one.
- **The eight assembled inputs namespaces are generated; do not edit them.** `occt/.../occ-inputs.ts`,
  `jscad/.../jscad-inputs.ts`, `manifold/.../manifold-inputs.ts`, `ifc/.../ifc-inputs.ts`,
  `core/.../verb-inputs.ts`, `simulation/.../simulation-inputs.ts`, `babylonjs/.../draw-inputs.ts` and `base/.../engineering-inputs.ts` are each written from the fragments in
  the sibling directory beside them. Add or change a DTO in the fragment whose name fits (they are
  slices of the namespace in a fixed order, so a new DTO lands where its fragment sits), import a
  sibling fragment's DTO when a property refers to it, and run `npm run gen:inputs` at the repository
  root; `check:inputs` in `npm test` fails on a stale file. A new fragment is added to its namespace's
  `order` in `scripts/inputs.config.mjs` - the generator fails on a fragment nothing names rather than
  dropping it. The fragments are excluded from the build - the assembled namespace is what compiles -
  and they are what lint sees, the assembled file being ignored.
- **Method and class JSDoc is authored on the kernel and describes the API as users reach it** - the
  asynchronous, worker-backed one (`await` in examples, File/Blob accepted where the worker converts
  them, `deleteDocument()` for document lifetime) - with the generator tags (`@group`, `@shortname`,
  `@drawable`) that code generation reads. The worker's copy is generated; `check:worker-parity`
  still compares the two and fails on any difference. A kernel method the worker splits into several
  public methods is allow-listed in `scripts/worker-parity.allow.json` under `docs`, with the reason.
  How the prose is written - the register, the markdown subset, examples by default - is
  `API_DOCS_GUIDE.md` at the root; `check:api-docs` in `npm test` holds every public method, class,
  DTO and property to it through `scripts/api-docs-baseline.json` (a count may only fall; record a
  fix with `npm run api-docs:update`). The checker never rewrites a comment.
- Kernel suites need the raised heap the scripts already set, and the process per file their
  config asks for. Dropping either makes them fail in ways that look like test bugs.
- `occt` ships prebuilt wasm alongside the JavaScript (`bitbybit-dev-occt`, plus 64-bit and
  64-bit-mt variants), copied into `dist/` by `copy-occt`. The wasm is not tracked: `kernels.json`
  names each kernel with its SHA-256 and url, and `build-p` starts by fetching what is missing and
  verifying what is present (`npm run kernels:fetch` at the root does the same). A build that skips
  it produces a package that resolves but cannot run. Its MIT `LICENSE` also covers the closed-source
  kernels, and the tarball carries `NOTICE` and the license texts of the third-party code inside them.
- `cad-cloud-sdk`, `create-app` and `mcp` compile as **NodeNext at ES2022** where their siblings
  target a browser bundle - the only compiler settings any of them states on top of the shared base.
  Part of the SDK's `src/types/` is **generated** from the CAD Cloud API's schemas; do not edit
  those by hand. `mcp` is the MCP server that documents the API for coding agents; its
  `src/guides.generated.ts` is generated from the docs page it serves (`npm run sync:guides`).
- **A JSCAD entity is one of three unrelated shapes, and the types say so.** `JSCADEntity` is
  `JSCADGeom2 | JSCADGeom3 | JSCADPath2` - a 2D region held as its edges, a solid held as its
  polygons, and a path. They share only a transform, so narrow before reading: `"polygons" in x` for
  a solid, `"isClosed" in x` for a path, `"sides" in x` for a region. Those types are structural
  mirrors of the library's own rather than imports of them, so the published declarations need
  nothing from `@jscad/modeling` to be read; `jscad-entity.test.ts` asserts each is assignable to the
  library's type and back, so a change upstream fails the build instead of rotting. Where an
  operation needs one kind, `jscad/lib/api/services/entity-narrowing.ts` is what says so - and it is also the one
  place that bridges to the kernel's per-kind overloads, which refuse a mixed list.
- **`bitbybit.verb` is deprecated and comes out in the next major.** Verbnurbs is unmaintained
  upstream: its last release is from 2022, its own typings are two competing files that disagree, and
  the successor release ships none at all. It is also not a kernel like OCCT, JSCAD or Manifold -
  there is no `@bitbybit-dev/verb` package and no worker, just an API class in `core` calling a
  library the renderer packages inject into `Context`. Its entry points and its eleven API classes
  carry `@deprecated`, which reaches the TypeScript editor and changes nothing else: every caller's
  code keeps working until the removal. Until then, **do not invest in it** - it holds two thirds of
  the `any` in the published declarations, and typing those would add public types for an area
  that is going away. Drawing does not depend on the library: `Base.VerbCurve` and
  `Base.VerbSurface` are `{ tessellate }` structural types, so anything that tessellates still draws.
- `create-app` is the `npx @bitbybit-dev/create-app` scaffolder, not a library.
- **The `repository` field is load-bearing.** npm's provenance check compares the published manifest's
  `repository.url` with the repository the publish workflow runs in, so every package declares
  `git+https://github.com/bitbybit-dev/bitbybit.git` with its `directory`; `copy-package` refuses a
  manifest that says anything else, before the tarball exists.
- **`exports` is for this workspace, not for npm.** Each dist-published manifest carries the map
  `npm run gen:exports` derives from its tree, with the `@bitbybit-dev/source` condition first; the
  shared test configuration declares it and so resolves sibling sources. Added a directory index under `lib/`? Regenerate.
  `copy-package` drops the map (and `devDependencies`, `scripts`) from `dist/package.json`,
  and `npm run check:exports` holds both sides to the shape `scripts/dist-manifest.mjs` expects.
- `threejs` and `playcanvas` take their engine as an ordinary **dependency**; `babylonjs` takes
  its engine as a **peer dependency**. Consumers read `peerDependencies` to decide
  which engine version to install, so the distinction is not cosmetic. Both also run a
  `delete-mocks` step during packaging.

## Three rules that hold across every package

**Check a value where it arrives, not where it is used.** Data from a caller, from a file, or across the
worker boundary is untrusted whatever the types say, and is checked there. Data produced a few lines
earlier by our own code, in a function whose output shape is fixed, is not re-checked by its own consumer:
a guard against a state the producer cannot emit protects nothing and tells the reader that case is
possible.

**Maths lives once, in base, reached through its public services.** Before writing vector, matrix,
angle, curve, polygon or mesh arithmetic, look in base's services and `services/helpers/`; what is
missing goes into base, as a helper with tests and a public method people building 3D apps can use,
never as a local copy. Call what a user calls (`math.degToRad`); `base/CLAUDE.md` names the deep-import
exceptions, and `bitbybit/no-local-maths` (`LINT.md`) fails the arithmetic it recognises.

**Nothing consumes what it was given.** Helpers here are called repeatedly on the same data - a
caller may redraw on every parameter change - so a function that appends to or pops from a
caller's array makes its own result depend on how many times it has run. Read by index, and build new
arrays rather than mutating the one you were handed.

## The worker boundary

The two threads share no memory. Everything crossing between them is copied by structured clone, and
almost every rule here follows from that.

- **Workers return hashes, never geometry.** A kernel shape lives in the worker's WASM memory, so a
  worker stores its result in its own cache and returns a short identifier. Inputs carrying such an
  identifier are rehydrated from that cache before dispatch. A new worker method that returns a kernel
  object either fails structured clone or hands over a meaningless pointer.
- **`uid` is the only correlation key**, echoed unchanged on success and failure. A request that
  produces no reply leaves its caller waiting forever, which is why the error path wraps its own
  `postMessage` in a second try/catch. The managers settle a call on every reply, a falsy or absent
  result included, and reject with a `KernelCallError` (base) carrying the dotted path, the kind of
  failure, the code and details of a failure the kernel named, and the stack apart from the message.
- **One call shape in every worker** (`prepareKernelCall`, base): the inputs are laid over the DTO's
  defaults and the call is cached under them. Only a miss reports what `validateInputs` finds (not
  thrown, for now), replaces the references in the inputs by the cached objects - a new structure, the
  posted inputs untouched - and calls the dotted path with `callByPath`. `describeKernelFailure` words a
  failure the same way for every worker; when even that cannot be posted, a fixed message is.
- **Structured clone drops prototypes**: a DTO arrives as a plain object, so worker-side types are plain
  records. Drawing meshes (`shapesToMeshBuffers`) cross as handed-over buffers, empty on the sending
  side after, so only a result nothing caches may be handed over (`occt-worker/CLAUDE.md`).
- **Materials cannot cross** - engine material objects are cyclic and throw `DataCloneError`, so
  `getSafeWorkerOptions` drops `faceMaterial`. **Typed arrays must cross untouched** - the recursive
  walkers short-circuit on `ArrayBuffer` and its views before their generic object branch, which would
  otherwise rebuild them through `Object.keys` and destroy them. **`File` and `Blob` are converted on
  the main thread**, because reading one is asynchronous and input resolution is not. **Never
  `JSON.stringify` a binary input in an error path**; a multi-megabyte buffer can crash the engine and
  turn a readable failure into a hung promise.
- **Results can nest shapes at any depth**, so the cache walks the whole result and hashes every shape
  it finds. The serializer only converts a shape into a reference if it has a hash, so a missed shape
  never arrives intact.

## `paths` in a package tsconfig describe its declarations, not its imports

Two tools read these configs and need different sets. The compiler resolves siblings through project
references; api-extractor resolves them through `paths`.

A package's `dist/index.d.ts` names types from packages it never imports - a renderer's draw entity
union names JSCAD's entity type, a worker's kernel names base's types. Without the mapping,
api-extractor reaches the sibling's source instead of its declarations and stops with
`ae-wrong-input-file-type`.

So the question about a `paths` entry is not "what imports this?" but "does anything in the published
declarations name it?". Remove one on the first question and the build and typecheck stay green while
`api:check` fails. A package never maps its own name; that would let a stale build output satisfy a
reference to current source. `check:references` compares the generated configs to each other and to
the manifests' `references` - it never compares `paths` to `dependencies`.
