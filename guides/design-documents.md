---
sidebar_position: 5
title: "Design documents: parametric models as JSON"
sidebar_label: Design documents
description: How to write a Bitbybit design document - parameters, sketches, features, references that survive edits, parts and assemblies - and the validate, build and fix loop an agent should follow.
tags: [ai, occt]
topic: ai.design-documents
type: reference
---

# Design documents: parametric models as JSON

A design document is a parametric CAD model kept as plain JSON: named parameters, an ordered list of features, and the parts they make. `bitbybit.occt.design.build` turns it into shapes with the Bitbybit OCCT Kernel, in the browser or in Node, and on CAD Cloud as one pipeline step that returns the parts as one STEP or glTF file, with the build's report. This page is written for agents as much as for people: the [Bitbybit CAD MCP](./mcp/bitbybit-mcp) returns its sections through `get_guide`, and the JSON Schema below lets an editor or an agent check a document before it is built.

The format is experimental: each release publishes its own schema, for this one at `https://git-cdn.bitbybit.dev/v1.8.3/schemas/design-document/experimental.json` (also in the `@bitbybit-dev/occt` package, under `schemas/design-document/`). Documents carry `"schemaVersion": 1`, and a document written today is not migrated when the format is released.

## What a design document is

- **A part document** builds parts from features: `parameters`, `configurations`, `features`, `parts`, `materials` and `assets`.
- **An assembly document** (`"kind": "assembly"`) places parts of other documents as `components`, moved by `joints` between their connectors. It has no geometry of its own.
- **The document is the truth.** Shapes are always rebuilt from it and never stored in it. Every feature has a stable `id` that is never reused, and later features refer to earlier ones by those ids.
- **Every number may be an expression** over the parameters, such as `"width / 2 + 3"`.
- **Nothing is evaluated as code.** Expressions are read by a small arithmetic parser, and an `operation` feature calls a public method of the package by its dotted path.
- **Unknown properties are errors.** A misspelt field is reported, never ignored. Free data goes into `extras`.

## The loop an agent should follow

1. **Write the document** against the schema. Name it in `$schema` so editors validate it as you type.
2. **Validate it**: `await bitbybit.occt.design.validate({ document })` returns every problem with a JSON pointer to it, such as `/features/3/edges/count`. It builds nothing, so it is cheap. Fix every issue before building.
3. **Build it**: `await bitbybit.occt.design.build({ document })` returns the `parts` with their shapes, a `report` with one entry per feature (`ok`, possibly with a note such as a cut whose tool removed nothing; `failed` with messages; `skipped` because something it used failed or was suppressed; `suppressed`, as is a sketch only suppressed features read), and `issues` for parts, looks and connectors. The shapes are yours to delete when you are done with them; an identical build while they live returns the same shapes, so one delete frees both answers.
4. **Read the report.** A failed feature names why: a reference that found 3 faces where it expects 4, a fillet radius the faces cannot take, an expression that divides by 0. Change the document and build again; features that did not change are reused, so the next build is fast.
5. **Draw the result**: `await bitbybit.draw.drawAnyAsync({ entity: result })` draws every part with its looks, each placement an instance.
6. **Try other values** with `parameters` or a `configuration` on the same call, without editing the document: `build({ document, parameters: { width: 80 } })`.

Fillets fail most often, and one tool helps with them: `design.probeFillet` reports which edges a fillet's reference finds and the largest radius that builds.

A finished part can also become a program: `await bitbybit.occt.design.toTypeScript({ document })` writes TypeScript that builds the same parts, with the parameters as constants. It refuses what it cannot write yet, naming the feature: an assembly (write its parts one by one), a script feature, a sketch with `loops`, `constraints`, a circle, a gear or a rack, and a hole whose `fastener` has an expression as its `size`.

## A first document

A plate with two holes and rounded top edges, made of aluminium, with a part number written from its size:

```json title="bracket.design.json"
{
  "$schema": "https://git-cdn.bitbybit.dev/v1.8.3/schemas/design-document/experimental.json",
  "schemaVersion": 1,
  "id": "3f1c2a7e-8b4d-4c1a-9e2f-5d6b7a8c9e01",
  "meta": { "name": "Bracket" },
  "parameters": {
    "width": { "value": 60, "min": 30, "unit": "mm" },
    "depth": { "value": 40, "min": 20, "unit": "mm" },
    "thickness": { "value": 6, "min": 2, "unit": "mm" },
    "hole": { "value": 6, "min": 2, "max": 12, "unit": "mm" }
  },
  "features": [
    {
      "id": "base", "type": "sketch", "on": { "plane": "XY" }, "start": [0, 0],
      "pen": [
        { "type": "hLine", "id": "south", "length": "width" },
        { "type": "vLine", "id": "east", "length": "depth" },
        { "type": "hLine", "id": "north", "length": "-width" },
        { "type": "close", "id": "west" }
      ]
    },
    { "id": "plate", "type": "extrude", "profile": "base", "distance": "thickness" },
    {
      "id": "holes", "type": "hole", "body": "plate",
      "on": { "of": "plate", "role": "end", "count": 1 },
      "at": [{ "id": "left", "x": 10, "y": "depth / 2" }, { "id": "right", "x": "width - 10", "y": "depth / 2" }],
      "diameter": "hole"
    },
    {
      "id": "round", "type": "fillet", "body": "plate", "radius": 2,
      "edges": { "between": [{ "of": "plate", "role": "end" }, { "of": "plate", "role": "side" }], "count": 4 }
    }
  ],
  "materials": [
    { "id": "aluminium", "density": 2700, "appearance": { "color": "#b0b4b8", "metallic": 0.8, "roughness": 0.4 } }
  ],
  "parts": [
    {
      "id": "bracket", "name": "Bracket", "body": "plate", "material": "aluminium",
      "properties": { "partNumber": "BRK-{width}x{depth}" },
      "connectors": [
        { "id": "pivotTop", "on": { "of": "plate", "role": "end", "count": 1 }, "axis": { "of": "holes", "role": "wall", "from": "left" } },
        { "id": "pivotBottom", "on": { "of": "plate", "role": "start", "count": 1 }, "axis": { "of": "holes", "role": "wall", "from": "left" } }
      ]
    }
  ]
}
```

- The sketch draws a rectangle with a pen: each command moves from where the last one ended, and `close` returns to `start`. The command ids name the four side faces the extrude sweeps from them.
- The extrude starts a body named `plate`. Its bottom face is `start`, its top `end` and its walls `side`.
- The holes are placed on the face the reference `{ "of": "plate", "role": "end", "count": 1 }` names, at x and y on that face. Each position has an id, so a later reference can name one hole's wall.
- The fillet rounds the edges between the top and the walls: exactly 4, or the build reports otherwise.
- The connectors are frames where an assembly fastens the part: on the top and the bottom face, at the left hole's axis.

## Parameters and expressions

