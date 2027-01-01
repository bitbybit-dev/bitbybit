import type { GccAna_Circ2d2TanRad, GccAna_Lin2d2Tan, GccEnt_QualifiedCirc, TopoDS_Edge, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import { distance3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import * as Inputs from "../../api/inputs";
import type { Base } from "../../api/inputs";
import type * as Resolved from "../../api/resolved-inputs";
import { readKernelException } from "../../kernel-exception";
import { kernelObjects, release, released } from "./release";
import type { TangentServices } from "./tangent-constraints-types";

const SAME_POINT_TOLERANCE = 1e-7;
const TANGENT_LINES_OF_CIRCLES_APART = 4;

function intoCirclePlane({ transformsService }: TangentServices, shape: TopoDS_Shape, cirDir: Base.Vector3, cirPos: Base.Point3): TopoDS_Shape {
    return transformsService.align({ shape, fromOrigin: cirPos, fromDirection: cirDir, toOrigin: [0, 0, 0], toDirection: [0, 0, 1] });
}

function outOfCirclePlane({ transformsService }: TangentServices, shape: TopoDS_Shape, cirDir: Base.Vector3, cirPos: Base.Point3): TopoDS_Shape {
    return transformsService.align({ shape, fromOrigin: [0, 0, 0], fromDirection: [0, 0, 1], toOrigin: cirPos, toDirection: cirDir });
}

function pointInCirclePlane(services: TangentServices, point: Base.Point3, cirDir: Base.Vector3, cirPos: Base.Point3): Base.Point3 {
    const { entitiesService, converterService } = services;
    const vertex = entitiesService.makeVertex(point);
    const aligned = released([vertex], () => intoCirclePlane(services, vertex, cirDir, cirPos));
    return released([aligned], () => converterService.vertexToPoint({ shape: aligned }));
}

function qualifiedCircle({ occ, enumService, edgesService }: TangentServices, circleInPlane: TopoDS_Shape, property: string): GccEnt_QualifiedCirc {
    const circle = edgesService.getGpCircle2dFromEdge({ shape: circleInPlane }, property);
    return released([circle], () => new occ.GccEnt_QualifiedCirc(circle, enumService.getGccEntPositionFromEnum(Inputs.OCCT.gccEntPositionEnum.unqualified)));
}

function tangentLinesFrom(services: TangentServices, qCircle: GccEnt_QualifiedCirc, ptAligned: Base.Point3, tolerance: number, cirDir: Base.Vector3, cirPos: Base.Point3): TopoDS_Shape[] {
    const { occ, entitiesService, edgesService } = services;
    const { own, releaseAll } = kernelObjects();
    const solutions: TopoDS_Shape[] = [];
    try {
        const pt2d = own(entitiesService.gpPnt2d([ptAligned[0], ptAligned[1]]));
        const lin = own(occ.GccAna_Lin2d2Tan_fromQualifiedCircAndPoint(qCircle, pt2d, tolerance));
        for (let i = 1; i <= lin.NbSolutions(); i++) {
            const sol = own(lin.ThisSolution(i));
            const location = own(sol.Location());
            const edgeLine = own(edgesService.lineEdge({ start: [location.X(), location.Y(), 0], end: ptAligned }));
            solutions.push(outOfCirclePlane(services, edgeLine, cirDir, cirPos));
        }
        return solutions;
    } catch (error) {
        solutions.forEach(release);
        throw error;
    } finally {
        releaseAll();
    }
}

function tangentOnSide(solutions: readonly TopoDS_Shape[], index: number, property: string): TopoDS_Shape {
    const solution = solutions[index];
    if (solution === undefined) {
        throw new InputError(`\`${property}\` lies inside the circle, so no tangent line from it exists on the side \`positionResult\` keeps.`, property);
    }
    return solution;
}

function unresolvedRemainder(inside: string | undefined): Error {
    return inside === undefined
        ? new Error("Circle remainder could not be resolved for the given position result")
        : new InputError(`\`${inside}\` lies inside the circle, so no tangent line from it exists to end the arc \`circleRemainder\` keeps.`, inside);
}

export function tangentLinesFromTwoPoints(services: TangentServices, inputs: Resolved.OCCT.ConstraintTanLinesFromTwoPtsToCircleDto<TopoDS_Edge>): TopoDS_Shape[] {
    const { occ, edgesService } = services;
    const cirDir = edgesService.getCircularEdgePlaneDirection({ shape: inputs.circle }, "circle");
    const cirPos = edgesService.getCircularEdgeCenterPoint({ shape: inputs.circle }, "circle");
    const { own, releaseAll } = kernelObjects();
    const made: TopoDS_Shape[] = [];
    try {
        const circleInPlane = own(intoCirclePlane(services, inputs.circle, cirDir, cirPos));
        const pt1Aligned = pointInCirclePlane(services, inputs.point1, cirDir, cirPos);
        const pt2Aligned = pointInCirclePlane(services, inputs.point2, cirDir, cirPos);
        const qCircle = own(qualifiedCircle(services, circleInPlane, "circle"));
        const solutions1 = tangentLinesFrom(services, qCircle, pt1Aligned, inputs.tolerance, cirDir, cirPos);
        made.push(...solutions1);
        const solutions2 = tangentLinesFrom(services, qCircle, pt2Aligned, inputs.tolerance, cirDir, cirPos);
        made.push(...solutions2);

        let resultingSol: TopoDS_Shape[];
        if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide1) {
            resultingSol = [tangentOnSide(solutions1, 1, "point1"), tangentOnSide(solutions2, 0, "point2")];
        } else if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide2) {
            resultingSol = [tangentOnSide(solutions1, 0, "point1"), tangentOnSide(solutions2, 1, "point2")];
        } else {
            resultingSol = [...solutions1, ...solutions2];
        }
        made.filter(solution => !resultingSol.includes(solution)).forEach(release);

        if (resultingSol.length === 2 && inputs.circleRemainder !== Inputs.OCCT.circleInclusionEnum.none) {
            let startPoint: Base.Point3 | undefined;
            let endPoint: Base.Point3 | undefined;
            if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide2) {
                if (inputs.circleRemainder === Inputs.OCCT.circleInclusionEnum.keepSide1) {
                    startPoint = edgesService.startPointOnEdge({ shape: resultingSol[1]! });
                    endPoint = edgesService.startPointOnEdge({ shape: resultingSol[0]! });
                } else if (inputs.circleRemainder === Inputs.OCCT.circleInclusionEnum.keepSide2) {
                    startPoint = edgesService.startPointOnEdge({ shape: resultingSol[0]! });
                    endPoint = edgesService.startPointOnEdge({ shape: resultingSol[1]! });
                }
            } else if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide1) {
                if (inputs.circleRemainder === Inputs.OCCT.circleInclusionEnum.keepSide1) {
                    startPoint = edgesService.startPointOnEdge({ shape: resultingSol[0]! });
                    endPoint = edgesService.startPointOnEdge({ shape: resultingSol[1]! });
                } else if (inputs.circleRemainder === Inputs.OCCT.circleInclusionEnum.keepSide2) {
                    startPoint = edgesService.startPointOnEdge({ shape: resultingSol[1]! });
                    endPoint = edgesService.startPointOnEdge({ shape: resultingSol[0]! });
                }
            }

            if (!startPoint || !endPoint) {
                throw unresolvedRemainder(solutions1.length === 0 ? "point1" : solutions2.length === 0 ? "point2" : undefined);
            }
            const edge = edgesService.arcFromCircleAndTwoPoints({ circle: inputs.circle, start: startPoint, end: endPoint, sense: true });
            resultingSol.splice(1, 0, edge);
        }

        return resultingSol;
    } catch (error) {
        made.forEach(release);
        throw readKernelException(occ, error);
    } finally {
        releaseAll();
    }
}

