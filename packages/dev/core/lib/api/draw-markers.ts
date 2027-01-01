import { InputError, isFiniteNumber, isRecord } from "@bitbybit-dev/base";
import type { FrameAxes } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { isFrameShaped, pointToWorld, squareFrame } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { polar2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { FrameMarkerLines, FrameMarkerStyle, MarkerLineGroup, MechanismLineWidths, MechanismMarkerStyle } from "./draw-markers-types";
import { BALL_SHARE, CIRCLE_CORNERS, CIRCLE_SHARE, MARK_SHARE, SQUARE_CORNERS, STOPPED_SIZE_ON_SHAPES, STOPPED_WIDTH_SHARE } from "./draw-markers.constants";
import type * as Inputs from "./inputs";

type Point = Inputs.Base.Point3;
type Pose = Inputs.Simulation.MechanismPose;

const MATRIX_NUMBERS = 16;

const axesOf = ({ origin, normal, direction }: Inputs.Base.Frame): FrameAxes[] => {
    const axes = squareFrame(origin, normal, direction);
    return typeof axes === "string" ? [] : [axes];
};

const linesIn = (color: string, lines: readonly Point[][]): FrameMarkerLines => ({ polylines: lines.map(points => ({ points })), colours: lines.map(() => color) });

const joined = (parts: readonly FrameMarkerLines[]): FrameMarkerLines => ({ polylines: parts.flatMap(({ polylines }) => polylines), colours: parts.flatMap(({ colours }) => colours) });

const gridOf = (axes: FrameAxes, width: number): Point[][] => {
    const half = width / 2;
    const at = (u: number, v: number): Point => pointToWorld(axes, [u, v, 0]);
    return [
        SQUARE_CORNERS.map(([u, v]) => at(u * half, v * half)),
        ...[-half / 2, half / 2].flatMap(line => [[at(line, -half), at(line, half)], [at(-half, line), at(half, line)]]),
        [at(-half, 0), at(0, 0)], [at(0, -half), at(0, 0)],
    ];
};

export const frameLines = (frames: readonly Inputs.Base.Frame[], { size, colorX, colorY, colorZ, drawPlane, colorPlane }: FrameMarkerStyle): FrameMarkerLines =>
    joined(frames.flatMap(axesOf).flatMap(axes => {
        const axis = (color: string, tip: Point): FrameMarkerLines => linesIn(color, [[pointToWorld(axes, [0, 0, 0]), pointToWorld(axes, tip)]]);
        return [axis(colorX, [size, 0, 0]), axis(colorY, [0, size, 0]), axis(colorZ, [0, 0, size]), ...(drawPlane ? [linesIn(colorPlane, gridOf(axes, size))] : [])];
    }));

const circleOf = (axes: FrameAxes, radius: number): Point[] => Array.from({ length: CIRCLE_CORNERS + 1 }, (_, at) => {
    const [u, v] = polar2(radius, at % CIRCLE_CORNERS / CIRCLE_CORNERS * 2 * Math.PI);
    return pointToWorld(axes, [u, v, 0]);
});

const squareOf = (axes: FrameAxes, half: number): Point[] => SQUARE_CORNERS.map(([u, v]) => pointToWorld(axes, [u * half, v * half, 0]));

const outlinesOf = (type: Inputs.Simulation.JointPose["type"], moved: FrameAxes, radius: number): Point[][] => {
    const { origin, x, y, z } = moved;
    const hand = [origin, pointToWorld(moved, [radius, 0, 0])];
    switch (type) {
        case "revolute":
        case "cylindrical":
            return [circleOf(moved, radius), hand];
        case "slider":
            return [squareOf(moved, radius)];
        case "planar":
            return [squareOf(moved, radius), hand];
        default:
            return [moved, { origin, x: y, y: z, z: x }, { origin, x: z, y: x, z: y }].map(axes => circleOf(axes, radius));
    }
};

const jointLines = ({ type, frame, moved }: Inputs.Simulation.JointPose, size: number): Point[][] => {
    const [axes] = axesOf(frame);
    const [turned] = axesOf(moved);
    if (type === "fastened" || type === "free" || axes === undefined || turned === undefined) {
        return [];
    }
    const axis = type === "ball" ? [] : [[pointToWorld(axes, [0, 0, -size]), pointToWorld(axes, [0, 0, size])]];
    return [...axis, ...outlinesOf(type, turned, size * (type === "ball" ? BALL_SHARE : CIRCLE_SHARE))];
};

export const mechanismLines = ({ links, joints, connectors, linkLength }: Pose, style: MechanismMarkerStyle, own: MechanismLineWidths, shaped: ReadonlySet<string> = new Set()): MarkerLineGroup[] => {
    const unit = own.followsLinkLength ? linkLength : 1;
    const { markSize: size = linkLength * MARK_SHARE, linkWidth = own.linkWidth * unit, markWidth = own.markWidth * unit, colorLinks, colorJoints, colorStopped, colorX, colorY, colorZ, drawJoints, drawConnectors } = style;
    const frames = drawConnectors ? connectors.map(({ frame }) => frame) : [];
    const linkLines = linesIn(colorLinks, links.filter(({ link }) => !shaped.has(link)).flatMap(({ lines }) => lines.map(({ start, end }) => [start, end])));
    const marksOf = (color: string, isHeldBack: boolean, length: number): FrameMarkerLines => linesIn(color, drawJoints ? joints.filter(({ stopped = false, tooFast = false }) => (stopped || tooFast) === isHeldBack).flatMap(joint => jointLines(joint, length)) : []);
    const marks = joined([marksOf(colorJoints, false, size), frameLines(frames, { size, colorX, colorY, colorZ, drawPlane: false, colorPlane: colorLinks })]);
    const groups: MarkerLineGroup[] = [
        { name: "links", ...linkLines, width: linkWidth, isOver: false },
        { name: "marks", ...marks, width: markWidth, isOver: false },
        { name: "stopped", ...marksOf(colorStopped, true, shaped.size > 0 ? size * STOPPED_SIZE_ON_SHAPES : size), width: markWidth * STOPPED_WIDTH_SHARE, isOver: true },
    ];
    return groups.filter(({ polylines }) => polylines.length > 0);
};

const isListOf = (value: unknown, isOne: (entry: Record<string, unknown>) => boolean): boolean => Array.isArray(value) && value.every(entry => isRecord(entry) && isOne(entry));

const BODY_TYPES: readonly unknown[] = ["revolved", "extruded", "mesh"];

const isBody = ({ type }: Record<string, unknown>): boolean => BODY_TYPES.includes(type);

const isMatrix = (value: unknown): boolean => Array.isArray(value) && value.length === MATRIX_NUMBERS;

const isLinkShape = (value: unknown): boolean => isRecord(value) && (typeof value["file"] === "string" || isListOf(value["bodies"], isBody)) && isFrameShaped(value["frame"]);

export const isMechanismPose = (value: unknown): value is Pose => isRecord(value) && isFiniteNumber(value["linkLength"])
    && isListOf(value["links"], ({ matrix, lines, shape, addOns = [] }) => isMatrix(matrix) && Array.isArray(lines) && (shape === undefined || isLinkShape(shape)) && isListOf(addOns, isLinkShape))
    && isListOf(value["joints"], ({ type, frame, moved }) => typeof type === "string" && isFrameShaped(frame) && isFrameShaped(moved))
    && isListOf(value["connectors"], ({ frame }) => isFrameShaped(frame));

export const isCollisionReport = (value: unknown): value is Inputs.Simulation.CollisionReport => isRecord(value) && isFiniteNumber(value["within"]) && isFiniteNumber(value["linkLength"])
    && isListOf(value["pairs"], ({ point1, point2, outline }) => [point1, point2, outline].every(Array.isArray))
    && isListOf(value["bodies"], ({ matrix, shape }) => isMatrix(matrix) && isLinkShape(shape));

const NO_POSE: Pose = { values: [], closed: true, linkLength: 0, links: [], connectors: [], joints: [] };

const NO_REPORT: Inputs.Simulation.CollisionReport = { within: 0, linkLength: 0, pairs: [], bodies: [], unchecked: [], message: "" };

export const reportToDraw = (entity: unknown): Inputs.Simulation.CollisionReport => (isCollisionReport(entity) ? entity : NO_REPORT);

export const poseToDraw = (entity: unknown): Pose => (isMechanismPose(entity) ? entity : NO_POSE);

export const linkMatrixOf = ({ body, link, pose }: Inputs.Simulation.MoveWithLinkDto<unknown>): Inputs.Base.TransformMatrix => {
    if (typeof body !== "object" || body === null) {
        throw new InputError("`body` is not a drawn object, as the methods of `draw` return it.", "body");
    }
    if (!isMechanismPose(pose)) {
        throw new InputError("`pose` is not a pose of a mechanism, as `simulation.mechanisms.pose` gives it.", "pose");
    }
    const { links } = pose;
    const found = links.find(({ link: name }) => name === link);
    if (found === undefined) {
        throw new InputError(`\`link\` is "${link}", which is no link of the pose; its links are ${links.map(({ link: name }) => `"${name}"`).join(", ")}.`, "link");
    }
    return found.matrix;
};