- A parameter is a number, or an object with its `value` and limits: `{ "value": 6, "min": 2, "max": 12, "unit": "mm" }`. `type` may be `number` (the default), `boolean`, `choice` (with `options`) or `text`.
- `min`, `max` and `options` are enforced on every value a build uses. `label`, `description`, `group`, `step` and `unit` are for people and editors.
- A parameter may be an expression over others: `"inner": "outer - 2 * wall"`.
- `configurations` are named sets of values, such as the sizes of a product: `{ "id": "large", "values": { "width": 120 } }`, chosen with `build({ document, configuration: "large" })`.
- Expressions have `+ - * / ^`, comparisons, `&& || !`, `if(test, then, otherwise)`, `min`, `max`, `abs`, `sqrt`, `floor`, `ceil`, `round`, `pow(x, y)`, `hypot(x, y, ...)`, `sign(x)`, `clamp(x, low, high)`, `mod(x, d)` (from 0 up to `d`, so `mod(-30, 360)` is 330; `d` above 0), and trigonometry in degrees (`sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `atan2`). `fraction(x, 64)` writes a number as inch text such as `1-1/4`. Text is quoted with single quotes: `finish == 'black'`. `pi`, `tau`, `e`, `true` and `false` are constants. A step that gives infinity or not-a-number is an error, and an expression is at most 8000 characters.
- `lookup(x, [keys], [values])` reads a table. For a number it gives the value of the largest key at or below `x`, the keys written from the smallest up, and the values may be text: `lookup(thickness, [0.5, 1, 2], [0.8, 1.2, 2.5])`. For text it finds the key exactly: `lookup(material, ['steel', 'aluminium'], [7.85, 2.7])`. `lookup(x, keys, values, 'linear')` interpolates between neighbouring number keys and refuses an `x` outside the first and last. Only the value it gives is evaluated.
- `functions` names formulas the document's expressions call: `"functions": { "reach": { "args": ["x", "y"], "expr": "hypot(x, y) / 2" } }`, called as `reach(width, depth)`. A function reads only its `args`, never a parameter, so pass it what it needs; functions may call one another but never themselves, and a function may not share a name with a parameter or a built-in function. Use them for a formula repeated across features or too long for one expression.
- Where a number or a switch is expected, a string is an expression. Where text is expected (a colour, a material id, a choice), a string is the text itself, and `{ "expr": "..." }` computes it.
- `suppressed` on a feature leaves it out when it is true or its expression is not 0: `"suppressed": "!withHoles"`.

## Sketches

- `on` places the sketch: `{ "plane": "XY" }` (or `XZ`, `YZ`, with an `offset`), `{ "frame": { "origin", "normal", "direction" } }`, or `{ "face": <face reference>, "origin": [...], "direction": [...] }` on a flat face of a body. A sketch on a face follows the face when parameters move it, and with an `offset` it keeps that distance from the face, out of the body or, below 0, into it. A `boss` and a `pocket` start on the face itself, so their sketch has no offset.
- `pen` draws one outline from `start`: `line` (to a point), `hLine` and `vLine` (a length along x or y, negative for the other way), `polarLine`, `tangentLine`, `threePointArc`, `tangentArc`, `sagittaArc`, `bulgeArc`, `quadratic`, `cubic`, `close`, and `filletCorner` and `chamferCorner`, which round or bevel the corner between the commands before and after them.
- A sketch with no `pen` and no `loops` draws nothing yet: it is only its plane, which an editor draws on, and a feature that uses it fails until it draws something.
- An outline that ends with `close`, or back at its `start`, is closed, and a closed outline is a face. `"face": false` keeps it a wire, such as a closed path to sweep along; an open outline is always a wire.
- `circle` draws an exact circle as one closed edge: `{ "type": "circle", "id": "bore", "centre": [0, 0], "radius": 5 }`.
- `gear` draws an involute spur gear's outline as `occt.parts.mechanical.gears.spurGearProfile` does: `{ "type": "gear", "id": "teeth", "centre": [0, 0], "module": 2, "teeth": 24 }`, with `pressureAngle`, `profileShift`, `backlash`, `addendum`, `dedendum`, `rootFillet` and `rotation` (in degrees) when the defaults do not fit. Like a circle it is a loop by itself. Its side faces are named by its id and their part: `"from": "profile.teeth.tip"`, `"profile.teeth.flank"` or `"profile.teeth.root"`. Two gears mesh when they share `module` and `pressureAngle` and stand `module * (teeth + otherTeeth) / 2` apart. With `"internal": true` it draws the teeth of a ring gear instead, pointing in toward `centre` as `occt.parts.mechanical.gears.ringGearProfile` draws them, so it belongs in a hole loop inside a larger circle; a ring takes no `profileShift`, needs about 34 teeth or more at 20 degrees, and holds a gear `module * (teeth - otherTeeth) / 2` from its centre.
- `rack` draws an involute rack as `occt.parts.mechanical.gears.rackProfile` does: `{ "type": "rack", "id": "rack", "start": [0, 0], "module": 2, "teeth": 12, "height": 6 }`, with `angle` (in degrees, turning it from running along +x), `pressureAngle`, `backlash`, `addendum`, `dedendum` and `rootFillet` when the defaults do not fit. `start` is where the first tooth's middle sits on the pitch line, and the teeth point to the left of the rack's run. It is a loop by itself, and its side faces are named by its id and their part: `"profile.rack.tip"`, `.flank`, `.root`, `.back` and `.side` (its two ends). A gear of the same module meshes with its centre `module * teeth / 2` from the pitch line, and turning it by `a` degrees moves the rack `pi * module * teeth / 2 * a / 180`.
- `loops` draws several closed outlines in one sketch, nested by where they lie and in any order: a loop inside another is a hole in it, so one sketch makes a washer: `"loops": [{ "start": [-15, -15], "pen": [...] }, { "pen": [{ "type": "circle", ... }] }]`. Loops apart from each other make faces of their own, such as an opening and the bolt holes round it: an `extrude`, a `revolve`, a `sweep`, a `loft`, a `sheetCut` or a `sheetForm` takes them all at once, and every other feature refuses a sketch of several faces. So four bolt holes are one sketch and one cut, with one depth to change. Outlines that share an edge are swept as one solid; outlines that cross are refused, so draw their union as one loop.
- **Give an id to every command a later feature refers to.** A side face is named after the command it was swept from; a command without an id has no name a reference can use.

### Sketches held by constraints

Expressions are enough where every place follows from the parameters by a short formula, as in the plate above. Where places follow from each other, such as a line touching two arcs, draw the sketch roughly with plain numbers and say what has to hold in `constraints`. This lever's straight sides touch both of its round ends, whatever their sizes:

```json title="lever.design.json"
{
  "$schema": "https://git-cdn.bitbybit.dev/v1.8.3/schemas/design-document/experimental.json",
  "schemaVersion": 1,
  "id": "6b0e4d52-91c7-4f3a-8a65-2e7d1c9f4b38",
  "meta": { "name": "Lever" },
  "parameters": {
    "reach": { "value": 80, "min": 40, "unit": "mm" },
    "hub": { "value": 40, "min": 20, "unit": "mm" },
    "tip": { "value": 24, "min": 12, "unit": "mm" }
  },
  "features": [
    {
      "id": "profile", "type": "sketch", "on": { "plane": "XY" },
      "loops": [
        {
          "start": [3, -19],
          "pen": [
            { "type": "line", "id": "under", "to": [78, -10] },
            { "type": "threePointArc", "id": "nose", "through": [91, 1], "to": [79, 11] },
            { "type": "line", "id": "over", "to": [2, 20] },
            { "type": "threePointArc", "id": "heel", "through": [-19, 0], "to": [3, -19] }
          ]
        },
        { "pen": [{ "type": "circle", "id": "pivot", "centre": [1, 1], "radius": "hub / 4" }] },
        { "pen": [{ "type": "circle", "id": "pin", "centre": [78, 1], "radius": "tip / 4" }] }
      ],
      "constraints": [
        { "type": "coincident", "of": ["heel.centre", "origin"] },
        { "type": "diameter", "of": ["heel"], "value": "hub" },
        { "type": "horizontal", "of": ["heel.centre", "nose.centre"] },
        { "id": "reach", "type": "distanceX", "of": ["heel.centre", "nose.centre"], "value": "reach" },
        { "type": "diameter", "of": ["nose"], "value": "tip" },
        { "type": "tangent", "of": ["heel", "under"] },
        { "type": "tangent", "of": ["under", "nose"] },
        { "type": "tangent", "of": ["nose", "over"] },
        { "type": "tangent", "of": ["over", "heel"] },
        { "type": "concentric", "of": ["pivot", "heel"] },
        { "type": "concentric", "of": ["pin", "nose"] }
      ]
    },
    { "id": "lever", "type": "extrude", "profile": "profile", "distance": 10 }
  ],
  "parts": [{ "id": "lever", "name": "Lever", "body": "lever" }]
}
```

- **A build moves the plain numbers and nothing else.** They say where the sketch was drawn, and the nearest place where every constraint holds is built. An expression keeps its value, a start left out stays at the origin, an `hLine` stays level, a `vLine` upright and a tangent command tangent. The sizes of rounded corners, gears and racks never move.
- `of` lists the parts a constraint is about. A line, an arc or a circle goes by its command's id, an end by `<id>.start` or `<id>.end`, and the middle of a circle, an arc or a gear by `<id>.centre`. A rack has `<id>.start`, a Bezier curve `<id>.control`, or `<id>.control1` and `<id>.control2`. A point of `points` goes by its own id. Every sketch has an `origin`, an `xAxis` and a `yAxis` of its own. A rounded or beveled corner is where its two sides would meet.
- A command starts where the one before it ends, and `close` ends where the pen started, so those ends are one point already and need no `coincident`.
- Relations take one line or two parts: `horizontal`, `vertical`, `parallel`, `perpendicular` (two lines, or a line that goes through the middle of a round), `collinear`, `equal`, `tangent`, `coincident`, `concentric`, `on` (a point, then the line or the round it lies on) and `midpoint` (a point, then the line). `fixed` holds a point where it is, or `at` a place, or a whole line, arc or circle where it was drawn. `symmetric` mirrors two points, lines, arcs or circles `about` a line or a point.
- Sizes add a `value`, a number or an expression: `length` (a line, or an arc along its bend), `distance`, `distanceX` and `distanceY` (from the first part to the second, below 0 the other way), `radius`, `diameter` and `angle`. An angle is in degrees: counterclockwise from the first line to the second, of three points at the second from the first to the third, of one line from X, and of one arc how far it goes round. `diameter` of a line and an axis, or of a point and an axis, is twice their distance, for the half profile of a turned part.
- **A distance to a circle goes to its edge when `of` names the circle, and to its middle when it names `<id>.centre`.** `{ "type": "distance", "of": ["base", "hole"], "value": 5 }` keeps a wall of 5 whatever the hole's size. The edge is the near one; `"far": ["hole"]` measures over the hole to its far edge. A circle drawn inside another keeps its wall to it the same way; with `far` it counts as inside only when it lies wholly within the other. An arc counts as the whole circle it is part of.
- **`"holds": false` keeps a constraint without holding it.** A size then only measures: it needs no `value`, and `solveSketch` says how large it is in `measured`. A relation is switched off.
- `guides` are pens for helper lines, arcs and circles that constraints name, such as the circle bolt holes lie on: `"guides": [{ "pen": [{ "type": "circle", "id": "bolts", "centre": [0, 0], "radius": 30 }] }]`. No face or edge is made of them.
- `points` are places of their own, that no line has to end at: `"points": [{ "id": "left", "at": [-20, 0] }, { "id": "right", "at": [20, 0] }]`. Constraints hold them as they hold an end of a line, and a `hole` is drilled at them (see [Where holes start](#where-holes-start)). A sketch may have nothing but points, and then only holes can use it. Each needs an id that no command of the sketch has.
- **Draw close to what you mean.** Many constraints have more than one answer, such as a circle on either side of a line, and the one nearest to the drawing is built. Draw every arc bent to the side it should bend to.
- A sketch that cannot hold its constraints fails, and the report names those that contradict each other. One that only repeats others is built with a note. `solveSketch({ document, sketch: "profile" })` tells more without building: `free`, the ways the sketch can still move, `loose`, the parts that can, `repeated`, `conflicts`, `measured`, the sizes that only measure, and the `feature` with its numbers solved, ready to store in the document. Give ids to constraints, so these name them.

Sketchers call the same things by different names:

| In other programs | Here |
| --- | --- |
| Fix, Lock, Block | `fixed` |
| Coincident of a point and a curve, Point on object | `on` |
| Coincident of two centers, Concentric | `concentric`, or `coincident` of the two `.centre` points |
| Coradial | `concentric` and `equal` |
| Sketch point, construction point, hole center | an entry of `points` |
| Normal of a line and a circle | `perpendicular` |
| Tangent or Perpendicular at a shared end | the shared end is one point, or `coincident`; then `tangent` or `perpendicular` |
| Symmetric, Symmetry | `symmetric` with `about` |
| Minimum, center and maximum of a dimension to a circle | the circle, its `.centre`, and the circle with `far` |
| Arc length | `length` of an arc |
| Diameter to a center line | `diameter` of a line or a point and the center line |
| Driven, reference or measured dimension | a size with `"holds": false` |
| Suppressed or deactivated constraint | `"holds": false` |

## Features

| Feature | What it does | Faces it names |
|---|---|---|
| `extrude` | sweeps a sketch `distance` along its normal, below 0 the other way, or half of it to each side with `symmetric`; `through` in place of `distance` cuts through the whole body, and `until` or `untilNext` ends it at a face: see [How far an extrude goes](#how-far-an-extrude-goes) | `start`, `end`, `side` (per command) |
| `revolve` | turns a sketch about an `axis`, a whole turn or `angle` degrees: half of them to each side of the sketch with `symmetric`, or `secondAngle` more to the other side | `start`, `end`, `side` |
| `sweep` | sweeps a profile, holes included, along a `path` sketch, open or closed, mitring its sharp corners, or rounding their outer side where no mitre can be made | `start`, `end`, `side` |
| `loft` | skins two or more sketches in order, each with as many holes and separate outlines as the first; they are paired by where they lie, and each is turned to the corner nearest the one before | `start`, `end`, `side` |
| `boolean` | `union`, `difference` or `intersection` of `body` with `tools` | `new` for faces no input had |
| `fillet` | rounds the `edges` a reference, or a list of them, names | `round` |
| `chamfer` | bevels them | `bevel` |
| `shell` | hollows a body, leaving open the `open` faces a reference, or a list of them, names, including bodies rounded all round when the open faces are flat; a `thickness` below 0 puts the walls outside, with `corners` that are `round`, the default, or `sharp` | `rim`, `inner` |
| `hole` | drills holes `at` positions on a face, or from a plane or a frame, or at the points of a sketch (see [Where holes start](#where-holes-start)), `diameter` across or sized by a `fastener` such as `{ "size": "M6", "fit": "tapped" }` or, for an inch screw, `{ "standard": "ansi", "size": "1/4", "series": "UNC", "fit": "tapped" }` (`close`, `normal`, `loose` or `tapped`; `"head": "socket"` adds the counterbore for a socket head cap screw, `"head": "flat"` the countersink a flat head screw sits flush in), in the document's unit whichever standard it is, with counterbores or countersinks | `wall` (per position id, or the id of the sketch's point); a tapped hole's walls are also `thread`, and `design.clashes` leaves out a fastener's thread resting on them |
| `boss` | raises a sketch on a face | `side`, `end` |
| `pocket` | sinks a sketch into a face, a `distance`, `until` a face or `through` | `side`, `end` |
| `keyway`, `flat`, `ringGroove`, `knurl`, `spline`, `thread` | machine the one cylindrical face `on` names, `at` a distance along its axis from its start (the end the nearest world axis points away from; `flip` starts from the other): a `keyway` in a shaft or through a hub's bore, a `flat` `depth` deep, the groove a retaining ring sits in, a `knurl` (`straight`, `left`, `right` or `diamond`), `spline` teeth in a bore, a `thread` outside a shaft of its size or inside a bore drilled for its tap (`size` such as `"M8"` or `"1/4"` is found from the diameter when left out). `standard` picks the tables: `din` (DIN 6885 keys, DIN 471 and 472 rings, DIN 82 knurls by `pitch`, DIN 5480 splines by `module`) or `ansi` (B17.1 keys, B18.27 rings, B94.6 knurls by `diametralPitch`, B92.1 splines by `pitch` such as `"16/32"` and `teeth`), and for a thread `iso` or `ansi` (Unified, with `series` `UNC` or `UNF`, or `threadsPerInch`); `angle` turns a keyway or flat about the axis from world X (world Y on an axis along X); all sized for the face's diameter | `keyway`, `flat`, `groove`, `knurl`, `spline`, `thread` |
| `linearPattern`, `polarPattern` | repeats a body `count` times, or only the `features` it lists: see [Repeating chosen features](#repeating-chosen-features) | copies picked with `copy` |
| `mirror` | mirrors a body across a plane, or only the `features` it lists | the image is copy 1 |
| `pushPull` | moves a face of a body along its normal: out when `distance` is above 0, in when below; `mode` `extrude`, the default, sweeps one flat face straight and adds or cuts the swept solid, `offset` moves the faces themselves, flat or curved, the faces around them stretching to follow, and with a `count` the reference may name several faces | `end` (the moved faces, which keep their names), `side` (the faces an extrude sweeps out) |
| `removeFaces` | removes the faces a reference, or a list of them, names and closes the gap from the faces around them: a hole's wall fills the hole, a round sharpens its edge | keeps every name the faces that stay had |
| `freeformFace` | reshapes one face of a body by moving the control points of its surface, its edges and every other face staying where they are: see [Freeform faces](#freeform-faces) | `face`, beside the names the face had |
| `subd` | makes a smooth body from a subdivision cage: a solid from a cage that closes on itself, a surface body from one with a border: see [Subdivision bodies](#subdivision-bodies) | the cage's tags, `surface` where no tag holds the face (per cage face id) |
| `subdThicken` | makes a solid shell `thickness` thick of the cage of an earlier subd feature, `source`, which follows that cage as it changes: see [Thickened subdivision bodies](#thickened-subdivision-bodies) | `outer`, `inner`, `rim`, and the source cage's tags (per cage face id) |
| `transform` | moves a body: turns it `rotate` degrees about X, Y and Z through a `pivot`, then shifts it by `translate` | keeps every name it had |
| `import` | starts a body from a STEP, IGES or BREP asset pinned by its SHA-256; `child` takes one shape of a compound, such as one part of the shapes file `fromStep` writes | `face` (per index) |
| `operation` | calls any method of the package by its path, such as `"occt.shapes.shape.unifySameDomain"`, `"occt.parts.mechanical.gears.spurGear"`, `"occt.parts.mechanical.fasteners.iso.socketHeadCapScrew"` (or `fasteners.ansi` for an inch one), `"occt.parts.mechanical.springs.compressionSpring"` or `"occt.parts.mechanical.bearings.iso.ballBearing"`; a method that takes a `unit` builds in the document's, so leave `unit` out | the roles a part names, such as a gear's `tip`, `flank`, `root`, `bore`, `rim`, `start` and `end`, a screw's `head`, `recess`, `seat`, `shank`, `thread` and `end`, or a bearing's `bore`, `outside`, `innerStart`, `innerEnd`, `outerStart` and `outerEnd`; otherwise carried through history, otherwise `face`. `{ "expr": ... }` in `params` passes a number, or text such as a choice parameter's `"M8"` |
| `script` | runs code from an asset pinned by its SHA-256, outside the kernel, on bodies, references and values | the roles the script returns, otherwise `face` |
| `sheetPlate`, `sheetFlange` and the other `sheet` features | sheet metal: see [Sheet metal parts](#sheet-metal-parts) | `inside`, `outside`, `bend` and each call's own |

Features that make a solid start a body named by their id, or join the body they name with `"body": "<id>"` and `"join": "add"`, `"cut"` or `"intersect"`.

### How far an extrude goes

- **A distance** sweeps along the sketch's normal, or along `direction`; below 0 it goes the other way. `"symmetric": true` puts half of it on each side of the sketch, so a rib stays centred on its plane as it grows.
- **Through** needs no number: `"through": true` goes past the far side of the body, however large the body becomes. It is for an extrude that cuts or intersects a body, so `body` and `join` go with it.
- **Which way through goes.** It goes along the sketch's normal. A sketch on a face looks out of the body, so a cut into it is flipped: `{ "id": "bolts", "type": "extrude", "profile": "holes", "through": true, "flip": true, "body": "plate", "join": "cut" }`. With `"symmetric": true` it goes both ways.
- **A length of its own to each side:** `secondDistance`, above 0, makes a `distance` or a `through` also go that far to the other side of the sketch. It takes the place of `symmetric`.
- **Until a face.** `"until": { "of": "cover", "role": "start", "count": 1 }` ends the extrude where it meets that face, of any body made before it, and it follows the face when that moves. The face may be flat or curved, and it goes on past its own edges where the sketch is wider, so a rib can end at a slanted wall narrower than itself; a freeform face goes on only as far as its surface does. A round face stops the extrude where the body has it: a pin set down into a groove goes to the bottom of the groove.
- **Until the next faces.** `"untilNext": true` names no face: the extrude ends at the first faces of `body` that stop the whole of it, which can be several at once. It goes on round a face that stops only a part of it, such as a narrow shelf on the way to a wall. An extrude that adds to the body has to be stopped everywhere; one that cuts leaves out the parts of its sketch with nothing ahead.
- **Which way to a face goes.** Along the sketch's normal, as through does, and the other way with `flip`. An extrude that ends at a face goes one way only, so `symmetric` and `secondDistance` do not go with it.

### Where holes start

- **On a face:** `"on"` names one flat face of the body, and `at` gives x and y as a sketch on that face reads them. The holes go into the body, and each mouth opens clear of it.
- **On a plane or a frame:** `"on": { "plane": "XY", "offset": 20 }` or `"on": { "frame": { "origin": [0, 0, 20], "normal": [0, 0, 1], "direction": [1, 0, 0] } }`, for a hole no flat face can hold, such as one across a shaft. The holes start exactly there, against the normal, and leave what stands on the other side. `"flip": true` drills along the normal instead.
- This hole crosses a shaft lying along X, starting above it: `{ "id": "pin", "type": "hole", "body": "shaft", "on": { "plane": "XY", "offset": "radius + 1" }, "at": [[30, 0]], "diameter": 4 }`.
- **At the points of a sketch:** `"on": { "sketch": "places" }` drills at every one of the sketch's `points`, and `"on": { "sketch": "places", "points": ["left", "right"] }` only at those, so one sketch can place holes of several sizes and hold helper points too. The hole then takes no `at`. The holes go against the sketch's normal: into the body when the sketch lies on a face of it, where each mouth opens clear of the body unless that face has moved since. `"flip": true` drills along the normal.
- **Use a sketch when the places depend on each other.** These two holes stay level and `pitch` apart, one on each side of the origin, whatever `pitch` becomes: `{ "id": "places", "type": "sketch", "on": { "plane": "XY", "offset": 10 }, "points": [{ "id": "left", "at": [-20, 0] }, { "id": "right", "at": [20, 0] }], "constraints": [{ "type": "symmetric", "of": ["left", "right"], "about": "origin" }, { "type": "horizontal", "of": ["left", "right"] }, { "type": "distance", "of": ["left", "right"], "value": "pitch" }] }`, then `{ "id": "bolts", "type": "hole", "body": "plate", "on": { "sketch": "places" }, "fastener": { "size": "M6" } }`.

### Repeating chosen features

A pattern or a mirror repeats the whole body, copies fused together. With `features` it repeats only what those features did to the body: what they added is added again at each place, and what they cut away is cut again. This row of five slots leaves the plate itself as it is: `{ "id": "slots", "type": "linearPattern", "body": "plate", "features": ["slot"], "direction": [1, 0, 0], "spacing": "pitch", "count": 5 }`.

- **What can be listed:** earlier `extrude`, `revolve`, `sweep`, `loft`, `boss`, `pocket` and `hole` features of the same body that add to it or cut it, the one the body starts from included. One that ends at a face (`until`, `untilNext`) or intersects the body is refused: give it a distance. So is one the body was moved after, by a `transform` or a mirror that does not keep the original: repeat it first, then move.
- **List them in the order they were made.** The copies are added and cut in the order of the list, so a stud listed before the bore through it keeps the bore in each copy.
- **A grid is a row of a row:** list a pattern that has `features` itself. `{ "id": "grid", "type": "linearPattern", "body": "plate", "features": ["slot", "slots"], "direction": [0, 1, 0], "spacing": 12, "count": 3 }` repeats the first slot and its row, 15 slots in all.
- **Change the original, never a copy.** The copies follow the features listed, so a deeper slot is five deeper slots.
- **Holes repeat as they were drilled**, sinks and threads included. A copy of a hole on a face also opens everything above its mouth, so a copy that lands under something taller cuts up through it: start such a hole on a plane or a frame, which leaves what stands above. For holes of one size on one face, a single `hole` with many positions in `at` is simpler.

## References: naming faces and edges

A feature that acts on faces or edges stores a reference, never an index. Indexes change whenever the model changes; references follow the faces through every later feature.

- **A face reference** names the feature that made the faces and the role it made them in: `{ "of": "plate", "role": "side", "from": "base.east" }` is the side of `plate` swept from the sketch command `east` of the sketch `base`. `from` also takes the id of a hole's position, or of the sketch's point it is drilled at (`{ "of": "holes", "role": "wall", "from": "left" }`), or an imported face's index as text.
- **`count`** says how many faces the reference must find. A different number is an error, never a guess, so give it whenever you know it.
- **`copy`** picks copies of a pattern or a mirror: `{ "of": "row", "index": 2 }`, or `"index": "all"` for every copy and the original.
- **`filter`** narrows what the lineage found with a selector of `occt.select`: `{ "select": "facing", "direction": [0, 0, 1] }`, or `{ "select": "extreme", "direction": [1, 0, 0] }`. A filter's numbers and points may be expressions, like any other number in the document: `{ "select": "inBox", "corner": [0, "-length - 1", 0], "oppositeCorner": ["width", 1, "height"] }`. Prefer names over filters: a filter can move to a face that comes to win it after an edit.
- **An edge reference** names the edges between two sets of faces, and always has a `count`: `{ "between": [{ "of": "plate", "role": "end" }, { "of": "plate", "role": "side" }], "count": 4 }`. A `fillet` or a `chamfer` also takes a list of them, `"edges": [{ "between": ... }, { "between": ... }]`, for edges no two sets of faces have in common: one feature rounds them all with one radius, and rounds that meet at a corner blend there.

**Hints.** `design.withHints({ document })` writes onto every face reference what its faces are like (surface type, area, position and normal relative to the body, and the names of their neighbours). Hints change nothing while names resolve. When an edit loses a reference's faces (a sketch redrawn without its ids, an operation that keeps no history), `build({ document, rebind: "report" })` takes the faces most like the hint, when they stand clear of every other face, and reports the feature `rebound`; the default, `rebind: "never"`, fails the feature and lists those faces as `repairs`. Write them when a document is saved; an agent writing a document by hand can leave them out.

## Freeform faces

`freeformFace` reshapes one face of a body by moving the control points of the surface it lies on, into a dome, a dip or a swell. The face's edges and every other face of the body stay where they are, so the body stays closed. The feature is experimental, as the format is.

```json title="domed-lid.design.json"
{
  "$schema": "https://git-cdn.bitbybit.dev/v1.8.3/schemas/design-document/experimental.json",
  "schemaVersion": 1,
  "meta": { "name": "Domed lid" },
  "parameters": {
    "width": { "value": 60, "min": 30, "max": 120 },
    "depth": { "value": 40, "min": 20, "max": 80 },
    "rise": { "value": 6, "min": 0, "max": 15 }
  },
  "features": [
    {
      "id": "outline", "type": "sketch", "on": { "plane": "XY" },
      "pen": [
        { "type": "hLine", "id": "front", "length": "width" },
        { "type": "vLine", "id": "right", "length": "depth" },
        { "type": "hLine", "id": "back", "length": "-width" },
        { "type": "close", "id": "left" }
      ]
    },
    { "id": "lid", "type": "extrude", "profile": "outline", "distance": 8 },
    {
      "id": "dome", "type": "freeformFace", "body": "lid", "face": { "of": "lid", "role": "end" },
      "counts": [6, 6],
      "moves": [
        { "at": [2, 2], "by": [0, 0, "rise"] }, { "at": [2, 3], "by": [0, 0, "rise"] },
        { "at": [3, 2], "by": [0, 0, "rise"] }, { "at": [3, 3], "by": [0, 0, "rise"] }
      ]
    }
  ],
  "parts": [{ "id": "lid", "body": "lid" }]
}
```

- **The face** is one face whose edges run along the sides of its surface, such as the end of an extruded rectangle or a side of a box; a face that a hole or a cut trims is refused. Flat, cylindrical and other faces are read as a NURBS surface of the same shape first. A sheet body's faces stay flat or bent, so a freeform face refuses a sheet body.
- **The net.** The surface is a grid of control points, rows along its first direction and columns along its second. `degree` (`[3, 3]` when left out) and `counts` raise its degree and its number of rows and columns; neither changes its shape, and neither lowers the net, so a value below its own keeps it. A flat face reads as four rows and four columns at degree 3, every one held at tangent continuity, so give it `counts` of at least 5 (7 at curvature) to leave points to move; at position its four inner points move as they are. `occt.shapes.face.nurbsSurfaceOf` reads a face's net and `nurbs.surface` refines it, so a script can look at the points before a document names them.
- **Moves** shift control points: `{ "at": [row, column], "by": [x, y, z] }`, rows and columns counted from 0 in the raised net, `by` along the world axes in the document's unit. Every number may be an expression. A move keeps its point when a parameter resizes the body upstream, because the counts are fixed in the document.
- **Points added after moves.** `refinedThrough` lists, oldest first, the nets the face was refined through before `degree` and `counts`, each `{ "degree": [3, 3], "counts": [6, 6] }` with either left out. Each is raised and refined from the one before, then the face's own `degree` and `counts` apply. A net refined to 9 rows through 6 places its points differently from one refined to 9 straight away, so an editor that adds points after some were moved lists the net the moves were made on, carries the moves into the new net and keeps the face's shape exactly.
- **Continuity at the edges.** `position` keeps the face's edges; `tangent`, the default, also keeps its slope across them, so it meets its neighbours without a crease; `curvature` keeps how it bends across them too. Each holds the rows next to an edge, one for position, two for tangent and three for curvature, and a move of a held point is refused with the row and column it names. `sides` sets one side apart from `continuity`: `uStart` (row 0), `uEnd` (the last row), `vStart` (column 0) and `vEnd` (the last column). A surface that closes on itself, as a cylinder's wall does around its axis, has no sides in that direction, so only the sides it has are held.
- The four moves of the lid lift the middle control points of its top by `rise`, and the surface follows them, rising a little less. Tangent at every edge, the dome leaves the walls without a crease, and at a `rise` of 0 the lid is the plain block.
- The reshaped face keeps the names it had and adds the role `face`: `{ "of": "dome", "role": "face" }`.

## Subdivision bodies

`subd` makes a smooth body from a cage: a few points joined into faces, as `subd.create` makes one. The body follows the smooth surface the cage gives, which rounds every edge and corner of the cage unless a crease holds it. Its faces are NURBS faces meeting smoothly, so fillets, holes, booleans and STEP files treat it as any other body. The feature is experimental, as the format is.

```json title="soap-bar.design.json"
{
  "$schema": "https://git-cdn.bitbybit.dev/v1.8.3/schemas/design-document/experimental.json",
  "schemaVersion": 1,
  "meta": { "name": "Soap bar" },
  "parameters": {
    "length": { "value": 90, "min": 50, "max": 140 },
    "width": { "value": 60, "min": 30, "max": 90 },
    "height": { "value": 30, "min": 15, "max": 50 },
    "flat": { "value": 2, "min": 0, "max": 4 }
  },
  "features": [
    {
      "id": "bar", "type": "subd",
      "cage": {
        "points": [
          [0, 0, 0], ["length", 0, 0], ["length", "width", 0], [0, "width", 0],
          [0, 0, "height"], ["length", 0, "height"], ["length", "width", "height"], [0, "width", "height"]
        ],
        "faces": [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]],
        "creases": [
          { "a": "p0", "b": "p1", "sharpness": "flat" }, { "a": "p1", "b": "p2", "sharpness": "flat" },
          { "a": "p2", "b": "p3", "sharpness": "flat" }, { "a": "p3", "b": "p0", "sharpness": "flat" }
        ],
        "tags": { "base": ["f0"], "top": ["f1"] }
      }
    }
  ],
  "parts": [{ "id": "bar", "body": "bar" }]
}
```

- **The cage.** `points` are its corners, each coordinate a number or an expression, and `faces` lists each face's points by their positions in `points`, counterclockwise seen from outside. A face has three points or more, and an edge belongs to one face or two. Points are named `p0`, `p1` and on, faces `f0`, `f1` and on, unless `pointIds` and `faceIds` name them. In a script, `subd.create` makes cages of boxes, cylinders, spheres, tori and grids, and `subd.limit.toMesh` shows the surface one gives before a document holds it.
- **Closed or with a border.** A cage whose every edge belongs to two faces makes a solid, which starts a body or joins the one `body` names with `join`, as `extrude` does. A cage with a border makes a surface body: it only starts one, and a `body` beside it is refused.
- **Construction cages.** With `"construction": true` the feature makes no body: its cage only feeds the features that take one, such as `subdThicken`, and a `body` beside it is refused, as is a reference to its faces.
- **Creases and corners.** `creases` hold edges sharp: `{ "a": "p0", "b": "p1", "sharpness": 2 }` names the edge between two points by their ids, and `sharpness`, a number from 0 to 10 or an expression, is how many levels of subdivision it stays sharp for: 1 to 4 round it tightly, 10 keeps it sharp. The faces follow a sharpness of at most 5, or 6 when some face of the cage has other than four sides, and of 10; one between is refused. `corners` lists the ids of points the surface passes through.
- **Continuity and levels.** `continuity` is `tangent`, the default, faces meeting without a kink across the cage's smooth edges, or `position`, faces only touching. At a point in `corners`, or one where three or more borders and creases of sharpness 10 meet, the surface has a corner, and the faces next to it only touch; so do the faces round a point on only two edges. `levels` is how many times the cage is subdivided before its faces are made, at most 5: the fewest the continuity and the creases need when left out, and fewer than those are refused. More follow the smooth surface more closely, with more control points in each face.
- **Faces and their names.** A cage of four-sided faces makes one face for each cage face. When some face has three sides or more than four, every cage face is split into one face per corner. Each face is named by the tags holding its cage face, `{ "of": "bar", "role": "top" }`, or `surface` where no tag does, and from its cage face's id, `{ "of": "bar", "role": "surface", "from": "f2" }`; a split face also from its corner's, `"f2.0"` for the first corner of `f2`. A tag is named as a role is: a letter or `_`, then letters, digits, `_` or `-`, and not `surface`, which names the faces no tag holds.
- **Shaping.** The faces follow the cage, so they are shaped by moving its points: a `freeformFace` on one of them is refused. `symmetry`, `{ "origin": [x, y, z], "normal": [x, y, z] }`, records the plane the cage is meant to mirror about, for the tools that edit it. `build({ document, cages: true })` also lists the cage of each feature that makes one as the build read it, every value a number, so a tool can edit the shape it sees.
- **Texture coordinates.** `uvs` gives the cage texture coordinates, as cages carry them in a script: `{ "coordinates": [[u, v], ...] }` with one pair per point, in the order of `points`, or with `"faces"` listing for each face the positions of its corners' pairs in `coordinates`, for a texture with seams; v runs down the image, as glTF reads it. They are numbers, never expressions. `subdThicken` carries them into the cage it makes, and `cages: true` lists them with the cage.
- In the soap bar, `flat` sharpens the four edges round the base: at 0 the bar is rounded evenly all over, and the sharper they are, the flatter it sits. Its top is `{ "of": "bar", "role": "top" }` and its base `{ "of": "bar", "role": "base" }`.

## Thickened subdivision bodies

`subdThicken` makes a solid of the cage of an earlier subd feature, `source`, thickened into a shell: a second skin `thickness` away from the cage's smooth surface, joined to it along the cage's border by a rim. The solid follows the source's cage: move its points, and the next build thickens the cage as it now is. The feature is experimental, as the format is.

```json title="planter.design.json"
{
  "$schema": "https://git-cdn.bitbybit.dev/v1.8.3/schemas/design-document/experimental.json",
  "schemaVersion": 1,
  "meta": { "name": "Planter" },
  "parameters": {
    "width": { "value": 120, "min": 60, "max": 200 },
    "height": { "value": 100, "min": 50, "max": 160 },
    "wall": { "value": 4, "min": 2, "max": 8 }
  },
  "features": [
    {
      "id": "form", "type": "subd", "construction": true,
      "cage": {
        "points": [
          [0, 0, 0], ["width", 0, 0], ["width", "width", 0], [0, "width", 0],
          [0, 0, "height"], ["width", 0, "height"], ["width", "width", "height"], [0, "width", "height"]
        ],
        "faces": [[0, 3, 2, 1], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]],
        "tags": { "base": ["f0"] }
      }
    },
    { "id": "planter", "type": "subdThicken", "source": "form", "thickness": "wall" }
  ],
  "parts": [{ "id": "planter", "body": "planter" }]
}
```

- **The source.** `source` names an earlier subd feature whose cage has a border; a closed cage is refused, since a `shell` hollows a closed body. A source made a construction gives its cage to the thickening alone; one that is not leaves its surface body beside the solid. Its tags may not be named `outer`, `inner` or `rim`, and one document thickens cages of at most 100000 faces in all.
- **Thickness and side.** `thickness`, a number or an expression above 0, is how far apart the two skins lie. `side` is where the second skin grows: `inside`, the default, behind the cage's faces, so the cage's surface stays the outside; `outside`, on the side they face; `both`, half each way. The second skin copies the first, its creases and held points too, so where the surface bends tighter than the thickness it thins the wall or folds over itself: keep the thickness under the tightest bend, or set `evenThickness` to `true` (false when left out). Then the second skin keeps creases and held points only along its border, and is held as near `thickness` from the first as its cage allows, also round a rib or a corner narrower than twice the wall; where it stays off, the feature's report says how far, and a finer cage brings it closer. It takes longer to build, a cage too large to fit is refused at `evenThickness`, and a program exported from the document copies the first skin instead.
- **The rim.** `rimSharpness`, 10 when left out, keeps the rim's edges and corners sharp, for a clean cut edge; 0 rounds the rim over. As for creases, the faces follow a sharpness of at most 5, or 6 when some face of the cage has other than four sides, and of 10; one between is refused.
- **A rim loop.** `rimLoop`, a number or an expression above 0, runs a loop of points that far in from the cage's border on both skins before it is thickened, so the skins keep their shape nearer the rim rather than curving toward it from the last row of points (no loop when left out). Its points are named after the border points they come from, `"p3.i"`, and the faces between it and the border after the face they came from, `"f2.i1"`, with its copy `"f2.i1.t"` and the rim face beside it `"f2.i1.r0"`; those faces keep that face's tags and its skin's role. A loop as wide as the faces beside the border is refused.
- **Faces and their names.** The skin on the cage's faces and its copy are named `outer` and `inner`, `outer` for the one outside, and the rim `rim`; the faces from the source's cage also keep its tags. Each is named from its cage face's id: a face on the cage's own side from the source's id, `"f2"`, its copy in the other skin as `"f2.t"`, and a rim face from the face whose border edge it closes and that edge's place among the face's sides, `"f2.r2"` for the edge from its third point to its fourth.
- **Joins and shaping.** The solid is always closed, so it starts a body or joins the one `body` names, as `extrude` does; `continuity` and `levels` are as for `subd`. Its faces follow the source's cage, so a `freeformFace` on one is refused: move the source cage's points.
- In the planter, the cage is an open box, which the smooth surface rounds into a tub, and `wall` thickens it inward. Its base is `{ "of": "planter", "role": "base" }`, its rim `{ "of": "planter", "role": "rim" }`.

## Sheet metal parts

A sheet body is a solid of one thickness whose flat regions are joined by bends, as a shop folds it from a flat blank. It carries a record that names its regions and bends, which every later sheet feature reads. Each sheet feature is one call of `occt.fabrication.sheetMetal`, under the same names and inputs; `describe` an operation in the MCP to read every input it takes. The sheet features are experimental, as the format is.

- **Start a sheet body** with `sheetPlate` (the face a closed sketch draws), `sheetContour` (an open outline of straight lines run `length` along `direction`, the sketch's normal when left out, every corner a bend), `sheetLoft` (between two sketches, `bent` into `facetsPerBend` facets or `formed` smooth) or `sheetSweep` (an open outline carried along a path of straight segments). The body is named by the feature's id.
- **Change it** with the features below, each naming the sheet body as `body`. Every edge or face they take is a reference, as for any feature; the inside face a flange, a hem or a join starts from is the one its edge lies on, so name only the edge.
- **Settings cascade.** A document's `sheet` block holds the defaults of every sheet it starts: `thickness`, `bendRadius` (the thickness when left out), `kFactor` or a `bendTable` of rows, `relief`, `reliefWidth` and `reliefDepth` beside a partial bend, `cornerRelief` and `cornerReliefSize` where two bends meet at a corner (mitred flanges, or a flange or hem whose end reaches a bend already in the body), and the shop's `minimumFlange` and `minimumRadius`. A material with a `sheet` block is a gauge: a start feature that names it as `gauge` (text, or `{ "expr": ... }` so a choice parameter switches gauges) takes its settings over the document's, and its own settings win over both. The part then takes the gauge as its material when it names none, so it has a mass. Later features inherit the settings from the record; `bendRadius`, `kFactor` and the relief may be given on one feature for it alone, and a flange on one edge or a hem may give `startCornerRelief`, `endCornerRelief` and their sizes for the corners at its edge's first and last point.
- **Numbers from a DIN 6935 drawing.** An angle here is how far a bend turns from flat, 180 minus the opening angle a DIN drawing gives, and `kFactor` is a share of the whole thickness, half of DIN's k. Work the numbers out before they go into the document: `engineering.sheetMetal.bends.din` gives the K-factor by DIN's formula or from a compensation value, and a flange's `length` from a DIN leg, which DIN measures to the outside of the bend below an opening of 90 degrees.
- **What ends a sheet body.** `transform`, and `mirror` with `"keepOriginal": false`, move the record with the shape, so sheet features may follow them; a mirror's image is copy 1, as for any body. Any other feature (a `boolean`, a `fillet`, a `hole`, a `mirror` that keeps the original) leaves a solid no record describes: the report says so, and a sheet feature after it is refused. Cut holes with `sheetCut`.
- **The built part** carries `sheet`: its `record`, `thickness`, the number of `bends` and its `gauge`. `{ shape: part.shape, record: part.sheet.record, roles: {}, frames: {} }` is a part `occt.fabrication.sheetMetal` takes, so `bendLines`, `colorByKind` and `check` work on it.

| Feature | Call | Faces it names |
|---|---|---|
| `sheetPlate` | `plate` | `walls` (per sketch command), `inside`, `outside` |
| `sheetContour`, `sheetLoft`, `sheetSweep` | `contour`, `loft`, `sweep` | `start`, `end`, `sides`; `seam`, `reliefs` for a loft; `mitres` for a sweep |
| `sheetFlange` | `flange` for an edge reference of count 1, `flanges` for several edges of one inside face, mitred | `end`, `sides`, `legEnds`, `reliefs`, `rim.1`...; `corners` where an end meets a bend already in the body; with an `outline`, `rim` (per sketch command); for several, `corners` and each flange's own, `1.end`, `2.legEnds` and on, in the order of the edges |
| `sheetHem` | `hem`: `closed`, `open` with a `gap`, `teardrop`, `rolled`, `double` | as a flange's |
| `sheetBend` | `bend`: a fold along a `line` of two points on the face's plane, at any angle to the outline; with an `offset`, a jog | `moved` |
| `sheetLance` | `lance`: a tongue `depth` long cut free beside the hinge `line` and bent out | `walls` |
| `sheetJoin` | `join`: the body's `edge` to the `edge` of the sheet body `to` names, which is used up | `reliefs` |
| `sheetCloseCorner` | `closeCorner`: the `ends` of two flanges extended to meet, `overlap`, `underlap` or `butt`, a `gap` apart | none of its own |
| `sheetRip` | `rip` along a `line` across a region's inside `face`, or `ripEdge` along an `edge` where two regions meet | `walls` |
| `sheetTab` | `tab`: the face a sketch draws on a region's inside or outside face, added to it | `walls` |
| `sheetCut` | `cut`: every outline a sketch draws, through the sheet or a `depth` deep | `walls`, `floors` |
| `sheetRoundCorners` | `roundCorners` of one region's outline, `round` or `bevel`: every corner of a `kind`, or only the `corners` listed, each a point at it or the edge reference of its edge through the thickness | `rounds` |
| `sheetForm` | `form`: dimples, louvers, bridges or extruded holes at `points`, embosses or beads along a sketch's outlines | `forms`, and each form's `<id>.1` and on |
| `sheetGusset` | `gusset` across the one bend `across` names, at `positions` along it | `forms`, and each gusset's `<id>.1` and on |

**Names a sheet adds.** Every region's sheet faces are `inside` and `outside`, every bend's faces `bend`, with `bend.inner`, `bend.outer` and `bend.ends`. `from` picks one region or bend by its name in the record: a feature's first region is named by its id, the next `<id>.2` and on, its bends `<id>.b1` and on. So `{ "of": "lip", "role": "inside" }` is the flange `lip`'s inside face, `{ "of": "lip", "role": "bend" }` its bend, and `{ "of": "channel", "role": "inside", "from": "channel.2" }` the second segment of a contour. A plate's `walls` carry the sketch command of their edge, so an edge of the plate is the one between its inside face and that wall: `{ "between": [{ "of": "base", "role": "inside" }, { "of": "base", "role": "walls", "from": "outline.back" }], "count": 1 }`. A flange's free edge lies between its `inside` and its `end`. A flange whose last run an `outline` sketch draws (in the plane z 0, x along the edge, y from the bend, its one straight bottom run on y 0) names the face along each of the outline's other edges `rim`, with the sketch command of its edge, as a plate's walls: `{ "of": "lip", "role": "rim", "from": "tab.top" }` stays on the top whatever corners are added before it, where `rim.1`, `rim.2` and on count the outline's edges in order and shift. The face along an edge no command with an id drew, such as a `filletCorner`'s arc, is only `rim`, and `validate` refuses a `rim` of a flange without an `outline`. The record keeps `inside` and `outside` on the faces each region holds, even where a fold moves part of a region away. A role a sheet feature never names is a problem `validate` reports.

A shelf tray: a back wall with a closed hem along its top, a slanted front lip that stops short of the corners, with obround reliefs, and a gauge a choice parameter switches:

```json title="tray.design.json"
{
  "$schema": "https://git-cdn.bitbybit.dev/v1.8.3/schemas/design-document/experimental.json",
  "schemaVersion": 1,
  "meta": { "name": "Shelf tray" },
  "parameters": {
    "width": { "value": 160, "min": 60, "unit": "mm" },
    "depth": { "value": 90, "min": 40, "unit": "mm" },
    "height": { "value": 30, "min": 12, "unit": "mm" },
    "stock": { "type": "choice", "value": "steel1", "options": [{ "value": "steel1" }, { "value": "steel2" }] }
  },
  "materials": [
    { "id": "steel1", "density": 7850, "sheet": { "thickness": 1, "bendRadius": 1, "kFactor": 0.42 }, "appearance": { "color": "#9aa3ad", "metallic": 0.7, "roughness": 0.4 } },
    { "id": "steel2", "density": 7850, "sheet": { "thickness": 2, "bendRadius": 2, "kFactor": 0.44 }, "appearance": { "color": "#8a939d", "metallic": 0.7, "roughness": 0.4 } }
  ],
  "features": [
    {
      "id": "outline", "type": "sketch", "on": { "plane": "XY" }, "start": ["-width / 2", "-depth / 2"],
      "pen": [
        { "type": "hLine", "id": "front", "length": "width" },
        { "type": "vLine", "id": "right", "length": "depth" },
        { "type": "hLine", "id": "back", "length": "-width" },
        { "type": "close", "id": "left" }
      ]
    },
    { "id": "base", "type": "sheetPlate", "profile": "outline", "gauge": { "expr": "stock" } },
    {
      "id": "rear", "type": "sheetFlange", "body": "base", "angle": 90, "length": "height",
      "edges": { "between": [{ "of": "base", "role": "inside" }, { "of": "base", "role": "walls", "from": "outline.back" }], "count": 1 }
    },
    {
      "id": "lip", "type": "sheetFlange", "body": "base", "angle": 60, "length": "height / 2", "extentStart": 10, "extentEnd": 10, "relief": "obround",
      "edges": { "between": [{ "of": "base", "role": "inside" }, { "of": "base", "role": "walls", "from": "outline.front" }], "count": 1 }
    },
    {
      "id": "hem", "type": "sheetHem", "body": "base", "style": "closed", "length": 8,
      "edge": { "between": [{ "of": "rear", "role": "inside" }, { "of": "rear", "role": "end" }], "count": 1 }
    }
  ],
  "parts": [{ "id": "tray", "name": "Shelf tray", "body": "base", "properties": { "partNumber": "TRAY-{width}x{depth}" } }]
}
```

- The plate's walls carry their sketch commands, so `outline.back` names the back edge whichever size the parameters give.
- `rear` and `lip` flange the back and the front; the lip's extents stop it 10 short of each end, and its `relief` notches the plate there.
- The hem folds the rear wall's free edge, the edge between `rear`'s `inside` and its `end`.
- `build({ document, parameters: { stock: "steel2" } })` builds the tray in the thicker gauge, with its bend radius and K-factor, and its mass.

An offset bracket: a foot flanged down at one end, and a fold across the strap at an angle; give `rise` a value and the same fold becomes a jog, two bends that land the far end parallel to the strap, `rise` above it:

```json title="offset-bracket.design.json"
{
  "$schema": "https://git-cdn.bitbybit.dev/v1.8.3/schemas/design-document/experimental.json",
  "schemaVersion": 1,
  "meta": { "name": "Offset bracket" },
  "parameters": {
    "length": { "value": 120, "min": 60, "unit": "mm" },
    "width": { "value": 40, "min": 20, "unit": "mm" },
    "lean": { "value": 20, "min": 0, "max": 40, "unit": "deg" },
    "rise": { "value": 0, "min": 0, "max": 20, "unit": "mm" }
  },
  "sheet": { "thickness": 2, "bendRadius": 2, "kFactor": 0.44 },
  "features": [
    {
      "id": "outline", "type": "sketch", "on": { "plane": "XY" }, "start": [0, 0],
      "pen": [
        { "type": "hLine", "id": "bottom", "length": "length" },
        { "type": "vLine", "id": "end", "length": "width" },
        { "type": "hLine", "id": "top", "length": "-length" },
        { "type": "close", "id": "start" }
      ]
    },
    { "id": "strap", "type": "sheetPlate", "profile": "outline" },
    {
      "id": "foot", "type": "sheetFlange", "body": "strap", "angle": 90, "length": 15, "direction": "down",
      "edges": { "between": [{ "of": "strap", "role": "inside" }, { "of": "strap", "role": "walls", "from": "outline.start" }], "count": 1 }
    },
    {
      "id": "kink", "type": "sheetBend", "body": "strap", "face": { "of": "strap", "role": "inside" },
      "line": [["length * 2 / 3", -10, 0], ["length * 2 / 3 + (width + 20) * tan(lean)", "width + 10", 0]],
      "angle": 45, "offset": "rise", "fixed": "right"
    }
  ]
}
```

- A fold's `line` runs through two points on the plane of the region's inside face and may cross its outline at any angle; let it reach past the outline. `fixed` is the side of the line that stays: `left`, the default, is the side the region's normal (from its inside face through the material) crossed with the line's direction points to, and `right` the other. Here `right` keeps the strap's start, with its foot, where it is.
- `angle` is the fold's angle from flat and `direction` `up` (the default) rises the way the inside face looks; a fold lays out the band it bends at the sheet's K-factor.
- The side that stays keeps the region's name, and the side that moves becomes a region named by the fold's id (a jog's two, `<id>` and `<id>.2`). A later fold names the region its line crosses: here `{ "of": "strap", "role": "inside" }` on the side that stayed, `{ "of": "kink", "role": "inside" }` on the side that moved. A line that does not cross the region named is refused, since it does not split it in two.

A corner of two plates drawn where they lie, joined with one bend, with a slot cut through the floor and its free corners rounded:

```json title="joined-corner.design.json"
{
  "$schema": "https://git-cdn.bitbybit.dev/v1.8.3/schemas/design-document/experimental.json",
  "schemaVersion": 1,
  "meta": { "name": "Joined corner" },
  "parameters": {
    "size": { "value": 60, "min": 30, "unit": "mm" },
    "wall": { "value": 20, "min": 10, "unit": "mm" },
    "slot": { "value": 24, "min": 4, "unit": "mm" }
  },
  "sheet": { "thickness": 2, "bendRadius": 3 },
  "features": [
    {
      "id": "floorOutline", "type": "sketch", "on": { "plane": "XY" }, "start": [0, "-size"],
      "pen": [
        { "type": "hLine", "id": "front", "length": "size" },
        { "type": "vLine", "id": "side", "length": "size" },
        { "type": "hLine", "id": "back", "length": "-size" },
        { "type": "close", "id": "hinge" }
      ]
    },
    { "id": "floor", "type": "sheetPlate", "profile": "floorOutline", "side": "front" },
    {
      "id": "wallOutline", "type": "sketch", "on": { "frame": { "origin": [0, 5, 0], "normal": [0, 1, 0], "direction": [1, 0, 0] } }, "start": [0, 10],
      "pen": [
        { "type": "hLine", "id": "near", "length": "size" },
        { "type": "vLine", "id": "right", "length": "wall" },
        { "type": "hLine", "id": "far", "length": "-size" },
        { "type": "close", "id": "left" }
      ]
    },
    { "id": "wall", "type": "sheetPlate", "profile": "wallOutline", "side": "front" },
    {
      "id": "corner", "type": "sheetJoin", "body": "floor",
      "edge": { "between": [{ "of": "floor", "role": "inside" }, { "of": "floor", "role": "walls", "from": "floorOutline.back" }], "count": 1 },
      "to": { "body": "wall", "edge": { "between": [{ "of": "wall", "role": "inside" }, { "of": "wall", "role": "walls", "from": "wallOutline.near" }], "count": 1 } }
    },
    {
      "id": "slotOutline", "type": "sketch", "on": { "plane": "XY" }, "start": ["size / 2 - slot / 2", "-size / 2 - 4"],
      "pen": [
        { "type": "hLine", "length": "slot" },
        { "type": "vLine", "length": 8 },
        { "type": "hLine", "length": "-slot" },
        { "type": "close" }
      ]
    },
    { "id": "slot", "type": "sheetCut", "body": "floor", "face": { "of": "floor", "role": "inside" }, "profile": "slotOutline" },
    { "id": "corners", "type": "sheetRoundCorners", "body": "floor", "face": { "of": "floor", "role": "inside" }, "size": 6, "kind": "convex" }
  ]
}
```

- Each plate is a sheet body of its own until `sheetJoin` joins the wall to the floor with one bend of the floor's radius; the wall is used up, and the part is the floor's body.
- The slot is drawn on the floor's plane, and `sheetCut` cuts every outline its sketch draws. On a face off the main planes, put the sketch `on` the face itself, `"on": { "face": { "of": "floor", "role": "inside" } }`, so it lies exactly on it. A profile within a hundredth of the thickness of the face's plane, parallel to it or tilted a hair, is put onto it; one farther off is refused, saying how far it lies. On a flat face, a profile on its plane that overlaps none of the face (drawn where a flange used to be, say, or past the outline) is refused too, rather than reporting a cut that took nothing.
- `sheetRoundCorners` rounds the floor's convex corners; the corners where a side runs into a bend are left as they are. To round only some, list them in `corners` in place of `kind`: `"corners": [{ "between": [{ "of": "floor", "role": "walls", "from": "floorOutline.front" }, { "of": "floor", "role": "walls", "from": "floorOutline.side" }], "count": 1 }]` names the corner where those two walls meet wherever the parameters put it, and a point names the corner nearest it, within a tenth of the thickness.

A flange folded again across its run at a slant. A flange's `profile` adds bends parallel to its first; a second bend at any other angle is a `sheetBend` across the flange's inside face:

```json title="skewed-flange.design.json"
{
  "$schema": "https://git-cdn.bitbybit.dev/v1.8.3/schemas/design-document/experimental.json",
  "schemaVersion": 1,
  "meta": { "name": "Skewed flange" },
  "parameters": {
    "width": { "value": 80, "min": 40, "max": 100, "unit": "mm" },
    "depth": { "value": 50, "min": 20, "unit": "mm" },
    "height": { "value": 40, "min": 30, "unit": "mm" },
    "thickness": { "value": 2, "min": 1, "max": 3, "unit": "mm" },
    "skew": { "value": 10, "min": 0, "max": 10, "unit": "deg" }
  },
  "sheet": { "thickness": "thickness", "bendRadius": "thickness" },
  "features": [
    {
      "id": "outline", "type": "sketch", "on": { "plane": "XY" }, "start": [0, 0],
      "pen": [
        { "type": "hLine", "id": "front", "length": "width" },
        { "type": "vLine", "id": "right", "length": "depth" },
        { "type": "hLine", "id": "back", "length": "-width" },
        { "type": "close", "id": "left" }
      ]
    },
    { "id": "base", "type": "sheetPlate", "profile": "outline" },
    {
      "id": "lip", "type": "sheetFlange", "body": "base", "angle": 90, "length": "height",
      "edges": { "between": [{ "of": "base", "role": "inside" }, { "of": "base", "role": "walls", "from": "outline.back" }], "count": 1 }
    },
    {
      "id": "tip", "type": "sheetBend", "body": "base", "face": { "of": "lip", "role": "inside" }, "angle": 45,
      "line": [
        [-10, "depth - thickness", "height * 0.6 + (width / 2 + 10) * tan(skew)"],
        ["width + 10", "depth - thickness", "height * 0.6 - (width / 2 + 10) * tan(skew)"]
      ]
    }
  ]
}
```

- The lip rises from the back edge, so its inside face is the plane `y = depth - thickness`, and the fold's `line` lies in that plane, reaching past both ends of the lip.
- The line falls `skew` degrees across the lip's run, so `tip`'s bend leans `skew` degrees off the lip's; at `skew` 0 the two bends are parallel, as a `profile` would make them.
- The part of the lip the fold moves becomes a region named `tip`, as for any fold, and the part beside the lip's first bend keeps `lip`.

A tray corner closed tight, with a port cut through a flange off the main planes:

```json title="closed-corner.design.json"
{
  "$schema": "https://git-cdn.bitbybit.dev/v1.8.3/schemas/design-document/experimental.json",
  "schemaVersion": 1,
  "meta": { "name": "Closed corner" },
  "parameters": {
    "width": { "value": 80, "min": 40, "unit": "mm" },
    "depth": { "value": 50, "min": 30, "unit": "mm" },
    "height": { "value": 25, "min": 20, "unit": "mm" },
    "portRadius": { "value": 4, "min": 2, "max": 5, "unit": "mm" }
  },
  "sheet": { "thickness": 2, "bendRadius": 2 },
  "features": [
    {
      "id": "outline", "type": "sketch", "on": { "plane": "XY" }, "start": [0, 0],
      "pen": [
        { "type": "hLine", "id": "front", "length": "width" },
        { "type": "vLine", "id": "right", "length": "depth" },
        { "type": "hLine", "id": "back", "length": "-width" },
        { "type": "close", "id": "left" }
      ]
    },
    { "id": "base", "type": "sheetPlate", "profile": "outline" },
    {
      "id": "back", "type": "sheetFlange", "body": "base", "angle": 90, "length": "height", "extentStart": 10,
      "edges": { "between": [{ "of": "base", "role": "inside" }, { "of": "base", "role": "walls", "from": "outline.back" }], "count": 1 }
    },
    {
      "id": "side", "type": "sheetFlange", "body": "base", "angle": 90, "length": "height", "extentEnd": 10,
      "edges": { "between": [{ "of": "base", "role": "inside" }, { "of": "base", "role": "walls", "from": "outline.right" }], "count": 1 }
    },
    {
      "id": "corner", "type": "sheetCloseCorner", "body": "base", "gap": 0,
      "ends": [
        { "of": "back", "role": "legEnds", "filter": { "select": "extreme", "direction": [1, 0, 0] }, "count": 1 },
        { "of": "side", "role": "legEnds", "filter": { "select": "extreme", "direction": [0, 1, 0] }, "count": 1 }
      ]
    },
    {
      "id": "portSketch", "type": "sketch", "on": { "face": { "of": "back", "role": "inside" }, "origin": ["width / 2", "depth", "height / 2"] },
      "pen": [{ "type": "circle", "id": "hole", "centre": [0, 0], "radius": "portRadius" }]
    },
    { "id": "port", "type": "sheetCut", "body": "base", "face": { "of": "back", "role": "inside" }, "profile": "portSketch" }
  ]
}
```

- `extentStart` and `extentEnd` stop the two flanges 10 short of the corner they share, and `sheetCloseCorner` extends both legs' ends until they meet: each end is the flange's `legEnds` narrowed to the one furthest toward the other flange.
- With `gap` 0 the legs meet tight, the one-piece corner a welded corner would give, made without a weld; a `gap` above 0 leaves a slot that wide, and `kind` (`overlap`, the default, `underlap`, or `butt`, which needs a `gap` above 0) says which leg covers the other's end.
- The port's sketch lies `on` the back flange's inside face, its origin where `origin` meets that face square on, halfway up the flange, so the port stays on the flange's flat, clear of its bend and its top, through the ranges its parameters allow. A sketch on a main plane would have to be placed on the flange's plane by hand, and would leave it when `depth` changes.

## Script features

A script feature carries what a generator knows, such as "a gear of 14 teeth", as one step of the document instead of the hundred commands it expands to.

- **The code is an asset** pinned by its SHA-256, given to the build in `assets` as an import's file is: `{ "id": "gear", "type": "script", "script": "gearCode", "params": { "teeth": 14, "on": { "faces": { "of": "hub", "role": "end", "count": 1 } } } }`.
- **The code is the body of an async function** given `inputs` (the params, with bodies as shapes, references as indexes and expressions as numbers) and `occt` (the OCCT API). It returns a shape, or `{ shape, roles }` naming faces by role, so later features refer to them as they do to any feature's faces: `{ "of": "gear", "role": "tooth" }`.
- **The kernel runs no code.** `design.build` reports the feature `pending` and lists what it would run on; `design.buildWithScripts` runs each script and builds again until nothing waits. Run only documents whose scripts you trust.

## Parts, materials and looks

- **A part** is a body the document delivers, under a stable `id`: `{ "id": "bracket", "body": "plate", "material": "aluminium" }`. A body no part names is construction geometry. Without `parts`, every body that is not used up is a part.
- **A material** carries `density` in kilograms per cubic metre (so the build reports mass), a `standard`, an `appearance` and `properties`. A part's `material` may be `{ "expr": "..." }`, so a choice parameter can pick it.
- **Looks**: `color` and `edgeColor` as `#rrggbb` in sRGB, `metallic`, `roughness`, `opacity`, `emissive` and `emissiveStrength`. A part's appearance lies over its material's, and `faces` and `edges` entries colour what a reference names: `"faces": [{ "faces": { "of": "holes", "role": "wall" }, "color": "#202020" }]`.
- **Textures (beta)**: `maps` lays images on the faces, as glTF materials read them: `baseColor`, `normal`, `orm` (occlusion, roughness and metalness in red, green and blue) and `emissive`, each `{ "asset": "<id>" }` naming one of the document's `assets` (PNG, JPEG, WebP or KTX2), with a `strength` on `normal` and `orm`. One copy of the images covers `size` in the document's length unit, turned `rotation` degrees and moved by `offset`, so a longer part shows more of the image, never a stretched one. The build hands on each asset's `uri` as it is written; the kernel reads no image. On CAD Cloud, a build whose looks or decals draw images comes back as a glTF with the images inside: give each image in the build step's `assets` under its asset id, as bytes (such as `$file:0:uint8`) or as a base64 data link, checked against the asset's `sha256`. That glTF is in metres and is not compressed with Draco.
- **`mapping`** says how the images are laid: `box` (each face from the side it faces), `planar`, `cylindrical`, `spherical`, `surface` (along the face's own surface), `triplanar` (a renderer blends the three `box` projections, and a file carries `box`), `uv` (the coordinates a subd body's cage carries), `unwrap` (below), or `auto` when it is left out. Projections work in `frame`, and `surface` stands a curved face's image upright along it; left out, it is the ground the document stands on, so walls, curved ones too, show an image upright and the top as seen from above.
- **`unwrap`** (beta) lays the faces a look covers flat together, as a paper model of the part would lie, so an image runs on from one face to the next across every edge that is not cut. Images stand upright in `frame`, as `box` lays them, or with their right along the edge `align` names. `{ "mode": "unwrap" }` cuts where the faces cannot lie flat together; `seams` lists the edges to cut instead, each entry an edge reference, with a `count` where it names several: `{ "mode": "unwrap", "seams": [{ "between": [{ "of": "board", "role": "side", "from": "outline.left" }, { "of": "board", "role": "side" }], "count": 2 }] }`; an empty list cuts nothing. A part's look and its face entries take `seams`; a material's look, which many parts share, lets them be found.
- **`align`** turns the projections along one edge instead of a `frame`: an edge reference (`count` 1) whose first set holds the face the edge lies on, so `{ "mode": "planar", "align": { "between": [{ "of": "board", "role": "end" }, { "of": "board", "role": "side", "from": "outline.bottom" }], "count": 1 } }` runs a wood grain along the edge where the top meets the side swept from the sketch's `bottom` line and keeps it there as the part changes. A part's look and its face entries take it; a material's look, which many parts share, takes `frame` only, and a mapping takes one of the two.
- **A face entry's `material`** dresses the faces in that material's look in place of the part's, as a veneer or a paint does, with the entry's own values over it. The part's material still decides its mass.
- **Decals (beta)**: a part's look takes `decals`, images laid on faces like stickers: `{ "id": "logo", "asset": "logo", "on": { "of": "board", "role": "end", "count": 1 }, "origin": [400, 18, 125], "direction": [1, 0, 0], "size": [120, 40] }` centres a 120 by 40 image where the faces `on` names come nearest `origin`, facing out of the face there with the image's right along `direction`, which may be left out on a face facing along a world axis. It bends round a curved face and follows its faces as the part changes; `rotation` turns it in degrees and `opacity` fades it. Left out, `origin` is the document's origin. A material's look takes none, having no faces to name.
- **Text decals (beta)**: a decal takes `text` in place of `asset` and draws the text into its image: `{ "id": "label", "text": { "text": "OAK\nNo. 12", "font": "labelFont", "color": "#2b1d12" }, "on": { "of": "board", "role": "end", "count": 1 }, "size": [120, 40] }`. The text is as large as fits the decal's `size` inside `padding` (a share of its shorter side, 0.1), a line break starts a new line, and `align` lines up lines of different length (`left`, `center` or `right`). `font` names one of the document's assets, a TrueType font (`"mediaType": "font/ttf"`); left out, the built-in line font draws the text, its strokes `strokeWidth` of the letter height wide (0.12). `color` (black) colors the letters and `background` (white) what lies behind them, as far as `backgroundOpacity` shows it (0, so the face shows through); `lineSpacing` (1.4) and `letterSpacing` (0) are multiples of the letter height, and `resolution` is how many pixels the image takes along its longer side (1024). Every value of `text` is written as it is, never as an expression: `text` is at most 10000 characters, `resolution` a whole number from 16 to 4096, `padding` from 0 to 0.5, `strokeWidth` from 0 to 1, and the colors `#rrggbb`. One drawing shows at most 64 text decals and 67108864 pixels of them, and leaves out the rest, and any whose font takes over 30 seconds to load or is larger than 32 MiB. On CAD Cloud, a font goes in the build step's `assets` under its asset id as an image does, checked against its `sha256`.

