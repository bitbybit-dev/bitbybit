import type { TopoDS_Edge, TopoDS_Face, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { distance3, dot3, weightedAverage3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { massesAndCentres } from "../base/kernel-arrays";
import { kernelObjects, released } from "../base/release";
import { FACING_ALIKE, HALF, MOST_MILLIMETRES_APART, NEAR_SHARE_OF_SIZE, SAMPLES_ALONG_AN_EDGE } from "./constants";
import { facePositions } from "./face-lookup";
import type { MassAt, RebuildContext } from "./rebuild-types";

type EdgeSignature = Models.OCCT.EdgeSignature;
type FaceSignature = Models.OCCT.FaceSignature;
type Points = readonly Inputs.Base.Point3[];

const ALIKE_SHARE = 1e-5;
const FREEFORM_TIMES_LOOSER = 10;
const FREEFORM_ALIKE_SHARE = 1e-3;
const FREEFORM_TURN = 1e-3;
const SAMPLES_ACROSS_A_FACE = 9;
const FACES_THEIR_EDGES_TELL: ReadonlySet<Inputs.OCCT.surfaceTypeEnum> = new Set([
    Inputs.OCCT.surfaceTypeEnum.plane, Inputs.OCCT.surfaceTypeEnum.cylinder, Inputs.OCCT.surfaceTypeEnum.cone, Inputs.OCCT.surfaceTypeEnum.sphere, Inputs.OCCT.surfaceTypeEnum.torus,
]);

export function alikeAmounts(first: number, second: number, share = ALIKE_SHARE): boolean {
    return Math.abs(first - second) <= share * Math.max(Math.abs(first), Math.abs(second));
}

function alikeFaces(first: FaceSignature, second: FaceSignature, near: number, share: number, facing: number): boolean {
    return distance3(first.centre, second.centre) <= near && alikeAmounts(first.area, second.area, share) && dot3(first.normal, second.normal) >= facing;
}

function isSameCourse(first: Points, second: Points, near: number): boolean {
    const last = second.length - 1;
    return first.every((point, index) => distance3(point, second[index]!) <= near) || first.every((point, index) => distance3(point, second[last - index]!) <= near);
}

export class MeasuredShape {
    private readonly objects = kernelObjects();
    private readonly samples = new Map<number, Inputs.Base.Point3[]>();
    private read: Models.OCCT.ShapeSignatures | undefined;
    private byX: EdgeSignature[] | undefined;
    private edgeShapes: TopoDS_Edge[] | undefined;
    private faceShapes: TopoDS_Face[] | undefined;
    private numbered: readonly number[] | undefined;
    private solidMass: MassAt | undefined;
    private apart: number | undefined;
    private longest: number | undefined;

    constructor(readonly shape: TopoDS_Shape, private readonly context: RebuildContext) {}

    get faces(): readonly FaceSignature[] {
        return this.signatures.faces;
    }

    get edges(): readonly EdgeSignature[] {
        return this.signatures.edges;
    }

    get near(): number {
        this.apart ??= this.mostApart();
        return this.apart;
    }

    get solids(): number {
        return this.context.occ.CountSubShapes(this.shape, this.context.occ.TopAbs_ShapeEnum.SOLID, false);
    }

    get hasLooseEdges(): boolean {
        const { EDGE, FACE } = this.context.occ.TopAbs_ShapeEnum;
        const explorer = new this.context.occ.TopExp_Explorer(this.shape, EDGE, FACE);
        return released([explorer], () => explorer.More());
    }

    get volume(): MassAt {
        if (this.solidMass === undefined) {
            const { mass, centre } = massesAndCentres(this.context.occ.VolumePropertiesOfEach([this.shape]))[0]!;
            this.solidMass = { amount: mass, centre };
        }
        return this.solidMass;
    }

    get area(): MassAt {
        const areas = this.faces.map(face => face.area);
        return { amount: areas.reduce((sum, area) => sum + area, 0), centre: weightedAverage3(this.faces.map(face => face.centre), areas) };
    }

    get longestEdge(): number {
        this.longest ??= this.edges.reduce((most, { length }) => Math.max(most, length), 0);
        return this.longest;
    }

    edgesWithin(reach: number, point: Inputs.Base.Point3): EdgeSignature[] {
        this.byX ??= this.edges.filter(edge => !edge.isDegenerate).sort((a, b) => a.midpoint[0] - b.midpoint[0]);
        const found: EdgeSignature[] = [];
        for (let index = this.firstPast(point[0] - reach, this.byX); index < this.byX.length && this.byX[index]!.midpoint[0] <= point[0] + reach; index++) {
            if (distance3(this.byX[index]!.midpoint, point) <= reach) {
                found.push(this.byX[index]!);
            }
        }
        return found;
    }

    sameEdge(edge: EdgeSignature, of: MeasuredShape, near: number): EdgeSignature | undefined {
        return this.edgesWithin(near, edge.midpoint).find(own => own.type === edge.type
            && Math.abs(own.length - edge.length) <= near
            && Math.abs(dot3(own.tangent, edge.tangent)) >= FACING_ALIKE
            && (edge.type === Inputs.OCCT.curveTypeEnum.line || isSameCourse(this.pointsAlong(own.index), of.pointsAlong(edge.index), near)));
    }

    sameFace(face: FaceSignature, near: number): FaceSignature | undefined {
        return this.faces.find(own => alikeFaces(own, face, near, ALIKE_SHARE, FACING_ALIKE));
    }

    holdsFreeform(face: FaceSignature, of: MeasuredShape, near: number): boolean {
        const apart = FREEFORM_TIMES_LOOSER * near;
        return this.faces.some(own => alikeFaces(own, face, apart, FREEFORM_ALIKE_SHARE, 1 - FREEFORM_TURN)) || this.holdsOnFaces(of.pointsAcross(face.index, near), apart);
    }

    faceNumbered(number: number): number | undefined {
        this.numbered ??= this.context.occ.CountSubShapes(this.shape, this.context.occ.TopAbs_ShapeEnum.FACE, true) === this.faces.length
            ? this.faces.map(({ index }) => index)
            : facePositions(this.shape, this.context).map(([first]) => first!);
        return this.numbered[number];
    }

    edgeAt(index: number): TopoDS_Edge {
        this.edgeShapes ??= this.context.occt.shapes.edge.getEdges({ shape: this.shape }).map(edge => this.objects.own(edge));
        return this.edgeShapes[index]!;
    }

    faceAt(index: number): TopoDS_Face {
        this.faceShapes ??= this.context.occt.shapes.face.getFaces({ shape: this.shape }).map(face => this.objects.own(face));
        return this.faceShapes[index]!;
    }

    pointsAlong(index: number): Inputs.Base.Point3[] {
        const known = this.samples.get(index) ?? SAMPLES_ALONG_AN_EDGE.map(param => this.context.occt.shapes.edge.pointOnEdgeAtParam({ shape: this.edgeAt(index), param }));
        this.samples.set(index, known);
        return known;
    }

    holdsOnFaces(points: Points, near: number): boolean {
        return points.every(point => this.isOnAnEdge(point, near) || this.faces.some(({ index, box }) => point.every((value, axis) => value >= box.min[axis]! - near && value <= box.max[axis]! + near)
            && this.awayFromFace(index, [point])[0]! <= near));
    }

    awayFromEdge(index: number, points: Points): number[] {
        return this.context.occt.operations.distancesToShapeFromPoints({ shape: this.edgeAt(index), points: [...points] });
    }

    awayFromFace(index: number, points: Points): number[] {
        return this.context.occt.operations.distancesToShapeFromPoints({ shape: this.faceAt(index), points: [...points] });
    }

    pointsAcross(index: number, near: number): Inputs.Base.Point3[] {
        const points = this.context.occt.shapes.face.subdivideToPoints({ shape: this.faceAt(index), nrDivisionsU: SAMPLES_ACROSS_A_FACE, nrDivisionsV: SAMPLES_ACROSS_A_FACE });
        const away = this.awayFromFace(index, points);
        return [this.pointOnFace(index), ...points.filter((_, position) => away[position]! <= near)];
    }

    pointOnFace(index: number): Inputs.Base.Point3 {
        return this.context.occt.operations.closestPointsOnShapeFromPoints({ shape: this.faceAt(index), points: [this.faces[index]!.centre] })[0]!;
    }

    release(): void {
        this.objects.releaseAll();
    }

    private get signatures(): Models.OCCT.ShapeSignatures {
        this.read ??= this.context.occt.analysis.signatures({ shape: this.shape });
        return this.read;
    }

    private isOnAnEdge(point: Inputs.Base.Point3, near: number): boolean {
        return this.edgesWithin(HALF * this.longestEdge + near, point)
            .some(edge => distance3(edge.midpoint, point) <= HALF * edge.length + near && this.awayFromEdge(edge.index, [point])[0]! <= near);
    }

    private mostApart(): number {
        const { min, max } = this.context.occt.operations.boundingBoxOfShape({ shape: this.shape });
        return nearFor(distance3(min, max), this.context);
    }

    private firstPast(least: number, sorted: readonly EdgeSignature[]): number {
        let [low, high] = [0, sorted.length];
        while (low < high) {
            const middle = Math.floor((low + high) / 2);
            if (sorted[middle]!.midpoint[0] < least) {
                low = middle + 1;
            } else {
                high = middle;
            }
        }
        return low;
    }
}

export function nearFor(size: number, { base, unit }: Pick<RebuildContext, "base" | "unit">): number {
    return Math.min(NEAR_SHARE_OF_SIZE * size, MOST_MILLIMETRES_APART / base.math.millimetresPerUnit({ unit }));
}

function edgesLieOn(shape: MeasuredShape, other: MeasuredShape, near: number): boolean {
    return shape.edges.every(edge => edge.isDegenerate || other.sameEdge(edge, shape, near) !== undefined || other.holdsOnFaces(shape.pointsAlong(edge.index), near));
}

function freeformFacesAreOn(shape: MeasuredShape, other: MeasuredShape, near: number): boolean {
    return shape.faces.every(face => FACES_THEIR_EDGES_TELL.has(face.type) || other.holdsFreeform(face, shape, near));
}

function alikeMasses(first: MassAt, second: MassAt, near: number): boolean {
    return alikeAmounts(first.amount, second.amount) && distance3(first.centre, second.centre) <= near;
}

export function sameMasses(made: MeasuredShape, stored: MeasuredShape): boolean {
    const near = stored.near;
    return made.solids === stored.solids
        && made.hasLooseEdges === stored.hasLooseEdges
        && alikeMasses(made.volume, stored.volume, near)
        && alikeMasses(made.area, stored.area, near);
}

export function sameBody(made: MeasuredShape, stored: MeasuredShape): boolean {
    const near = stored.near;
    return sameMasses(made, stored)
        && [[made, stored], [stored, made]].every(([shape, other]) => freeformFacesAreOn(shape!, other!, near) && edgesLieOn(shape!, other!, near));
}