export function tangentLinesFromPoint(services: TangentServices, inputs: Resolved.OCCT.ConstraintTanLinesFromPtToCircleDto<TopoDS_Edge>): TopoDS_Shape[] {
    const { occ, edgesService } = services;
    const cirDir = edgesService.getCircularEdgePlaneDirection({ shape: inputs.circle }, "circle");
    const cirPos = edgesService.getCircularEdgeCenterPoint({ shape: inputs.circle }, "circle");
    const { own, releaseAll } = kernelObjects();
    const made: TopoDS_Shape[] = [];
    try {
        const circleInPlane = own(intoCirclePlane(services, inputs.circle, cirDir, cirPos));
        const ptAligned = pointInCirclePlane(services, inputs.point, cirDir, cirPos);
        const qCircle = own(qualifiedCircle(services, circleInPlane, "circle"));
        const solutions = tangentLinesFrom(services, qCircle, ptAligned, inputs.tolerance, cirDir, cirPos);
        made.push(...solutions);

        let resultingSol: TopoDS_Shape[];
        if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide1) {
            resultingSol = [tangentOnSide(solutions, 0, "point")];
        } else if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide2) {
            resultingSol = [tangentOnSide(solutions, 1, "point")];
        } else {
            resultingSol = [...solutions];
        }
        made.filter(solution => !resultingSol.includes(solution)).forEach(release);

        if (resultingSol.length === 2 && inputs.circleRemainder !== Inputs.OCCT.circleInclusionEnum.none) {
            let startPoint: Base.Point3 | undefined;
            let endPoint: Base.Point3 | undefined;
            if (inputs.circleRemainder === Inputs.OCCT.circleInclusionEnum.keepSide1) {
                startPoint = edgesService.startPointOnEdge({ shape: resultingSol[1]! });
                endPoint = edgesService.startPointOnEdge({ shape: resultingSol[0]! });
            } else if (inputs.circleRemainder === Inputs.OCCT.circleInclusionEnum.keepSide2) {
                startPoint = edgesService.startPointOnEdge({ shape: resultingSol[0]! });
                endPoint = edgesService.startPointOnEdge({ shape: resultingSol[1]! });
            }
            if (!startPoint || !endPoint) {
                throw new Error("Circle remainder could not be resolved for the given position result");
            }
            const edge = edgesService.arcFromCircleAndTwoPoints({ circle: inputs.circle, start: startPoint, end: endPoint, sense: true });
            resultingSol.splice(1, 0, edge);
        }

        return resultingSol;
    } catch (error) {
        made.forEach(release);
        throw readKernelException(occ, error);
    } finally {
        releaseAll();
    }
}