A plywood shelf with a walnut veneer on its top, whose grain keeps its scale however long the shelf is made, and a label on its front edge:

```json title="shelf.design.json"
{
  "schemaVersion": 1,
  "meta": { "name": "Shelf" },
  "parameters": {
    "length": { "value": 800, "min": 300, "unit": "mm" },
    "depth": { "value": 250, "min": 150, "unit": "mm" },
    "thickness": { "value": 18, "min": 12, "unit": "mm" }
  },
  "features": [
    {
      "id": "outline", "type": "sketch", "on": { "plane": "XZ" }, "start": [0, 0],
      "pen": [
        { "type": "hLine", "id": "front", "length": "length" },
        { "type": "vLine", "id": "right", "length": "depth" },
        { "type": "hLine", "id": "back", "length": "-length" },
        { "type": "close", "id": "left" }
      ]
    },
    { "id": "board", "type": "extrude", "profile": "outline", "distance": "thickness" }
  ],
  "assets": [
    { "id": "birchColor", "uri": "textures/birch-color.jpg", "mediaType": "image/jpeg" },
    { "id": "walnutColor", "uri": "textures/walnut-color.jpg", "mediaType": "image/jpeg" },
    { "id": "walnutNormal", "uri": "textures/walnut-normal.png", "mediaType": "image/png" }
  ],
  "materials": [
    {
      "id": "plywood", "density": 680,
      "appearance": { "roughness": 0.7, "maps": { "size": [400, 400], "baseColor": { "asset": "birchColor" } }, "mapping": { "mode": "box" } }
    },
    {
      "id": "walnut",
      "appearance": {
        "roughness": 0.5,
        "maps": { "size": [600, 150], "baseColor": { "asset": "walnutColor" }, "normal": { "asset": "walnutNormal", "strength": 0.8 } },
        "mapping": { "mode": "planar" }
      }
    }
  ],
  "parts": [
    {
      "id": "shelf", "name": "Shelf", "body": "board", "material": "plywood",
      "appearance": {
        "faces": [{ "faces": { "of": "board", "role": "end", "count": 1 }, "material": "walnut" }],
        "decals": [{
          "id": "label", "text": { "text": "SHELF 01", "color": "#2b1d12" },
          "on": { "of": "board", "role": "side", "from": "outline.front", "count": 1 },
          "origin": ["length / 2", "thickness / 2", 0], "size": [160, 12]
        }]
      }
    }
  ]
}
```

