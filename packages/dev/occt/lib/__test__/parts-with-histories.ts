import type { TopoDS_Shape } from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { OCCTService } from "../occ-service";
import type * as Inputs from "../api/inputs";
import type * as Models from "../api/models";

type Step = Models.OCCT.DesignStructureStep;
type Corners = [number, number][];

const PLATE: Corners = [[0, 0], [40, 0], [40, 20], [0, 20]];
const POCKET: Corners = [[5, 5], [15, 5], [15, 15], [5, 15]];
const HEIGHT = 10;
const DEPTH = 5;
const RADIUS = 2;
const SPACING = 15;

const outline = (id: string, [start, ...others]: Corners, z: number): Models.OCCT.DesignSketchFeature => ({
    id, type: "sketch", on: { frame: { origin: [0, 0, z], normal: [0, 0, 1], direction: [1, 0, 0] } }, start: start!,
    pen: [...others.map(to => ({ type: "line" as const, to })), { type: "close" }],
});

export function partsWithHistories(occt: OCCTService): Inputs.OCCT.DesignFromStructureDto {
    const prism = (corners: Corners, z: number, height: number): TopoDS_Shape =>
        occt.operations.extrude({ shape: occt.shapes.face.createPolygonFace({ points: corners.map(([x, y]): Inputs.Base.Point3 => [x, y, z]) }), direction: [0, 0, height] });
    const plate = prism(PLATE, 0, HEIGHT);
    const window = prism(POCKET, HEIGHT - DEPTH, HEIGHT);
    const pocketed = occt.booleans.difference({ shape: plate, shapes: [window], keepEdges: false });
    const pocketedTwice = occt.booleans.difference({ shape: pocketed, shapes: [occt.transforms.translate({ shape: window, translation: [SPACING, 0, 0] })], keepEdges: false });
    const { faces, edges } = occt.analysis.signatures({ shape: plate });
    const top = faces.find(({ normal }) => normal[2] > 0.9)!.index;
    const corner = occt.analysis.signatures({ shape: pocketed }).edges.find(({ midpoint: [x, y] }) => Math.hypot(x, y) < 1e-6)!.index;
    const rounded = occt.fillets.filletEdges({ shape: pocketed, indexes: [corner], radius: RADIUS });
    const text = (shape: TopoDS_Shape): string => occt.io.saveShapeBrep({ shape });

    const pad: Step = { features: [outline("outline", PLATE, 0), { id: "Body", type: "extrude", profile: "outline", distance: HEIGHT }], shape: text(plate) };
    const pocket: Step = {
        features: [outline("window", POCKET, HEIGHT), { id: "pocket", type: "extrude", profile: "window", distance: -DEPTH, body: "Body", join: "cut" }],
        picks: [{ feature: "window", faces: [top] }], shape: text(pocketed),
    };
    const round: Step = { features: [{ id: "round", type: "fillet", body: "Body", edges: [], radius: RADIUS }], picks: [{ feature: "round", edges: [corner] }] };
    const lost: Step = { ...round, picks: [{ feature: "round", edges: [edges.length * HEIGHT] }] };
    const row: Step = { features: [{ id: "row", type: "linearPattern", body: "Body", features: ["pocket"], direction: [1, 0, 0], spacing: SPACING, count: 2 }], shape: text(pocketedTwice) };
    const tool = (body: string): Step => ({ body, features: [outline(`${body}Outline`, POCKET, HEIGHT - DEPTH), { id: body, type: "extrude", profile: `${body}Outline`, distance: DEPTH }], shape: text(window) });
    const using = (body: string, shape: TopoDS_Shape): Step => ({ features: [{ id: `cut${body}`, type: "boolean", operation: "difference", body: "Body", tools: [body] }], shape: text(shape) });
    const histories: [string, TopoDS_Shape, Step[]][] = [
        ["kept", rounded, [pad, pocket, round]], ["frozen", rounded, [{ shape: text(plate) }, pocket, round]], ["refused", rounded, [pad, pocket, lost]],
        ["repeated", pocketedTwice, [pad, pocket, row, { ...lost, shape: text(pocketedTwice) }]],
        ["bodies", pocketed, [pad, tool("Tool"), { ...tool("Spoilt"), features: [] }, using("Tool", pocketed), using("Spoilt", pocketed)]],
    ];
    const parts = histories.map(([id, shape, steps]) => ({ id, shape: text(shape), history: { body: "Body", steps }, faces: [{ indexes: [0], color: "#336699" }] }));
    return { parts, placements: parts.map(({ id }) => ({ source: id })) };
}