function tangentLinePoints(lines: GccAna_Lin2d2Tan): Base.Point3[] {
    const { own, releaseAll } = kernelObjects();
    try {
        return Array.from({ length: lines.NbSolutions() }, (_, index): Base.Point3 => {
            const location = own(own(lines.ThisSolution(index + 1)).Location());
            return [location.X(), location.Y(), 0];
        });
    } finally {
        releaseAll();
    }
}

function pairedTangentLinePoints(points: Base.Point3[]): Base.Point3[] {
    if (points.length === TANGENT_LINES_OF_CIRCLES_APART) {
        return [points[2]!, points[1]!, points[0]!, points[3]!];
    }
    if (points.length === 2) {
        return [points[1]!, points[0]!];
    }
    return [];
}

function tangentLinesWithRemainders({ edgesService }: TangentServices, inputs: Resolved.OCCT.ConstraintTanLinesOnTwoCirclesDto<TopoDS_Edge>, solutions: TopoDS_Shape[], made: TopoDS_Shape[]): TopoDS_Shape[] {
    let resultingSol: TopoDS_Shape[];

    if (inputs.positionResult === Inputs.OCCT.positionResultEnum.all) {
        resultingSol = [...solutions];
    } else if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide1 && solutions.length === TANGENT_LINES_OF_CIRCLES_APART) {
        resultingSol = [solutions[1]!, solutions[3]!];
    } else if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide2 && solutions.length === TANGENT_LINES_OF_CIRCLES_APART) {
        resultingSol = [solutions[0]!, solutions[2]!];
    } else if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide1 && solutions.length === 2) {
        resultingSol = [];
    } else if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide2 && solutions.length === 2) {
        resultingSol = [solutions[0]!, solutions[1]!];
    } else {
        resultingSol = [...solutions];
    }
    solutions.filter(solution => !resultingSol.includes(solution)).forEach(release);

    if (resultingSol.length === 2 && inputs.circleRemainders !== Inputs.OCCT.twoCircleInclusionEnum.none) {
        let startPoint1: Base.Point3 | undefined;
        let startPoint2: Base.Point3 | undefined;
        let endPoint1: Base.Point3 | undefined;
        let endPoint2: Base.Point3 | undefined;
        if (inputs.circleRemainders === Inputs.OCCT.twoCircleInclusionEnum.outside) {
            if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide2 || inputs.positionResult === Inputs.OCCT.positionResultEnum.all) {
                startPoint1 = edgesService.startPointOnEdge({ shape: resultingSol[1]! });
                startPoint2 = edgesService.startPointOnEdge({ shape: resultingSol[0]! });
            } else if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide1) {
                startPoint1 = edgesService.startPointOnEdge({ shape: resultingSol[0]! });
                startPoint2 = edgesService.startPointOnEdge({ shape: resultingSol[1]! });
            }
            endPoint1 = edgesService.endPointOnEdge({ shape: resultingSol[0]! });
            endPoint2 = edgesService.endPointOnEdge({ shape: resultingSol[1]! });
        } else if (inputs.circleRemainders === Inputs.OCCT.twoCircleInclusionEnum.inside) {
            if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide2 || inputs.positionResult === Inputs.OCCT.positionResultEnum.all) {
                startPoint1 = edgesService.startPointOnEdge({ shape: resultingSol[0]! });
                startPoint2 = edgesService.startPointOnEdge({ shape: resultingSol[1]! });
            } else if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide1) {
                startPoint1 = edgesService.startPointOnEdge({ shape: resultingSol[1]! });
                startPoint2 = edgesService.startPointOnEdge({ shape: resultingSol[0]! });
            }
            endPoint1 = edgesService.endPointOnEdge({ shape: resultingSol[1]! });
            endPoint2 = edgesService.endPointOnEdge({ shape: resultingSol[0]! });
        } else if (inputs.circleRemainders === Inputs.OCCT.twoCircleInclusionEnum.insideOutside) {

            if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide2 || inputs.positionResult === Inputs.OCCT.positionResultEnum.all) {
                startPoint1 = edgesService.startPointOnEdge({ shape: resultingSol[0]! });
                startPoint2 = edgesService.startPointOnEdge({ shape: resultingSol[1]! });
            } else if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide1) {
                startPoint1 = edgesService.startPointOnEdge({ shape: resultingSol[1]! });
                startPoint2 = edgesService.startPointOnEdge({ shape: resultingSol[0]! });
            }
            endPoint1 = edgesService.endPointOnEdge({ shape: resultingSol[0]! });
            endPoint2 = edgesService.endPointOnEdge({ shape: resultingSol[1]! });
        } else if (inputs.circleRemainders === Inputs.OCCT.twoCircleInclusionEnum.outsideInside) {

            if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide2 || inputs.positionResult === Inputs.OCCT.positionResultEnum.all) {
                startPoint1 = edgesService.startPointOnEdge({ shape: resultingSol[1]! });
                startPoint2 = edgesService.startPointOnEdge({ shape: resultingSol[0]! });
            } else if (inputs.positionResult === Inputs.OCCT.positionResultEnum.keepSide1) {
                startPoint1 = edgesService.startPointOnEdge({ shape: resultingSol[0]! });
                startPoint2 = edgesService.startPointOnEdge({ shape: resultingSol[1]! });
            }
            endPoint1 = edgesService.endPointOnEdge({ shape: resultingSol[1]! });
            endPoint2 = edgesService.endPointOnEdge({ shape: resultingSol[0]! });
        }

        if (!startPoint1 || !startPoint2 || !endPoint1 || !endPoint2) {
            throw new Error("Circle remainders could not be resolved for the given position result");
        }
        const edge1 = edgesService.arcFromCircleAndTwoPoints({ circle: inputs.circle1, start: startPoint1, end: startPoint2, sense: true });
        made.push(edge1);
        const edge2 = edgesService.arcFromCircleAndTwoPoints({ circle: inputs.circle2, start: endPoint1, end: endPoint2, sense: true });
        made.push(edge2);

        resultingSol.unshift(edge1);
        resultingSol.push(edge2);
    }

    return resultingSol;
}