- The sketch lies on the ground (`XZ`, facing up), so the extrude's `end` face is the top, and the veneer goes there.
- The walnut image covers 600 by 150 millimetres, and `planar` lays it as seen from above, its width along the shelf's length: a shelf 600 long shows one copy of the grain on its top, and one 1200 long shows two at the same scale.
- The label lies on the side swept from the sketch's `front` line, centered on it however long the shelf is made, because its `origin` follows `length`. That face faces along Z, so `direction` is left out and the text runs along X; with no `font`, the built-in line font draws it.
- The `uri`s are relative: an application finds them beside the document, wherever it keeps it.

- **Properties** are text, numbers, booleans or templates over the parameters: `"partNumber": "BRK-{width}x{depth}"`. `partNumber`, `description`, `finish` and `unitOfMeasure` mean what they say to the bill of materials, and STEP exports carry every property.
- **Connectors** are named frames on a part, on the flat face `on` names: at `origin`, at the axis of a cylindrical face (`axis`, such as a hole's wall), or at the centre of a circular edge (`centre`). An `axis` that names every wall of a hole makes one connector per hole position, `<id>.<position id>`.

## Assemblies

An assembly places parts of other documents. The documents are given to the build beside it, keyed by their `id`; the runner fetches nothing.

```json title="hinge.design.json"
{
  "$schema": "https://git-cdn.bitbybit.dev/v1.8.3/schemas/design-document/experimental.json",
  "schemaVersion": 1,
  "kind": "assembly",
  "meta": { "name": "Swivel pair" },
  "parameters": {
    "swing": { "value": 30, "min": 0, "max": 90, "unit": "deg" }
  },
  "components": [
    { "id": "lower", "source": { "document": "3f1c2a7e-8b4d-4c1a-9e2f-5d6b7a8c9e01", "part": "bracket" } },
    { "id": "upper", "source": { "document": "3f1c2a7e-8b4d-4c1a-9e2f-5d6b7a8c9e01", "part": "bracket", "parameters": { "width": 80 } } }
  ],
  "joints": [
    {
      "id": "pivot", "type": "revolute", "component": "upper", "connector": "pivotBottom",
      "to": { "component": "lower", "connector": "pivotTop" },
      "angle": "swing", "limits": { "angle": [0, 90] }
    }
  ]
}
```

- Build it with the documents it places: `build({ document: hinge, documents: [bracket] })`. The result has the parts, every placed occurrence with its matrix, the bill of materials, and the structure that `assembly.manager.buildAssemblyDocument` exports to STEP and glTF.
- **Joints** put a component's connector against another's, faces meeting and facing each other: `fastened` moves nothing, `revolute` turns by `angle` about the shared axis, `slider` moves by `offset` along it, `cylindrical` does both, `planar` slides across the face by `x` and `y` and turns by `angle`, and `ball` turns any way about the point where they meet, by the one turn `turnX`, `turnY` and `turnZ` make together. `flip` makes the faces face the same way, `limits` bound what may move (`swing` for a ball, the most it turns altogether), and each component is moved by one joint at most.
- **A closed loop**, such as a four-bar linkage or a piston on a crank: join the parts one after the other from what stands, mark the joints that follow with `"passive": true`, and add the last joint with `"closesLoop": true` and no value of its own. The build turns the passive joints until the loop closes; their values say where it starts looking, and so which way round the linkage goes. `issues` says when a loop cannot close and how far apart it stays, or where a joint had to stand instead of the value you gave it.
- **Moving it without building again:** the result of an assembly with a joint that can move has a `mechanism`. Give it to `simulation.mechanisms.pose` with other values, or to `reach` with a point for one of its connectors, and move each component by the matrix of the link that has the component's `path` as its name.
- **`replicate`** places a component on every member of a connector set, such as a bolt in every hole of a flange: `"replicate": { "connector": "seat", "to": { "component": "flange", "connector": "bolts" } }`.
- **`pattern`** places copies of a component where it is placed, turned about an axis or stepped along a direction, such as the blades of a fan: `"pattern": { "polar": { "axis": { "origin": [0, 0, 0], "direction": [1, 0, 0] }, "count": "blades" } }`, or `{ "linear": { "direction": [1, 0, 0], "spacing": 25, "count": 4 } }`. A polar pattern spaces its copies as the `polarPattern` feature does: a whole turn shared out, a part of one (`angle`) with both ends included, the first turned by `start`. A helical pattern turns each copy `angle` degrees about the axis and moves it `rise` along it from the one before, past a whole turn if `count` takes it there, as the treads of a spiral stair: `{ "helical": { "axis": { "origin": [0, 0, 0], "direction": [0, 0, 1] }, "count": 16, "angle": 22.5, "rise": 180 } }`. Each copy is an occurrence of its own, `blade.1`, `blade.2` and so on, counted in the bill of materials. A patterned component is not moved by a joint or joined to; to turn a row of blades, pattern them inside a sub-assembly and join that.
- A component's `source.parameters` drive the placed document's values from the assembly's own, so one parameter can size several parts.
- **A gear pair** is one gear part document placed twice: its `module`, `teeth`, `width`, `bore` and `backlash` parameters feed a `gear` loop and a `circle` bore, an extrude, and a connector `{ "id": "axis", "on": { "of": "gear", "role": "start" } }`. Each component sets its `teeth` in `source.parameters`, and a revolute joint per gear holds its `axis` against a frame or a plate, `module * (teeth + otherTeeth) / 2` apart. Drive both angles from one parameter: `"turn"` on the first, `"180 / 30 - turn * 20 / 30"` on a 30-tooth second for a 20-tooth first, so the teeth fall into each other's gaps; `design.clashes` at a few values of `turn` through one tooth of the first proves they mesh.
- **A standard part document** is one `operation` feature of `occt.parts` sized by its parameters, such as `{ "id": "screw", "type": "operation", "operation": "occt.parts.mechanical.fasteners.iso.socketHeadCapScrew", "params": { "size": { "expr": "size" }, "length": { "expr": "length" } } }` with `size` a choice parameter of `"M3"`, `"M4"` and so on (`fasteners.ansi` takes `"#10"`, `"1/4"` and a `series`), built in the document's unit, and connectors on the roles it names: a screw's `{ "on": { "of": "screw", "role": "seat" }, "axis": { "of": "screw", "role": "thread" } }` (a `flatHeadScrew` seats on a cone, so its connector goes `on` its `top`, which a replicate or joint brings flush with `"flip": true`), a nut's or a washer's `seat` and `top`, a bearing's `innerStart` or `outerStart` with the `bore` or `outside` axis, a spring's `bottom` and `top`. Each component sets its own size, so one document places every screw of an assembly, and `replicate` puts one in every hole of a set.
- An assembly may publish `connectors` of its components, so a larger assembly can join it as one unit.
- **Check the fit:** `occt.design.clashes({ document, documents, clearance })` lists the placed parts that overlap, touch or come within `clearance`. Parts that only touch still cost a full measurement of their faces, which adds up in an assembly of sheet parts laid against each other: `minimumVolume` lists only overlaps of at least that volume and skips every pair whose boxes share less, and `allowed: [["bracket", "panel"]]` skips pairs that may meet, a name covering its pattern's copies and the components under it.
- **From a STEP file:** `occt.design.fromStep({ step, name })` writes an assembly document per assembly and a part document per part, placed `at` the file's frames, with names and colours, every part importing one shapes file by `child`. The documents are in `unit`, millimetres unless you choose centimetres, metres or inches, the shapes and placements scaled from the file's own. Store the `data` of each of `assets` at its `uri`, then build the `root` document with `documents` and `assets: { [asset.id]: asset.data }` for each; `report.notes` says what changed on the way, such as a mirrored placement built into a part of its own.
- **From parts of your own:** `occt.design.fromStructure({ parts, assemblies, placements })` writes the same documents from shapes you already have, such as those of another file format: each part's `id`, `name`, colours and `shape` (a BREP file), each assembly's `placements`, and what stands at the top level. A placement names its `source` by id and may carry a column-major `matrix`; give `millimetresPerUnit` when the shapes are not in millimetres. A part may bring the `history` of features that made it, `{ body, steps: [{ features, picks, shape }] }` with each step's `shape` the body after it (a step that names another `body` makes a tool, which a later step's `boolean` uses up): its document then keeps the features that build that shape, on a body called `history.body`, and `report.histories` says how many it kept and why it left the others. Give `parameters` too, and the sizes in a history can be expressions over them, and so can a placement's `origin`, which then says where it stands in place of the matrix's position: each document declares the ones it reads, and a value several documents read is declared once more in the assemblies above them, which hand it down. The result is stored and built as `fromStep`'s is, but `assets` is empty when every part keeps all its features.
- **Section a build:** `occt.design.section({ build, frame })` cuts what `build` returned with the plane of a frame, taking away what lies on the side its normal points to, and gives a cap for each part the plane passes through, the faces it cuts with their `area`. With `cut: true` the pieces behind the plane and the parts wholly behind it come too, each with its `volume`. The result is placed like the build's parts, so `draw.drawAnyAsync({ entity: section })` draws it, and the same frame given to `operations.hiddenLines` looks at the cut.