export function tangentLinesOnTwoCircles(services: TangentServices, inputs: Resolved.OCCT.ConstraintTanLinesOnTwoCirclesDto<TopoDS_Edge>): TopoDS_Shape[] {
    const { occ, edgesService } = services;
    const cirDir = edgesService.getCircularEdgePlaneDirection({ shape: inputs.circle1 }, "circle1");
    const cirPos = edgesService.getCircularEdgeCenterPoint({ shape: inputs.circle1 }, "circle1");
    const { own, releaseAll } = kernelObjects();
    const made: TopoDS_Shape[] = [];
    try {
        const qCircle1 = own(qualifiedCircle(services, own(intoCirclePlane(services, inputs.circle1, cirDir, cirPos)), "circle1"));
        const qCircle2 = own(qualifiedCircle(services, own(intoCirclePlane(services, inputs.circle2, cirDir, cirPos)), "circle2"));
        const startPoints = tangentLinePoints(own(occ.GccAna_Lin2d2Tan_fromTwoQualifiedCirc(qCircle1, qCircle2, inputs.tolerance)));
        const endPoints = pairedTangentLinePoints(tangentLinePoints(own(occ.GccAna_Lin2d2Tan_fromTwoQualifiedCirc(qCircle2, qCircle1, inputs.tolerance))));
        startPoints.forEach((startPoint, index) => {
            const endPoint = endPoints[index]!;
            if (distance3(startPoint, endPoint) <= SAME_POINT_TOLERANCE) {
                throw new InputError("`circle2` touches `circle1` from inside, so the lines tangent to both have no length.", "circle2");
            }
            const edgeLine = own(edgesService.lineEdge({ start: startPoint, end: endPoint }));
            made.push(outOfCirclePlane(services, edgeLine, cirDir, cirPos));
        });
        return tangentLinesWithRemainders(services, inputs, [...made], made);
    } catch (error) {
        made.forEach(release);
        throw readKernelException(occ, error);
    } finally {
        releaseAll();
    }
}