## Mistakes to avoid

- **Indexes in references.** Never write a face or edge by its number. Name it by the feature and role that made it.
- **Missing command and position ids.** A side or a hole wall that a later feature names needs an id where it was drawn.
- **More constraints than a sketch needs.** Stop when `free` is 0. A size that follows from the others only repeats them, and fails the sketch as soon as a parameter makes it say something else. Give it `"holds": false` to read it all the same.
- **Edge references without `count`.** They are refused; count the edges you mean.
- **Operations without the kernel.** An `operation` path starts with the kernel: `"occt.fillets.filletEdges"`, not `"fillets.filletEdges"`. Look its inputs up with the MCP's `describe` before writing them, and pass bodies as `{ "body": "<id>" }`.
- **Guessed units.** Lengths are in the document's `units.length` (`mm`, `cm`, `m` or `in`), millimetres when left out, and angles in degrees. An inch document holds inch numbers: a 1/4 inch plate is `0.25` thick, and its standard parts and fastener holes are sized in inches, ISO and ANSI alike. A STEP export states the document's unit; a glTF one holds the numbers as they are unless it is given the unit (`unit` on `exportDocumentToGltf`, `outputs.unit` on CAD Cloud), when it is written in metres, the unit glTF viewers assume, as a CAD Cloud glTF of a design that draws images always is.
- **Fields that do not exist.** The schema and `validate` refuse unknown properties. Check them rather than inventing a plausible one.
- **A sheet feature on a body that is no longer a sheet.** Sheet features follow a sheet start, other sheet features, `transform` and a `mirror` without its original; a `hole`, `boolean` or `fillet` ends the sheet. Cut a sheet with `sheetCut`.
- **Building before validating.** `validate` reports every problem at once with a pointer to it; a build stops at the first feature that fails and skips what depends on it.