function tangentCirclesOutOfPlane(services: TangentServices, circles: GccAna_Circ2d2TanRad, cirDir: Base.Vector3, cirPos: Base.Point3): TopoDS_Shape[] {
    const { entitiesService } = services;
    const { own, releaseAll } = kernelObjects();
    const solutions: TopoDS_Shape[] = [];
    try {
        for (let i = 1; i <= circles.NbSolutions(); i++) {
            const sol = own(circles.ThisSolution(i));
            const location = own(sol.Location());
            const circle = own(entitiesService.createCircle(sol.Radius(), [location.X(), location.Y(), 0], [0, 0, 1], Inputs.OCCT.typeSpecificityEnum.edge));
            solutions.push(outOfCirclePlane(services, circle, cirDir, cirPos));
        }
        return solutions;
    } catch (error) {
        solutions.forEach(release);
        throw error;
    } finally {
        releaseAll();
    }
}

export function tangentCirclesThroughPoint(services: TangentServices, inputs: Resolved.OCCT.ConstraintTanCirclesOnCircleAndPntDto<TopoDS_Edge>): TopoDS_Shape[] {
    const { occ, entitiesService, edgesService } = services;
    const cirDir = edgesService.getCircularEdgePlaneDirection({ shape: inputs.circle }, "circle");
    const cirPos = edgesService.getCircularEdgeCenterPoint({ shape: inputs.circle }, "circle");
    const { own, releaseAll } = kernelObjects();
    try {
        const circleAligned = own(intoCirclePlane(services, inputs.circle, cirDir, cirPos));
        const ptAligned = pointInCirclePlane(services, inputs.point, cirDir, cirPos);
        const pt2d = own(entitiesService.gpPnt2d([ptAligned[0], ptAligned[1]]));
        const qCircle = own(qualifiedCircle(services, circleAligned, "circle"));
        const tangentCircles = own(occ.GccAna_Circ2d2TanRad_fromQualifiedCircAndPoint(qCircle, pt2d, inputs.radius, inputs.tolerance));
        return tangentCirclesOutOfPlane(services, tangentCircles, cirDir, cirPos);
    } catch (error) {
        throw readKernelException(occ, error);
    } finally {
        releaseAll();
    }
}

export function tangentCirclesOnTwoCircles(services: TangentServices, inputs: Resolved.OCCT.ConstraintTanCirclesOnTwoCirclesDto<TopoDS_Edge>): TopoDS_Shape[] {
    const { occ, edgesService } = services;
    const cirDir = edgesService.getCircularEdgePlaneDirection({ shape: inputs.circle1 }, "circle1");
    const cirPos = edgesService.getCircularEdgeCenterPoint({ shape: inputs.circle1 }, "circle1");
    const { own, releaseAll } = kernelObjects();
    try {
        const circle1Aligned = own(intoCirclePlane(services, inputs.circle1, cirDir, cirPos));
        const circle2Aligned = own(intoCirclePlane(services, inputs.circle2, cirDir, cirPos));
        const qCircle1 = own(qualifiedCircle(services, circle1Aligned, "circle1"));
        const qCircle2 = own(qualifiedCircle(services, circle2Aligned, "circle2"));
        const tangentCircles = own(occ.GccAna_Circ2d2TanRad_fromTwoQualifiedCirc(qCircle1, qCircle2, inputs.radius, inputs.tolerance));
        return tangentCirclesOutOfPlane(services, tangentCircles, cirDir, cirPos);
    } catch (error) {
        throw readKernelException(occ, error);
    } finally {
        releaseAll();
    }
}
