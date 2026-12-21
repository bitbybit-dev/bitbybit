import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { createSurfaceMock, createSurfaceMock2, mockOCCTBoxDecomposedMesh, mockOCCTBoxMeshBuffers, mockJSCADBoxDecomposedMesh } from "../__mocks__/test-data";
import { Tag } from "@bitbybit-dev/core";
import { JSCADText } from "@bitbybit-dev/jscad-worker";
import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { Context } from "../context";
import { DrawHelper } from "../draw-helper";
import { Draw } from "./draw";
import { JSCADWorkerManager } from "@bitbybit-dev/jscad-worker";
import { OCCTWorkerManager } from "@bitbybit-dev/occt-worker/lib";
import type { MeshBasicMaterial } from "three";
import { Group, InstancedMesh, Mesh, MeshPhongMaterial, Scene } from "three";
import { flatOf, partialMock, testLook } from "../__mocks__/test-helpers";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import * as THREE from "three";
import * as Inputs from "../inputs";
import { ManifoldWorkerManager } from "@bitbybit-dev/manifold-worker";

const IDENTITY_TRANSFORM: Inputs.JSCAD.JSCADMat4 = [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
];
const jscadSolid = (color?: Inputs.JSCAD.JSCADColor): Inputs.JSCAD.JSCADGeom3 =>
    color === undefined
        ? { polygons: [], transforms: IDENTITY_TRANSFORM }
        : { polygons: [], transforms: IDENTITY_TRANSFORM, color };
const manifoldShape = (hash: number): Inputs.Manifold.ManifoldPointer => ({ hash, type: "manifold-shape" });
const verbCurve = (points: Inputs.Base.Point3[]) => ({ _data: { controlPoints: [], knots: [], degree: 1 }, tessellate: () => points });


describe("Draw unit tests", () => {
    let draw: Draw;
    let tag: Tag;
    let occtWorkerManager: OCCTWorkerManager;
    let jscadWorkerManager: JSCADWorkerManager;
    let manifoldWorkerManager: ManifoldWorkerManager;
    let vector: Vector;
    let solidText: JSCADText;

    beforeAll(() => {
        const context = new Context();
        jscadWorkerManager = new JSCADWorkerManager();
        occtWorkerManager = new OCCTWorkerManager();
        manifoldWorkerManager = new ManifoldWorkerManager();

        solidText = new JSCADText(jscadWorkerManager);

        const math = new MathBitByBit();
        const geometryHelper = new GeometryHelper();

        vector = new Vector(math, geometryHelper);

        const drawHelper = new DrawHelper(context, solidText, vector, jscadWorkerManager, manifoldWorkerManager, occtWorkerManager);
        context.scene = new Scene();
        tag = new Tag(context);
        draw = new Draw(drawHelper, context, tag, testLook());
    });

    describe("Draw point and points tests", () => {

        it("should draw a point via draw any async without options", async () => {
            const res = await draw.drawAnyAsync({ entity: [1, -2, 3] });
            expect(res.name).toContain("pointMesh");
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.point);
            expect(res.children.length).toBe(1);
            expect(res.children[0]).toBeDefined();
            expect(res.children[0] instanceof InstancedMesh).toBe(true);
        });

        it("should draw a point via draw any without options", () => {
            const res = draw.drawAny({ entity: [-1, 2, -3] });
            expect(res.name).toContain("pointMesh");
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.point);
            expect(res.children.length).toBe(1);
            expect(res.children[0]).toBeDefined();
            expect(res.children[0] instanceof InstancedMesh).toBe(true);
        });

        it("should draw a point via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
            };
            const res = draw.drawAny({ entity: [-1, 2, -3], options });

            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.point);
            expect(res.name).toContain("pointMesh");
            
            expect(res.children.length).toBe(1);
            expect(res.children[0]).toBeDefined();
            expect(res.children[0] instanceof InstancedMesh).toBe(true);
            
            const ptMesh = res.children[0]! as InstancedMesh;
            const material = ptMesh.material as MeshBasicMaterial;
            expect(material.color.getHex()).toBe(0xff0000);
        });

        it("should update the same point via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true
            };
            const res = draw.drawAny({ entity: [-1, 2, -3], options });
            const res2 = draw.drawAny({ entity: [2, 5, 5], options, group: res });

            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.point);
            expect(res2.userData["type"]).toBe(Inputs.Draw.drawingTypes.point);
            expect(res2.name).toContain("pointMesh");
            expect(res2.name).toEqual(res.name);
            
            expect(res2.children.length).toBe(1);
            expect(res2.children[0]).toBeDefined();
            expect(res2.children[0] instanceof InstancedMesh).toBe(true);
            
            const ptMesh = res2.children[0]! as InstancedMesh;
            const material = ptMesh.material as MeshBasicMaterial;
            expect(material.color.getHex()).toBe(0xff0000);
        });

        it("should update the same point via draw any with options that have colors in array", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: ["#0000ff"],
                updatable: true
            };
            const res = draw.drawAny({ entity: [-1, 2, -3], options });
            const res2 = draw.drawAny({ entity: [2, 5, 5], options, group: res });

            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.point);
            expect(res2.userData["type"]).toBe(Inputs.Draw.drawingTypes.point);
            expect(res2.name).toContain("pointMesh");
            expect(res2.name).toEqual(res.name);
            
            expect(res2.children.length).toBe(1);
            expect(res2.children[0]).toBeDefined();
            expect(res2.children[0] instanceof InstancedMesh).toBe(true);
            
            const ptMesh = res.children[0]! as InstancedMesh;
            const ptMesh2 = res2.children[0]! as InstancedMesh;
            const material = ptMesh.material as MeshBasicMaterial;
            const material2 = ptMesh2.material as MeshBasicMaterial;
            expect(material.name).toEqual(material2.name);
            expect(material.color.getHex()).toBe(0x0000ff);
            res2.children.forEach((child, index) => {
                expect(child.name).toEqual(res.children[index]!.name);
            });
        });

        it("should draw a points via draw any async without options", async () => {
            const res = await draw.drawAnyAsync({ entity: [[1, -2, 3], [2, 3, 4], [-3, 2, -1]] });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.points);
            expect(res.name).toContain("pointsMesh");
            expect(res.children.length).toBe(1);
            expect(res.children[0]).toBeDefined();
            expect(res.children[0] instanceof InstancedMesh).toBe(true);
            const instancedMesh = res.children[0]! as InstancedMesh;
            expect(instancedMesh.count).toBe(3);
        });

        it("should update points via draw any async without options", async () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: ["#0000ff"],
                updatable: true
            };
            const res = await draw.drawAnyAsync({ entity: [[1, -2, 3], [2, 3, 4], [-3, 2, -1]], options });
            const res2 = await draw.drawAnyAsync({ entity: [[-1, 2, -3], [2.2, 3.5, -3], [3, -2, 1.5]], options, group: res });

            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.points);
            expect(res2.userData["type"]).toBe(Inputs.Draw.drawingTypes.points);
            expect(res.name).toContain("pointsMesh");
            expect(res.name).toEqual(res2.name);
            
            expect(res.children.length).toBe(1);
            expect(res2.children.length).toBe(1);
            expect(res.children[0] instanceof InstancedMesh).toBe(true);
            expect(res2.children[0] instanceof InstancedMesh).toBe(true);
            
            const instancedMesh = res2.children[0]! as InstancedMesh;
            const material = instancedMesh.material as MeshBasicMaterial;
            expect(material.color.getHex()).toBe(0x0000ff);
            expect(instancedMesh.count).toBe(3);
        });

        it("should create new points if two lists that should update are not of equal length", async () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: ["#0000ff"],
                updatable: true
            };
            const res = await draw.drawAnyAsync({ entity: [[1, -2, 3], [2, 3, 4], [-3, 2, -1]], options });
            const res2 = await draw.drawAnyAsync({ entity: [[-1, 2, -3], [2.2, 3.5, -3], [3, -2, 1.5], [4, -4, 1.5]], options, group: res });

            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.points);
            expect(res2.userData["type"]).toBe(Inputs.Draw.drawingTypes.points);
            expect(res.name).toContain("pointsMesh");
            
            expect(res.children.length).toBe(1);
            expect(res2.children.length).toBe(1);
            
            expect(res.name).not.toEqual(res2.name);
            const instancedMesh = res.children[0]! as InstancedMesh;
            const instancedMesh2 = res2.children[0]! as InstancedMesh;
            expect(instancedMesh.count).toBe(3);
            expect(instancedMesh2.count).toBe(4);
            expect(instancedMesh2.name).not.toEqual(instancedMesh.name);
        });

        it("should create detailed points if there are fewer then 1000 points in the list", async () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 3,
                colours: ["#0000ff"]
            };
            const res = await draw.drawAnyAsync({ entity: [[1, -2, 3], [2, 3, 4], [-3, 2, -1]], options });
            const mesh = res.children[0]! as InstancedMesh;
            expect(mesh.geometry.attributes["position"]!.count).toEqual(49);
        });

        it("should create less detailed points if there are more then 1000 points in the list", async () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 3,
                colours: ["#0000ff"]
            };
            const points: Inputs.Base.Point3[] = [];
            for (let i = 0; i < 1005; i++) {
                points.push([1, i, 3]);
            }
            const res = await draw.drawAnyAsync({ entity: points, options });
            const mesh = res.children[0]! as InstancedMesh;
            expect(mesh.geometry.attributes["position"]!.count).toEqual(12);
        });

        it("should create coloured points", async () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 3,
                colours: ["#0000ff", "#ff0000", "#00ff00"]
            };
            const res = await draw.drawAnyAsync({ entity: [[1, -2, 3], [2, 3, 4], [-3, 2, -1]], options });
            expect(res.children.length).toBe(3);
            const mat1 = (res.children[0]! as InstancedMesh).material as MeshBasicMaterial;
            const mat2 = (res.children[1] as InstancedMesh).material as MeshBasicMaterial;
            const mat3 = (res.children[2] as InstancedMesh).material as MeshBasicMaterial;
            expect(mat1.color.getHex()).toBe(0x0000ff);
            expect(mat2.color.getHex()).toBe(0xff0000);
            expect(mat3.color.getHex()).toBe(0x00ff00);
        });

        it("should create all points of the same colour if lengths of positions and colours do not match", async () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 3,
                colours: ["#0000ff", "#ff0000"]
            };
            const res = await draw.drawAnyAsync({ entity: [[1, -2, 3], [2, 3, 4], [-3, 2, -1]], options });

            expect(res.children.length).toBe(2);
            const mat1 = (res.children[0]! as InstancedMesh).material as MeshBasicMaterial;
            const mat2 = (res.children[1] as InstancedMesh).material as MeshBasicMaterial;
            expect(mat1.color.getHex()).toBe(0x0000ff);
            expect(mat2.color.getHex()).toBe(0xff0000);
        });
    });

    describe("Draw line tests", () => {

        it("should draw a line via draw any async without options", async () => {
            const res = await draw.drawAnyAsync({ entity: { start: [1, -2, 3], end: [0, -3, 0] } });
            expect(res.name).toContain("polylines");
            expect(res.children.length).toBe(1);
            expect(res.children[0] instanceof LineSegments2).toBe(true);
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.line);
        });

        it("should draw a line via draw any without options", () => {
            const res = draw.drawAny({ entity: { start: [1, -3, 3], end: [0, -3, 4] } });
            expect(res.name).toContain("polylines");
            expect(res.children.length).toBe(1);
            expect(res.children[0] instanceof LineSegments2).toBe(true);
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.line);
        });

        it("should draw a line via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
            };
            const res = draw.drawAny({ entity: { start: [1, -3, 3], end: [0, -3, 4] }, options });

            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.line);

            const ptMesh = res.children[0]! as LineSegments2;
            expect(res.name).toContain("polylines");
            expect(flatOf(ptMesh.geometry.attributes["instanceStart"]!).toString()).toEqual("1,-3,3,0,-3,4");
        });

        it("should draw lines via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
            };

            const res = draw.drawAny({ entity: [{ start: [1, -3, 3], end: [0, -3, 4] }, { start: [1, 3, 3], end: [0, 3, -4] }], options });

            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.lines);

            const ptMesh = res.children[0]! as LineSegments2;
            expect(res.name).toContain("polylines");
            expect(flatOf(ptMesh.geometry.attributes["instanceStart"]!).toString()).toEqual("1,-3,3,0,-3,4,1,3,3,0,3,-4");
        });

        it("should update lines via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
            };
            const res = draw.drawAny({ entity: [{ start: [1, -3, 3], end: [0, -3, 4] }, { start: [1, 3, 3], end: [0, 3, -4] }], options });
            const res2 = draw.drawAny({ entity: [{ start: [3, -4, 4], end: [1, -4, 5] }, { start: [2, 4, 4], end: [1, 4, -5] }], options, group: res });

            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.lines);
            expect(res2.name).toEqual(res.name);
            const ptMesh = res.children[0]! as LineSegments2;
            expect(res.name).toContain("polylines");
            expect(flatOf(ptMesh.geometry.attributes["instanceStart"]!).toString()).toEqual("3,-4,4,1,-4,5,2,4,4,1,4,-5");
        });

        it("should update a line via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
            };
            const res = draw.drawAny({ entity: { start: [1, -3, 3], end: [0, -3, 4] }, options });
            const res2 = draw.drawAny({ entity: { start: [1, 3, -33], end: [0, -33, 4] }, options, group: res });

            expect(res2.userData["type"]).toBe(Inputs.Draw.drawingTypes.line);
            expect(res.name).toEqual(res2.name);

            const lineSegments2 = res2.children[0]! as LineSegments2;
            expect(flatOf(lineSegments2.geometry.attributes["instanceStart"]!).toString()).toEqual("1,3,-33,0,-33,4");
        });

        it("should create a polyline via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff00ff",
                updatable: false,
            };
            const res = draw.drawAny({ entity: { points: [[1, -3, 3], [0, -3, 4], [3, 4, 5]] }, options });

            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.polyline);

            const lineSegments1 = res.children[0]! as LineSegments2;
            expect(flatOf(lineSegments1.geometry.attributes["instanceStart"]!).toString()).toEqual("1,-3,3,0,-3,4,0,-3,4,3,4,5");
        });

        it("should update a polyline via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff00ff",
                updatable: true,
            };
            const res = draw.drawAny({ entity: { points: [[1, -3, 3], [0, -3, 4], [3, 4, 5]] }, options });
            const res2 = draw.drawAny({ entity: { points: [[2, -4, 4], [1, -4, 3], [4, 5, 6]] }, options, group: res });

            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.polyline);
            expect(res.name).toEqual(res2.name);
            const lineSegments1 = res.children[0]! as LineSegments2;
            expect(flatOf(lineSegments1.geometry.attributes["instanceStart"]!).toString()).toEqual("2,-4,4,1,-4,3,1,-4,3,4,5,6");
        });

        it("should create a closed polyline with color via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff00ff",
                updatable: false,
            };
            const res = draw.drawAny({
                entity: [
                    { points: [[1, -3, 3], [0, -3, 4], [3, 4, 5]], isClosed: true, color: [1, 0, 1] },
                    { points: [[1, -3, 3], [0, -3, 4], [3, 4, 5]], isClosed: false, color: [1, 1, 1] }
                ], options
            });

            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.polylines);

            const lineSegments1 = res.children[0]! as LineSegments2;
            expect(flatOf(lineSegments1.geometry.attributes["instanceStart"]!).toString()).toEqual("1,-3,3,0,-3,4,0,-3,4,3,4,5,3,4,5,1,-3,3,1,-3,3,0,-3,4,0,-3,4,3,4,5");
        });

        it("should update a polyline via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
            };
            const res = draw.drawAny({ entity: [{ points: [[1, -3, 3], [0, -3, 4], [3, 4, 5]] }, { points: [[3, -3, 3], [4, -4, 5], [4, 6, 5]] }], options });
            const res2 = draw.drawAny({ entity: [{ points: [[2, -4, 5], [1, -2, 3], [4, 6, 7]] }, { points: [[9, -4, 2], [3, -3, 5], [6, 4, 3]] }], options, group: res });

            expect(res2.userData["type"]).toBe(Inputs.Draw.drawingTypes.polylines);
            expect(res.name).toEqual(res2.name);

            const lineSegments1 = res.children[0]! as LineSegments2;
            const lineSegments2 = res2.children[0]! as LineSegments2;

            expect(lineSegments1.name).toEqual(lineSegments2.name);

            expect(flatOf(lineSegments2.geometry.attributes["instanceStart"]!).toString()).toEqual("2,-4,5,1,-2,3,1,-2,3,4,6,7,9,-4,2,3,-3,5,3,-3,5,6,4,3");
        });

        it("should update a polyline via draw any with options if at least one polyline has more points", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
            };
            const res = draw.drawAny({ entity: [{ points: [[1, -3, 3], [0, -3, 4], [3, 4, 5]] }, { points: [[3, -3, 3], [4, -4, 5], [4, 6, 5]] }], options });
            const res2 = draw.drawAny({ entity: [{ points: [[2, -4, 5], [1, -2, 3], [4, 6, 7], [3, 4, 6]] }, { points: [[9, -4, 2], [3, -3, 5], [6, 4, 3]] }], options, group: res });

            expect(res2.userData["type"]).toBe(Inputs.Draw.drawingTypes.polylines);
            expect(res2).toBe(res);
            expect(res.children).toHaveLength(1);

            const lineSegments = res2.children[0]! as LineSegments2;
            expect(flatOf(lineSegments.geometry.attributes["instanceStart"]!).toString()).toEqual("2,-4,5,1,-2,3,1,-2,3,4,6,7,4,6,7,3,4,6,9,-4,2,3,-3,5,3,-3,5,6,4,3");
        });
    });

    describe("Draw verb geometry tests", () => {
        it("should draw a curve", async () => {
            const curveMock = {
                tessellate: () => {
                    return [[1, 2, 3], [2, 3, 4], [3, 4, 5], [4, 5, 6]];
                },
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
            };
            const res = await draw.drawAnyAsync({ entity: curveMock, options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbCurve);
            expect(res).toBeDefined();
            expect(res.name).toContain("polyline");
            expect(res.children.length).toBe(1);
            const lineSegments = res.children[0]! as LineSegments2;
            expect(flatOf(lineSegments.geometry.attributes["instanceStart"]!).toString()).toEqual("1,2,3,2,3,4,2,3,4,3,4,5,3,4,5,4,5,6");
        });

        it("should draw curves", async () => {
            const curveMock1 = {
                tessellate: () => {
                    return [[1, 2, 3], [2, 3, 4], [3, 4, 5], [4, 5, 6]];
                },
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const curveMock2 = {
                tessellate: () => {
                    return [[3, 2, 3], [4, 3, 4], [3, 5, 5], [3, 5, 6]];
                },
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
            };
            const res = await draw.drawAnyAsync({ entity: [curveMock1, curveMock2], options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbCurves);
            expect(res).toBeDefined();
            expect(res.name).toContain("polyline");
            const lineSegments = res.children[0]! as LineSegments2;
            expect(flatOf(lineSegments.geometry.attributes["instanceStart"]!).toString()).toEqual("1,2,3,2,3,4,2,3,4,3,4,5,3,4,5,4,5,6,3,2,3,4,3,4,4,3,4,3,5,5,3,5,5,3,5,6");
        });

        it("should update drawn curves", async () => {
            const curveMock1 = {
                tessellate: () => {
                    return [[1, 2, 3], [2, 3, 4], [3, 4, 5], [4, 5, 6]];
                },
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const curveMock2 = {
                tessellate: () => {
                    return [[3, 2, 3], [4, 3, 4], [3, 5, 5], [3, 5, 6]];
                },
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
            };
            const res = await draw.drawAnyAsync({ entity: [curveMock1, curveMock2], options });
            const res2 = await draw.drawAnyAsync({ entity: [curveMock2, curveMock1], options, group: res });

            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbCurves);
            expect(res).toBeDefined();
            expect(res.name).toContain("polyline");
            expect(res.name).toEqual(res2.name);
            const lineSegments = res.children[0]! as LineSegments2;
            expect(flatOf(lineSegments.geometry.attributes["instanceStart"]!).toString()).toEqual("3,2,3,4,3,4,4,3,4,3,5,5,3,5,5,3,5,6,1,2,3,2,3,4,2,3,4,3,4,5,3,4,5,4,5,6");
        });

        it("should create new verb curve", async () => {
            const curveMock1 = {
                tessellate: () => {
                    return [[1, 2, 3], [2, 3, 4], [3, 4, 5], [4, 5, 6]];
                },
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const curveMock2 = {
                tessellate: () => {
                    return [[3, 2, 3], [4, 3, 4], [3, 5, 5], [3, 5, 6]];
                },
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
            };
            const res = await draw.drawAnyAsync({ entity: curveMock1, options });
            const res2 = await draw.drawAnyAsync({ entity: curveMock2, options, group: res });

            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbCurve);
            expect(res).toBeDefined();
            expect(res.name).toContain("polyline");
            expect(res.name).toEqual(res2.name);
            const lineSegments1 = res.children[0]! as LineSegments2;
            expect(flatOf(lineSegments1.geometry.attributes["instanceStart"]!).toString()).toEqual("3,2,3,4,3,4,4,3,4,3,5,5,3,5,5,3,5,6");
            const lineSegments2 = res2.children[0]! as LineSegments2;
            expect(flatOf(lineSegments2.geometry.attributes["instanceStart"]!).toString()).toEqual("3,2,3,4,3,4,4,3,4,3,5,5,3,5,5,3,5,6");
        });

        it("should draw verb surface", async () => {
            const surfaceMock = createSurfaceMock();
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
            };
            const res = await draw.drawAnyAsync({ entity: surfaceMock, options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbSurface);
            expect(res).toBeDefined();
            expect(res.name).toContain("surface");
            expect(res.children.length).toBe(2);
            const faceMesh = res.children[0]! as Mesh;
            const material = faceMesh.material as MeshPhongMaterial;
            expect(material.color.getHex()).toBe(0xff0000);
            expect(faceMesh.geometry.attributes["position"]!.array.toString()).toEqual("1,2,3,2,3,4,3,4,5,2,3,4,3,4,5,4,5,6,3,4,5,4,5,6,34,-5,3");
        });

        it("should draw verb surface and hide it", async () => {
            const surfaceMock = createSurfaceMock();
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
                hidden: true,
            };
            const res = await draw.drawAnyAsync({ entity: surfaceMock, options });
            expect(res.visible).toBe(false);
        });

        it("should create new verb surface mesh in the older group when updating as that is not meant for real time updates", async () => {
            const surfaceMock1 = createSurfaceMock();
            const surfaceMock2 = createSurfaceMock2();
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
            };
            const res = await draw.drawAnyAsync({ entity: surfaceMock1, options });
            const res2 = await draw.drawAnyAsync({ entity: surfaceMock2, options, group: res });

            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbSurface);
            expect(res).toBeDefined();
            expect(res.name).toContain("surface");
            expect(res.children.length).toBe(2);
            expect(res2.name).toEqual(res.name);
            const faceMesh = res.children[0]! as Mesh;
            const material = faceMesh.material as MeshPhongMaterial;
            expect(material.color.getHex()).toBe(0xff0000);
            expect(faceMesh.geometry.attributes["position"]!.array.toString()).toEqual("1,3,3,2,5,4,3,6,5,2,5,4,3,6,5,3,5,6,3,6,5,3,5,6,3,-5,3");
        });

        it("should draw verb surfaces", async () => {
            const surfaceMock1 = createSurfaceMock();
            const surfaceMock2 = {
                ...surfaceMock1
            };
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: ["#ff0000", "#00ff00"],
                updatable: true,
            };
            const res = await draw.drawAnyAsync({ entity: [surfaceMock1, surfaceMock2], options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbSurfaces);
            expect(res).toBeDefined();
            expect(res.name).toContain("colouredSurfaces");
            expect(res.children.length).toBe(2);

            const faceMesh1 = res.children[0]!.children[0] as Mesh;
            const material1 = faceMesh1.material as MeshPhongMaterial;
            expect(material1.color.getHex()).toBe(0xff0000);

            const faceMesh2 = res.children[1]!.children[0] as Mesh;
            const material2 = faceMesh2.material as MeshPhongMaterial;
            expect(material2.color.getHex()).toBe(0x00ff00);

            expect(faceMesh1.geometry.attributes["position"]!.array.toString()).toEqual("1,2,3,2,3,4,3,4,5,2,3,4,3,4,5,4,5,6,3,4,5,4,5,6,34,-5,3");
        });
    });

    describe("Draw OCCT geometry tests", () => {

        it("should draw a cube mesh with default options", async () => {
            const options = new Inputs.Draw.DrawOcctShapeOptions();
            occtWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue(mockOCCTBoxMeshBuffers());

            const res = await draw.drawAnyAsync({ entity: { type: "occ-shape", hash: 12314455 }, options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.occt);
            expect(res).toBeDefined();
            expect(res.name).toContain("brepMesh");
            expect(res.children.length).toBe(3);
        });

        it("should draw a cube mesh with custom material", async () => {
            const options = new Inputs.Draw.DrawOcctShapeOptions();
            const customMaterial = new MeshPhongMaterial({ color: 0xff00ff });
            options.faceMaterial = customMaterial;

            occtWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue(mockOCCTBoxMeshBuffers());

            const res = await draw.drawAnyAsync({ entity: { type: "occ-shape", hash: 12314455 }, options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.occt);
            expect(res).toBeDefined();
            expect(res.name).toContain("brepMesh");
            expect(res.children.length).toBe(3);
            const face = res.children[0]!.children[0] as Mesh;
            const material = face.material as MeshPhongMaterial;
            expect(material.color.getHexString()).toEqual("ff00ff");
        });

        it("should draw a cube mesh with specific options", async () => {
            const options = new Inputs.Draw.DrawOcctShapeOptions();
            options.drawVertices = true;
            options.drawEdgeIndexes = true;
            options.drawFaceIndexes = true;
            occtWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue(mockOCCTBoxMeshBuffers());
            vi.spyOn(solidText, "createVectorText").mockResolvedValue([[[0, 0], [0.5, 0], [0.5, 0.3], [0, 0.3]]]);
            vector.add = vi.fn().mockReturnValue([1, 2, 3]);
            const res = await draw.drawAnyAsync({ entity: { type: "occ-shape", hash: 12314455 }, options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.occt);
            expect(res).toBeDefined();
            expect(res.name).toContain("brepMesh");
            expect(res.children.length).toBe(6);
        });

        it("should draw multiple cubes mesh with default options", async () => {
            const options = new Inputs.Draw.DrawOcctShapeOptions();
            occtWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue([mockOCCTBoxMeshBuffers(), mockOCCTBoxMeshBuffers()]);

            const res = await draw.drawAnyAsync({ entity: [{ type: "occ-shape", hash: 12314455 }, { type: "occ-shape", hash: 12314455 }], options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.occtShapes);
            expect(res).toBeDefined();
            expect(res.name).toContain("shapesMeshContainer");
            expect(res.children.length).toBe(2);
        });

        it("should draw multiple cubes with custom material with default options", async () => {
            const options = new Inputs.Draw.DrawOcctShapeOptions();
            const customMaterial = new MeshPhongMaterial({ color: 0xff00ff });
            options.faceMaterial = customMaterial;
            occtWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue([mockOCCTBoxMeshBuffers(), mockOCCTBoxMeshBuffers()]);

            const res = await draw.drawAnyAsync({ entity: [{ type: "occ-shape", hash: 12314455 }, { type: "occ-shape", hash: 12314455 }], options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.occtShapes);
            expect(res).toBeDefined();
            expect(res.name).toContain("shapesMeshContainer");
            expect(res.children.length).toBe(2);
            const face = res.children[0]!.children[0]!.children[0] as Mesh;
            const material = face.material as MeshPhongMaterial;

            expect(material.color.getHexString()).toEqual("ff00ff");
        });

        it("should color decomposed meshes drawn as a list over one surface analysis range", async () => {
            // Arrange
            const analyzed = (x: number, value: number): Inputs.OCCT.DecomposedMeshDto => ({
                faceList: [{
                    faceIndex: 0,
                    vertexCoord: [x, 0, 0, x + 1, 0, 0, x, 1, 0],
                    vertexCoordVec: [[x, 0, 0], [x + 1, 0, 0], [x, 1, 0]],
                    normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    triIndexes: [0, 1, 2],
                    numberOfTriangles: 1,
                    centerPoint: [x, 0, 0],
                    centerNormal: [0, 0, 1],
                    uvs: [],
                    analysisValues: [value, value, value],
                }],
                edgeList: [],
                pointsList: [],
            });

            // Act
            const res = await draw.drawAnyAsync({ entity: [analyzed(0, 0), analyzed(10, 10)], options: { drawTwoSided: false } });

            // Assert
            const colors = res.children.map(shape => {
                const faces: Mesh[] = [];
                shape.traverse(child => { if (child instanceof Mesh && !(child instanceof LineSegments2)) { faces.push(child); } });
                return flatOf(faces[0]!.geometry.getAttribute("color"));
            });
            expect(colors).toEqual([[0, 0, 1, 0, 0, 1, 0, 0, 1], [1, 0, 0, 1, 0, 0, 1, 0, 0]]);
        });
    });

    describe("Draw JSCAD meshes", () => {

        it("should draw a JSCAD mesh with default options", async () => {
            const options = new Inputs.Draw.DrawBasicGeometryOptions();
            jscadWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue(mockJSCADBoxDecomposedMesh());
            const res = await draw.drawAnyAsync({ entity: jscadSolid(), options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.jscadMesh);
            expect(res).toBeDefined();
            expect(res.name).toContain("jscadMesh");
            expect(res.children.length).toBe(2);
        });

        it("should draw a JSCAD mesh with specified color options", async () => {
            const options = new Inputs.Draw.DrawBasicGeometryOptions();
            jscadWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue({ ...mockJSCADBoxDecomposedMesh() });
            const res = await draw.drawAnyAsync({ entity: jscadSolid([0, 1, 0]), options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.jscadMesh);
            expect(res).toBeDefined();
            expect(res.name).toContain("jscadMesh");
            expect(res.children.length).toBe(2);
            const mesh = res.children[0]! as Mesh;
            const material = mesh.material as MeshPhongMaterial;
            expect(material.color.getHexString()).toEqual("00ff00");
        });

        it("should draw a JSCAD mesh with specified color options", async () => {
            const options = new Inputs.Draw.DrawBasicGeometryOptions();
            options.colours = "#00ffff";
            jscadWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue({ ...mockJSCADBoxDecomposedMesh() });
            const res = await draw.drawAnyAsync({ entity: jscadSolid(), options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.jscadMesh);
            expect(res).toBeDefined();
            expect(res.name).toContain("jscadMesh");
            expect(res.children.length).toBe(2);
            const mesh = res.children[0]! as Mesh;
            const material = mesh.material as MeshPhongMaterial;
            expect(material.color.getHexString()).toEqual("00ffff");
        });

        it("should draw jscad mesh with native color and ignor options color", async () => {
            const options = new Inputs.Draw.DrawBasicGeometryOptions();
            options.colours = "#00ffff";
            jscadWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue({ ...mockJSCADBoxDecomposedMesh() });
            const res = await draw.drawAnyAsync({ entity: jscadSolid([0, 0, 1]), options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.jscadMesh);
            expect(res).toBeDefined();
            expect(res.name).toContain("jscadMesh");
            expect(res.children.length).toBe(2);
            const mesh = res.children[0]! as Mesh;
            const material = mesh.material as MeshPhongMaterial;
            expect(material.color.getHexString()).toEqual("0000ff");
        });

        it("should draw multiple JSCAD meshes with default options", async () => {
            const options = new Inputs.Draw.DrawBasicGeometryOptions();
            jscadWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue([mockJSCADBoxDecomposedMesh(), mockJSCADBoxDecomposedMesh()]);
            const res = await draw.drawAnyAsync({ entity: [jscadSolid(), jscadSolid()], options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.jscadMeshes);
            expect(res).toBeDefined();
            expect(res.name).toContain("jscadMesh");
            expect(res.children.length).toBe(2);
        });

        it("should draw multiple JSCAD meshes with custom color", async () => {
            const options = new Inputs.Draw.DrawBasicGeometryOptions();
            jscadWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue([mockJSCADBoxDecomposedMesh(), { ...mockJSCADBoxDecomposedMesh(), color: [0, 0, 1] }]);
            const res = await draw.drawAnyAsync({ entity: [jscadSolid(), jscadSolid()], options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.jscadMeshes);
            expect(res).toBeDefined();
            expect(res.name).toContain("jscadMesh");
            expect(res.children.length).toBe(2);
            const mesh = res.children[1]!.children[0] as Mesh;
            const material = mesh.material as MeshPhongMaterial;
            expect(material.color.getHexString()).toEqual("0000ff");

        });
    });

    describe("Draw segment tests", () => {

        it("should draw a segment (2-point array) via draw any", () => {
            const segment: Inputs.Base.Segment3 = [[0, 0, 0], [1, 2, 3]];
            const res = draw.drawAny({ entity: segment });
            expect(res.name).toContain("polylines");
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.line);
            expect(res.children[0] instanceof LineSegments2).toBe(true);
        });

        it("should draw a segment via draw any async", async () => {
            const segment: Inputs.Base.Segment3 = [[-1, -2, -3], [4, 5, 6]];
            const res = await draw.drawAnyAsync({ entity: segment });
            expect(res.name).toContain("polylines");
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.line);
        });

        it("should update a segment via draw any", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const segment1: Inputs.Base.Segment3 = [[0, 0, 0], [1, 1, 1]];
            const segment2: Inputs.Base.Segment3 = [[2, 2, 2], [3, 3, 3]];
            const res = draw.drawAny({ entity: segment1, options });
            const res2 = draw.drawAny({ entity: segment2, options, group: res });
            expect(res.name).toEqual(res2.name);
        });
    });

    describe("Draw edge cases and undefined handling", () => {

        it("should return undefined for undefined entity via drawAnyAsync", async () => {
            const inputs: unknown = { entity: undefined };
            const res = await draw.drawAnyAsync(inputs as Inputs.Draw.DrawAny<THREE.Group>);
            expect(res).toBeUndefined();
        });

        it("should return undefined for empty array entity via drawAnyAsync", async () => {
            const res = await draw.drawAnyAsync({ entity: [] });
            expect(res).toBeUndefined();
        });

        it("should return undefined for undefined entity via drawAny", () => {
            const unrecognisedEntity: unknown = { unknownType: true };
            const res = draw.drawAny({ entity: unrecognisedEntity as Inputs.Draw.Entity });
            expect(res).toBeUndefined();
        });
    });

    describe("Options functions", () => {

        it("should return simple options unchanged", () => {
            const options = new Inputs.Draw.DrawBasicGeometryOptions();
            options.colours = "#ff0000";
            options.size = 5;
            const result = draw.optionsSimple(options);
            expect(result).toEqual(options);
            expect(result.colours).toBe("#ff0000");
            expect(result.size).toBe(5);
        });

        it("should return OCCT shape options unchanged", () => {
            const options = new Inputs.Draw.DrawOcctShapeOptions();
            options.faceColour = "#00ff00";
            options.drawEdges = true;
            const result = draw.optionsOcctShape(options);
            expect(result).toEqual(options);
            expect(result.faceColour).toBe("#00ff00");
            expect(result.drawEdges).toBe(true);
        });
    });

    describe("Update via group userData type", () => {

        it("should update point when group has point type in userData", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const res = draw.drawAny({ entity: [1, 2, 3], options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.point);
            
            const res2 = draw.drawAny({ entity: [4, 5, 6], options, group: res });
            expect(res.name).toEqual(res2.name);
            expect(res2.children.length).toBe(1);
            expect(res2.children[0] instanceof InstancedMesh).toBe(true);
        });

        it("should update points when group has points type in userData", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const res = draw.drawAny({ entity: [[1, 2, 3], [4, 5, 6]], options });
            expect(res.userData["type"]).toBeDefined();
            
            const res2 = draw.drawAny({ entity: [[7, 8, 9], [10, 11, 12]], options, group: res });
            expect(res.name).toEqual(res2.name);
        });

        it("should update line when group has line type in userData", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const res = draw.drawAny({ entity: { start: [0, 0, 0], end: [1, 1, 1] }, options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.line);
            
            const res2 = draw.drawAny({ entity: { start: [2, 2, 2], end: [3, 3, 3] }, options, group: res });
            expect(res.name).toEqual(res2.name);
        });

        it("should update polyline when group has polyline type in userData", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const res = draw.drawAny({ entity: { points: [[0, 0, 0], [1, 1, 1], [2, 2, 2]] }, options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.polyline);
            
            const res2 = draw.drawAny({ entity: { points: [[3, 3, 3], [4, 4, 4], [5, 5, 5]] }, options, group: res });
            expect(res.name).toEqual(res2.name);
        });

        it("should update verb curve when group has verbCurve type in userData", () => {
            const curveMock1 = {
                tessellate: () => [[0, 0, 0], [1, 1, 1]],
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const curveMock2 = {
                tessellate: () => [[2, 2, 2], [3, 3, 3]],
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const res = draw.drawAny({ entity: curveMock1, options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbCurve);
            
            const res2 = draw.drawAny({ entity: curveMock2, options, group: res });
            expect(res.name).toEqual(res2.name);
        });

        it("should update verb surface when group has verbSurface type in userData", () => {
            const surfaceMock1 = createSurfaceMock();
            const surfaceMock2 = createSurfaceMock2();
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const res = draw.drawAny({ entity: surfaceMock1, options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbSurface);
            
            const res2 = draw.drawAny({ entity: surfaceMock2, options, group: res });
            expect(res.name).toEqual(res2.name);
        });

        it("should use options from group userData when no options provided", () => {
            const originalOptions = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                colours: "#ff0000",
                size: 5,
                updatable: true,
            };
            const res = draw.drawAny({ entity: [1, 2, 3], options: originalOptions });
            
            const res2 = draw.drawAny({ entity: [4, 5, 6], group: res });
            expect(res.name).toEqual(res2.name);
        });
    });

    describe("Draw Manifold meshes", () => {

        it("should draw a manifold shape", async () => {
            manifoldWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue({
                vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
                triVerts: new Uint32Array([0, 1, 2])
            });

            const options = new Inputs.Draw.DrawManifoldOrCrossSectionOptions();
            const res = await draw.drawAnyAsync({ entity: manifoldShape(123), options });
            expect(res).toBeDefined();
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.occt);
        });

        it("should draw multiple manifold shapes", async () => {
            manifoldWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue([
                {
                    vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
                    triVerts: new Uint32Array([0, 1, 2])
                },
                {
                    vertProperties: new Float32Array([2, 0, 0, 3, 0, 0, 2, 1, 0]),
                    triVerts: new Uint32Array([0, 1, 2])
                }
            ]);

            const options = new Inputs.Draw.DrawManifoldOrCrossSectionOptions();
            const res = await draw.drawAnyAsync({ 
                entity: [
                    manifoldShape(123),
                    manifoldShape(456)
                ], 
                options 
            });
            expect(res).toBeDefined();
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.occt);
        });

        it("should draw a mesh a Manifold worker already sent, without asking the worker again", async () => {
            // Arrange
            const callWorker = vi.fn();
            manifoldWorkerManager.genericCallToWorkerPromise = callWorker;
            const mesh = { numProp: 3, vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: new Uint32Array([0, 1, 2]) };

            // Act
            const res = await draw.drawAnyAsync({ entity: mesh });

            // Assert
            expect(callWorker).not.toHaveBeenCalled();
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.manifold);
        });

        it("should upload the texture coordinates a Manifold mesh carries after its normals", async () => {
            // Arrange
            const mesh = { numProp: 8, vertProperties: new Float32Array([0, 0, 0, 0, 0, 1, 0.5, 0.25, 1, 0, 0, 0, 0, 1, 1.5, 0.25, 0, 1, 0, 0, 0, 1, 0.5, 1.25]), triVerts: new Uint32Array([0, 1, 2]) };

            // Act
            const res = await draw.drawAnyAsync({ entity: mesh, options: { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), drawTwoSided: false } });

            // Assert
            const surface = res.children[0] as THREE.Mesh;
            expect(Array.from(surface.geometry.getAttribute("uv").array)).toEqual([0.5, 0.25, 1.5, 0.25, 0.5, 1.25]);
        });

        it("should draw a list of Manifold meshes into one container", async () => {
            // Arrange
            const mesh = { numProp: 3, vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: new Uint32Array([0, 1, 2]) };
            const options = { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), drawTwoSided: false };

            // Act
            const res = await draw.drawAnyAsync({ entity: [mesh, mesh], options });

            // Assert
            expect(res.children).toHaveLength(2);
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.manifold);
        });
    });

    describe("Draw indexed meshes", () => {
        let scene: Scene;
        let indexedDraw: Draw;

        beforeEach(() => {
            const context = new Context();
            scene = new Scene();
            context.scene = scene;
            const jscad = new JSCADWorkerManager();
            const helper = new DrawHelper(context, new JSCADText(jscad), new Vector(new MathBitByBit(), new GeometryHelper()), jscad, new ManifoldWorkerManager(), new OCCTWorkerManager());
            indexedDraw = new Draw(helper, context, new Tag(context), testLook());
        });

        const surfaceOf = (group: THREE.Object3D): THREE.Mesh => group.children[0] as THREE.Mesh;
        const numbersOf = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null | undefined): number[] => Array.from(attribute?.array ?? [], value => value + 0);

        it("should draw an indexed mesh with normals as a Manifold mesh is drawn, shaded by its normals, tagged as an indexed mesh", async () => {
            // Arrange
            const mesh: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], normals: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
            const options = { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), faceColour: "#00ff00", drawTwoSided: true };

            // Act
            const res = await indexedDraw.drawAnyAsync({ entity: mesh, options });

            // Assert
            const surface = surfaceOf(res);
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.indexedMesh);
            expect(res.userData["options"]).toEqual(expect.objectContaining({ faceColour: "#00ff00" }));
            expect(numbersOf(surface.geometry.getAttribute("position"))).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
            expect(numbersOf(surface.geometry.getAttribute("normal"))).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
            expect(numbersOf(surface.geometry.getIndex())).toEqual([0, 1, 2]);
            expect((surface.material as THREE.MeshPhysicalMaterial).color.getHexString()).toBe("00ff00");
            expect(res.children).toHaveLength(2);
        });

        it("should shade an indexed mesh without normals by normals worked out from its counter-clockwise triangles", async () => {
            // Arrange
            const mesh: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] };

            // Act
            const res = await indexedDraw.drawAnyAsync({ entity: mesh, options: { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), drawTwoSided: false } });

            // Assert
            const surface = surfaceOf(res);
            expect(numbersOf(surface.geometry.getAttribute("normal"))).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
            expect(numbersOf(surface.geometry.getIndex())).toEqual([0, 1, 2]);
            expect(res.children).toHaveLength(1);
        });

        it("should draw a list of indexed meshes into one container, leaving every mesh it was given as it was", async () => {
            // Arrange
            const meshes: Inputs.Base.IndexedMesh[] = [
                { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] },
                { positions: [2, 0, 0, 3, 0, 0, 2, 1, 0], indices: [0, 1, 2], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1] },
            ];
            const given = structuredClone(meshes);

            // Act
            const res = await indexedDraw.drawAnyAsync({ entity: meshes, options: { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), drawTwoSided: false } });

            // Assert
            expect(res.children).toHaveLength(2);
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.indexedMesh);
            expect(meshes).toEqual(given);
        });

        it("should redraw an indexed mesh with the options the group it drew before kept", async () => {
            // Arrange
            const mesh: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] };
            const first = await indexedDraw.drawAnyAsync({ entity: mesh, options: { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), faceColour: "#123456", drawTwoSided: false } });

            // Act
            const res = await indexedDraw.drawAnyAsync({ entity: mesh, group: first });

            // Assert
            expect((surfaceOf(res).material as THREE.MeshPhysicalMaterial).color.getHexString()).toBe("123456");
        });

        it("should refuse a list with a mesh it cannot draw, naming it by its place, before adding anything to the scene", async () => {
            // Arrange
            const before = scene.children.length;
            const meshes: Inputs.Base.IndexedMesh[] = [
                { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] },
                { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], normals: [0, 0, 1] },
            ];

            // Act
            const drawList = indexedDraw.drawAnyAsync({ entity: meshes });

            // Assert
            await expect(drawList).rejects.toThrow("Indexed mesh 1 cannot be drawn: it holds 3 normal values for 9 position values");
            expect(scene.children).toHaveLength(before);
        });
    });

    describe("Draw polylines (multiple)", () => {

        it("should draw multiple polylines via drawAny", () => {
            const polylines = [
                { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] as Inputs.Base.Point3[] },
                { points: [[2, 0, 0], [3, 0, 0], [3, 1, 0]] as Inputs.Base.Point3[] },
                { points: [[4, 0, 0], [5, 0, 0], [5, 1, 0]] as Inputs.Base.Point3[] }
            ];
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                colours: "#ff00ff",
            };
            const res = draw.drawAny({ entity: polylines, options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.polylines);
            expect(res.name).toContain("polylines");
        });

        it("should draw multiple polylines with different colors", () => {
            const polylines = [
                { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] as Inputs.Base.Point3[] },
                { points: [[2, 0, 0], [3, 0, 0], [3, 1, 0]] as Inputs.Base.Point3[] },
                { points: [[4, 0, 0], [5, 0, 0], [5, 1, 0]] as Inputs.Base.Point3[] }
            ];
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                colours: ["#ff0000", "#00ff00", "#0000ff"],
            };
            const res = draw.drawAny({ entity: polylines, options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.polylines);
        });

        it("should update multiple polylines when group is provided", async () => {
            const polylines1 = [
                { points: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[] },
            ];
            const polylines2 = [
                { points: [[2, 2, 2], [3, 3, 3]] as Inputs.Base.Point3[] },
            ];
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const res = await draw.drawAnyAsync({ entity: polylines1, options });
            const res2 = await draw.drawAnyAsync({ entity: polylines2, options, group: res });
            expect(res.name).toEqual(res2.name);
            expect(res2.userData["type"]).toBe(Inputs.Draw.drawingTypes.polylines);
        });

        it("should return undefined for empty polylines array via drawAnyAsync", async () => {
            const polylines: Inputs.Base.Polyline3[] = [];
            const res = await draw.drawAnyAsync({ entity: polylines });
            expect(res).toBeUndefined();
        });
    });

    describe("Draw lines (multiple)", () => {

        it("should draw multiple lines as Line3 objects via drawAny", () => {
            const lines: Inputs.Base.Line3[] = [
                { start: [0, 0, 0], end: [1, 1, 1] },
                { start: [2, 2, 2], end: [3, 3, 3] },
                { start: [4, 4, 4], end: [5, 5, 5] }
            ];
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                colours: "#ff0000",
            };
            const res = draw.drawAny({ entity: lines, options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.lines);
            expect(res.name).toContain("polylines");
        });

        it("should draw multiple segments via drawAnyAsync", async () => {
            const segments: Inputs.Base.Segment3[] = [
                [[0, 0, 0], [1, 1, 1]],
                [[2, 2, 2], [3, 3, 3]]
            ];
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                colours: "#00ff00",
            };
            const res = await draw.drawAnyAsync({ entity: segments, options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.lines);
        });

        it("should update multiple lines when group is provided", async () => {
            const lines1: Inputs.Base.Line3[] = [
                { start: [0, 0, 0], end: [1, 1, 1] },
            ];
            const lines2: Inputs.Base.Line3[] = [
                { start: [5, 5, 5], end: [6, 6, 6] },
            ];
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const res = await draw.drawAnyAsync({ entity: lines1, options });
            const res2 = await draw.drawAnyAsync({ entity: lines2, options, group: res });
            expect(res.name).toEqual(res2.name);
            expect(res2.userData["type"]).toBe(Inputs.Draw.drawingTypes.lines);
        });

        it("should handle mixed line formats in array", async () => {
            const lines: Inputs.Base.Line3[] = [
                { start: [0, 0, 0], end: [1, 0, 0] },
                { start: [1, 0, 0], end: [1, 1, 0] },
                { start: [1, 1, 0], end: [0, 0, 0] }
            ];
            const res = await draw.drawAnyAsync({ entity: lines });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.lines);
        });
    });

    describe("Draw verb curves (multiple)", () => {

        it("should draw multiple verb curves via drawAny", () => {
            const curveMock1 = {
                tessellate: () => [[0, 0, 0], [1, 1, 1]],
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const curveMock2 = {
                tessellate: () => [[2, 2, 2], [3, 3, 3]],
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const curveMock3 = {
                tessellate: () => [[4, 4, 4], [5, 5, 5]],
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                colours: "#ff0000",
            };
            const res = draw.drawAny({ entity: [curveMock1, curveMock2, curveMock3], options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbCurves);
            expect(res.name).toContain("polylines");
        });

        it("should update multiple verb curves when group is provided", async () => {
            const curveMock1 = {
                tessellate: () => [[0, 0, 0], [1, 1, 1]],
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const curveMock2 = {
                tessellate: () => [[5, 5, 5], [6, 6, 6]],
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const res = await draw.drawAnyAsync({ entity: [curveMock1], options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbCurves);
            
            const res2 = await draw.drawAnyAsync({ entity: [curveMock2], options, group: res });
            expect(res.name).toEqual(res2.name);
        });

        it("should draw curves with multiple colors", () => {
            const curveMock1 = {
                tessellate: () => [[0, 0, 0], [1, 1, 1]],
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const curveMock2 = {
                tessellate: () => [[2, 2, 2], [3, 3, 3]],
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const curveMock3 = {
                tessellate: () => [[4, 4, 4], [5, 5, 5]],
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                colours: ["#ff0000", "#00ff00", "#0000ff"],
            };
            const res = draw.drawAny({ entity: [curveMock1, curveMock2, curveMock3], options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbCurves);
        });
    });

    describe("Draw verb surfaces (multiple)", () => {

        it("should draw multiple verb surfaces via drawAny", () => {
            const surfaceMock1 = createSurfaceMock();
            const surfaceMock2 = createSurfaceMock2();
            const surfaceMock3 = createSurfaceMock();
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                colours: "#ff0000",
            };
            const res = draw.drawAny({ entity: [surfaceMock1, surfaceMock2, surfaceMock3], options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbSurfaces);
            expect(res.name).toContain("colouredSurfaces");
        });

        it("should update multiple verb surfaces when group is provided", async () => {
            const surfaceMock1 = createSurfaceMock();
            const surfaceMock2 = createSurfaceMock2();
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const res = await draw.drawAnyAsync({ entity: [surfaceMock1], options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbSurfaces);
            
            const res2 = await draw.drawAnyAsync({ entity: [surfaceMock2], options, group: res });
            expect(res.name).toEqual(res2.name);
        });

        it("should draw surfaces with multiple colors", () => {
            const surfaceMock1 = createSurfaceMock();
            const surfaceMock2 = createSurfaceMock2();
            const surfaceMock3 = createSurfaceMock();
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                colours: ["#ff0000", "#00ff00", "#0000ff"],
            };
            const res = draw.drawAny({ entity: [surfaceMock1, surfaceMock2, surfaceMock3], options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbSurfaces);
            expect(res.children.length).toBe(3);
        });
    });

    describe("Draw tags", () => {
        it("should call tag.drawTag for a single tag entity", () => {
            const mockGroup = new Group();
            mockGroup.userData = { type: Inputs.Draw.drawingTypes.tag, options: {} };
            const drawTagSpy = vi.spyOn(tag, "drawTag").mockImplementation(inputs => inputs.tag);
            
            const tagEntity: Inputs.Tag.TagDto = {
                text: "Test Tag",
                position: [1, 2, 3],
                colour: "#ff0000",
                size: 1,
                adaptDepth: false,
            };
            const res = draw.drawAny({ entity: tagEntity });
            expect(drawTagSpy).toHaveBeenCalledTimes(1);
            expect(drawTagSpy).toHaveBeenCalledWith(expect.objectContaining({
                tag: tagEntity,
            }));
            expect(res.userData!["type"]).toBe(Inputs.Draw.drawingTypes.tag);
            drawTagSpy.mockRestore();
        });

        it("should call tag.drawTag with custom options", () => {
            const mockGroup = new Group();
            mockGroup.userData = { type: Inputs.Draw.drawingTypes.tag, options: {} };
            const drawTagSpy = vi.spyOn(tag, "drawTag").mockImplementation(inputs => inputs.tag);
            
            const tagEntity: Inputs.Tag.TagDto = {
                text: "Hello World",
                position: [0, 0, 0],
                colour: "#00ff00",
                size: 2,
                adaptDepth: false,
            };
            const options = { updatable: true } as Inputs.Draw.DrawOptions;
            const res = draw.drawAny({ entity: tagEntity, options });
            expect(drawTagSpy).toHaveBeenCalledWith(expect.objectContaining({
                tag: tagEntity,
                updatable: true,
            }));
            expect(res.userData!["type"]).toBe(Inputs.Draw.drawingTypes.tag);
            drawTagSpy.mockRestore();
        });

        it("should call tag.drawTag when updating a tag with group", () => {
            const mockGroup = new Group();
            mockGroup.userData = { type: Inputs.Draw.drawingTypes.tag, options: { updatable: true } };
            const drawTagSpy = vi.spyOn(tag, "drawTag").mockImplementation(inputs => inputs.tag);
            
            const tagEntity: Inputs.Tag.TagDto = {
                text: "Updated Tag",
                position: [1, 1, 1],
                colour: "#00ff00",
                size: 2,
                adaptDepth: false,
            };
            draw.drawAny({ entity: tagEntity, group: mockGroup });
            expect(drawTagSpy).toHaveBeenCalled();
            drawTagSpy.mockRestore();
        });

        it("should call tag.drawTags for multiple tag entities", () => {
            const mockGroup = new Group();
            mockGroup.userData = { type: Inputs.Draw.drawingTypes.tags, options: {} };
            const drawTagsSpy = vi.spyOn(tag, "drawTags").mockImplementation(inputs => inputs.tags);
            
            const tagsEntity: Inputs.Tag.TagDto[] = [
                { text: "Tag 1", position: [0, 0, 0], colour: "#ff0000", size: 1, adaptDepth: false },
                { text: "Tag 2", position: [1, 1, 1], colour: "#00ff00", size: 1, adaptDepth: false },
                { text: "Tag 3", position: [2, 2, 2], colour: "#0000ff", size: 1, adaptDepth: false },
            ];
            const res = draw.drawAny({ entity: tagsEntity });
            expect(drawTagsSpy).toHaveBeenCalledTimes(1);
            expect(drawTagsSpy).toHaveBeenCalledWith(expect.objectContaining({
                tags: tagsEntity,
            }));
            expect(res.userData!["type"]).toBe(Inputs.Draw.drawingTypes.tags);
            drawTagsSpy.mockRestore();
        });

        it("should call tag.drawTags when updating multiple tags with group", () => {
            const mockGroup = new Group();
            mockGroup.userData = { type: Inputs.Draw.drawingTypes.tags, options: { updatable: true } };
            const drawTagsSpy = vi.spyOn(tag, "drawTags").mockImplementation(inputs => inputs.tags);
            
            const tagsEntity: Inputs.Tag.TagDto[] = [
                { text: "Tag C", position: [2, 2, 2], colour: "#0000ff", size: 2, adaptDepth: false },
                { text: "Tag D", position: [3, 3, 3], colour: "#ffff00", size: 2, adaptDepth: false },
            ];
            draw.drawAny({ entity: tagsEntity, group: mockGroup });
            expect(drawTagsSpy).toHaveBeenCalled();
            drawTagsSpy.mockRestore();
        });

        it("should call tag.drawTags with custom options", () => {
            const mockGroup = new Group();
            mockGroup.userData = { type: Inputs.Draw.drawingTypes.tags, options: {} };
            const drawTagsSpy = vi.spyOn(tag, "drawTags").mockImplementation(inputs => inputs.tags);
            
            const tagsEntity: Inputs.Tag.TagDto[] = [
                { text: "Custom Tag", position: [5, 5, 5], colour: "#ffffff", size: 3, adaptDepth: false },
            ];
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: false,
            };
            const res = draw.drawAny({ entity: tagsEntity, options });
            expect(drawTagsSpy).toHaveBeenCalledWith(expect.objectContaining({
                tags: tagsEntity,
            }));
            expect(res.userData!["type"]).toBe(Inputs.Draw.drawingTypes.tags);
            drawTagsSpy.mockRestore();
        });
    });

    describe("UpdateAny through group userData", () => {

        it("should update polylines when group has polylines type", () => {
            const polylines1 = [{ points: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[] }];
            const polylines2 = [{ points: [[2, 2, 2], [3, 2, 2]] as Inputs.Base.Point3[] }];
            const options = { ...new Inputs.Draw.DrawBasicGeometryOptions(), updatable: true };
            
            const res = draw.drawAny({ entity: polylines1, options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.polylines);
            
            const res2 = draw.drawAny({ entity: polylines2, group: res });
            expect(res.name).toEqual(res2.name);
        });

        it("should update lines when group has lines type", () => {
            const lines1: Inputs.Base.Line3[] = [{ start: [0, 0, 0], end: [1, 1, 1] }];
            const lines2: Inputs.Base.Line3[] = [{ start: [5, 5, 5], end: [6, 6, 6] }];
            const options = { ...new Inputs.Draw.DrawBasicGeometryOptions(), updatable: true };
            
            const res = draw.drawAny({ entity: lines1, options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.lines);
            
            const res2 = draw.drawAny({ entity: lines2, group: res });
            expect(res.name).toEqual(res2.name);
        });

        it("should update verb curves when group has verbCurves type", () => {
            const curveMock1 = {
                tessellate: () => [[0, 0, 0], [1, 1, 1]],
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const curveMock2 = {
                tessellate: () => [[5, 5, 5], [6, 6, 6]],
                _data: { controlPoints: [], knots: 3, degree: 3 },
            };
            const options = { ...new Inputs.Draw.DrawBasicGeometryOptions(), updatable: true };
            
            const res = draw.drawAny({ entity: [curveMock1], options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbCurves);
            
            const res2 = draw.drawAny({ entity: [curveMock2], group: res });
            expect(res.name).toEqual(res2.name);
        });

        it("should update verb surfaces when group has verbSurfaces type", () => {
            const surfaceMock1 = createSurfaceMock();
            const surfaceMock2 = createSurfaceMock2();
            const options = { ...new Inputs.Draw.DrawBasicGeometryOptions(), updatable: true };
            
            const res = draw.drawAny({ entity: [surfaceMock1], options });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.verbSurfaces);
            
            const res2 = draw.drawAny({ entity: [surfaceMock2], group: res });
            expect(res.name).toEqual(res2.name);
        });

        it("should update tag when group has tag type via spy", () => {
            const mockGroup = new Group();
            mockGroup.userData = { type: Inputs.Draw.drawingTypes.tag, options: { updatable: true } };
            const drawTagSpy = vi.spyOn(tag, "drawTag").mockImplementation(inputs => inputs.tag);
            
            const tag2: Inputs.Tag.TagDto = { text: "Tag 2", position: [1, 1, 1], colour: "#00ff00", size: 2, adaptDepth: false };
            
            const res = draw.drawAny({ entity: tag2, group: mockGroup });
            expect(drawTagSpy).toHaveBeenCalled();
            expect(res.userData!["type"]).toBe(Inputs.Draw.drawingTypes.tag);
            drawTagSpy.mockRestore();
        });

        it("should update tags when group has tags type via spy", () => {
            const mockGroup = new Group();
            mockGroup.userData = { type: Inputs.Draw.drawingTypes.tags, options: { updatable: true } };
            const drawTagsSpy = vi.spyOn(tag, "drawTags").mockImplementation(inputs => inputs.tags);
            
            const tags2: Inputs.Tag.TagDto[] = [{ text: "Tag B", position: [1, 1, 1], colour: "#00ff00", size: 2, adaptDepth: false }];
            
            const res = draw.drawAny({ entity: tags2, group: mockGroup });
            expect(drawTagsSpy).toHaveBeenCalled();
            expect(res.userData!["type"]).toBe(Inputs.Draw.drawingTypes.tags);
            drawTagsSpy.mockRestore();
        });

        it("should return undefined when group userData type is unknown", () => {
            const mockGroup = partialMock<THREE.Group>({
                userData: { type: "unknownType" },
            });
            const res = draw.drawAny({ entity: [1, 2, 3], group: mockGroup });
            expect(res).toBeUndefined();
        });
    });

    describe("createTexture", () => {
        const textureFor = (adjust: (inputs: Inputs.Draw.GenericTextureDto) => void = () => undefined): THREE.Texture => {
            const inputs = new Inputs.Draw.GenericTextureDto();
            inputs.url = "test.png";
            adjust(inputs);
            return draw.createTexture(inputs);
        };

        it("should name the texture as it was asked to", () => {
            expect(textureFor((inputs) => { inputs.name = "bricks"; }).name).toBe("bricks");
        });

        it("should scale the texture by the numbers it was given", () => {
            // Act
            const texture = textureFor((inputs) => { inputs.uScale = 2; inputs.vScale = 3; });

            // Assert
            expect([texture.repeat.x, texture.repeat.y]).toEqual([2, 3]);
        });

        it("should offset the texture by the numbers it was given", () => {
            // Act
            const texture = textureFor((inputs) => { inputs.uOffset = 0.25; inputs.vOffset = 0.5; });

            // Assert
            expect([texture.offset.x, texture.offset.y]).toEqual([0.25, 0.5]);
        });

        it("should turn the texture by the angle it was given", () => {
            expect(textureFor((inputs) => { inputs.wAng = 1.5; }).rotation).toBe(1.5);
        });

        it("should flip the texture unless it was asked to invert it", () => {
            expect(textureFor((inputs) => { inputs.invertY = false; }).flipY).toBe(true);
            expect(textureFor((inputs) => { inputs.invertY = true; }).flipY).toBe(false);
        });

        it("should let the texture repeat across the surface", () => {
            // Act
            const texture = textureFor();

            // Assert
            expect([texture.wrapS, texture.wrapT]).toEqual([THREE.RepeatWrapping, THREE.RepeatWrapping]);
        });

        it("should sample nearest when asked for the sharpest reading", () => {
            // Act
            const texture = textureFor((inputs) => { inputs.samplingMode = Inputs.Draw.samplingModeEnum.nearest; });

            // Assert
            expect([texture.minFilter, texture.magFilter]).toEqual([THREE.NearestFilter, THREE.NearestFilter]);
        });

        it("should sample bilinear when asked to smooth within one level", () => {
            // Act
            const texture = textureFor((inputs) => { inputs.samplingMode = Inputs.Draw.samplingModeEnum.bilinear; });

            // Assert
            expect([texture.minFilter, texture.magFilter]).toEqual([THREE.LinearFilter, THREE.LinearFilter]);
        });

        it("should sample trilinear when asked to smooth between levels as well", () => {
            // Act
            const texture = textureFor((inputs) => { inputs.samplingMode = Inputs.Draw.samplingModeEnum.trilinear; });

            // Assert
            expect([texture.minFilter, texture.magFilter]).toEqual([THREE.LinearMipmapLinearFilter, THREE.LinearFilter]);
        });
    });

    describe("createPBRMaterial", () => {
        it("should create PBR material with default properties", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericPBRMaterialDto();

            // Act
            const result = draw.createPBRMaterial(inputs);

            // Assert
            expect(result).toBeDefined();
            expect(result.name).toBe(inputs.name);
            expect(result.metalness).toBe(0.5);
            expect(result.roughness).toBe(0.5);
        });

        it("should create PBR material with custom properties", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericPBRMaterialDto();
            inputs.name = "CustomMaterial";
            inputs.baseColor = "#ff0000";
            inputs.metallic = 0.8;
            inputs.roughness = 0.3;
            inputs.alpha = 0.7;
            inputs.emissiveColor = "#00ff00";
            inputs.emissiveIntensity = 2;
            inputs.doubleSided = true;
            inputs.wireframe = true;

            // Act
            const result = draw.createPBRMaterial(inputs);

            // Assert
            expect(result).toBeDefined();
            expect(result.name).toBe("CustomMaterial");
            expect(result.metalness).toBe(0.8);
            expect(result.roughness).toBe(0.3);
            expect(result.opacity).toBe(0.7);
            expect(result.emissiveIntensity).toBe(2);
            expect(result.wireframe).toBe(true);
        });

        it("should apply alpha modes correctly", () => {
            const opaqueInputs = new Inputs.Draw.GenericPBRMaterialDto();
            opaqueInputs.alphaMode = Inputs.Draw.alphaModeEnum.opaque;
            const opaqueMat = draw.createPBRMaterial(opaqueInputs);
            expect(opaqueMat.transparent).toBe(false);
            expect(opaqueMat.alphaTest).toBe(0);

            const maskInputs = new Inputs.Draw.GenericPBRMaterialDto();
            maskInputs.alphaMode = Inputs.Draw.alphaModeEnum.mask;
            maskInputs.alphaCutoff = 0.5;
            const maskMat = draw.createPBRMaterial(maskInputs);
            expect(maskMat.transparent).toBe(false);
            expect(maskMat.alphaTest).toBe(0.5);

            const blendInputs = new Inputs.Draw.GenericPBRMaterialDto();
            blendInputs.alphaMode = Inputs.Draw.alphaModeEnum.blend;
            const blendMat = draw.createPBRMaterial(blendInputs);
            expect(blendMat.transparent).toBe(true);
            expect(blendMat.alphaTest).toBe(0);
        });

        it("should apply textures when provided", () => {
            // Arrange
            const mockTexture = partialMock<THREE.Texture>({});
            const inputs = new Inputs.Draw.GenericPBRMaterialDto();
            inputs.baseColorTexture = mockTexture;
            inputs.metallicRoughnessTexture = mockTexture;
            inputs.normalTexture = mockTexture;
            inputs.emissiveTexture = mockTexture;
            inputs.occlusionTexture = mockTexture;

            // Act
            const result = draw.createPBRMaterial(inputs);

            // Assert
            expect(result.map).toBe(mockTexture);
            expect(result.metalnessMap).toBe(mockTexture);
            expect(result.roughnessMap).toBe(mockTexture);
            expect(result.normalMap).toBe(mockTexture);
            expect(result.emissiveMap).toBe(mockTexture);
            expect(result.aoMap).toBe(mockTexture);
        });

        it("should apply polygon offset for z-offset", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericPBRMaterialDto();
            inputs.zOffset = 1;
            inputs.zOffsetUnits = 2;

            // Act
            const result = draw.createPBRMaterial(inputs);

            // Assert
            expect(result.polygonOffset).toBe(true);
            expect(result.polygonOffsetFactor).toBe(1);
            expect(result.polygonOffsetUnits).toBe(2);
        });
    });


    describe("Draw decomposed meshes", () => {
        const asMesh = (entity: unknown): Inputs.OCCT.DecomposedMeshDto => entity as Inputs.OCCT.DecomposedMeshDto;
        const asMeshes = (entity: unknown): Inputs.OCCT.DecomposedMeshDto[] => entity as Inputs.OCCT.DecomposedMeshDto[];

        it("should draw a decomposed mesh handed in directly", async () => {
            // Arrange
            const options = new Inputs.Draw.DrawOcctShapeOptions();

            // Act
            const res = await draw.drawAnyAsync({ entity: asMesh(mockOCCTBoxDecomposedMesh()), options });

            // Assert
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.occt);
            expect(res.children.length).toBe(3);
        });

        it("should draw a list of decomposed meshes into one group", async () => {
            // Arrange
            const options = new Inputs.Draw.DrawOcctShapeOptions();

            // Act
            const res = await draw.drawAnyAsync({
                entity: asMeshes([mockOCCTBoxDecomposedMesh(), mockOCCTBoxDecomposedMesh()]),
                options,
            });

            // Assert
            expect(res.name).toBe("decomposedMeshesContainer");
            expect(res.children).toHaveLength(2);
        });

        it("should add the group of decomposed meshes to the scene the first one landed in", async () => {
            // Arrange
            const options = new Inputs.Draw.DrawOcctShapeOptions();

            // Act
            const res = await draw.drawAnyAsync({
                entity: asMeshes([mockOCCTBoxDecomposedMesh()]),
                options,
            });

            // Assert
            expect(res.parent).not.toBeNull();
        });
    });

    describe("createPBRMaterial that does not take the light", () => {
        it("should emit its own colour rather than reflect any", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericPBRMaterialDto();
            inputs.baseColor = "#ff0000";
            inputs.unlit = true;

            // Act
            const material = draw.createPBRMaterial(inputs);

            // Assert
            expect(material.emissive.getHexString()).toBe("ff0000");
            expect(material.emissiveIntensity).toBe(1);
            expect(material.color.getHexString()).toBe("000000");
        });
    });

    describe("a JSCAD path survives being drawn again through its own handle", () => {

        const movedSquare: Inputs.JSCAD.JSCADPath2 = {
            points: [[0, 0], [1, 0], [1, 1], [0, 1]],
            isClosed: true,
            transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 3, 0, 1],
        };

        const drawnAt = [[2, 3, 0], [3, 3, 0], [3, 4, 0], [2, 4, 0], [2, 3, 0]];

        it("should stamp the path kind rather than the polyline kind it is drawn through", () => {
            const res = draw.drawAny({ entity: movedSquare });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.jscadPath);
        });

        it("should draw the path where its transforms put it", () => {
            const spy = vi.spyOn(draw.drawHelper, "drawPolylineClose");
            draw.drawAny({ entity: movedSquare });
            expect(spy.mock.calls[0]![0].polyline.points).toEqual(drawnAt);
            spy.mockRestore();
        });

        it("should draw the same points again when handed back its own handle", () => {
            const res = draw.drawAny({ entity: movedSquare, options: { ...new Inputs.Draw.DrawBasicGeometryOptions(), updatable: true } });
            const spy = vi.spyOn(draw.drawHelper, "drawPolylineClose");
            draw.drawAny({ entity: movedSquare, group: res });
            expect(spy.mock.calls[0]![0].polyline.points).toEqual(drawnAt);
            spy.mockRestore();
        });
    });

    describe("the async table asks its own check again, instead of asserting the entity it was handed", () => {

        const wouldOtherwiseDrawAPoint: Inputs.Base.Point3 = [0, 0, 0];
        const wouldOtherwiseDrawPoints: Inputs.Base.Point3[] = [[0, 0, 0], [1, 1, 1]];

        it("should consult the check twice and draw nothing at all when the second answer disagrees", async () => {
            // Arrange
            const detect = vi.spyOn(draw, "detectJscadMesh");
            detect.mockReturnValueOnce(true).mockReturnValue(false);

            // Act
            const res = await draw.drawAnyAsync({ entity: wouldOtherwiseDrawAPoint });

            // Assert
            expect(detect.mock.calls.length).toBeGreaterThan(1);
            expect(res).toBeUndefined();
            detect.mockRestore();
        });

        it("should do the same for the list entry, which carries the same guard", async () => {
            // Arrange
            const detect = vi.spyOn(draw, "detectJscadMeshes");
            detect.mockReturnValueOnce(true).mockReturnValue(false);

            // Act
            const res = await draw.drawAnyAsync({ entity: wouldOtherwiseDrawPoints });

            // Assert
            expect(detect.mock.calls.length).toBeGreaterThan(1);
            expect(res).toBeUndefined();
            detect.mockRestore();
        });
    });

    describe("the draw input carries only what it was handed", () => {

        it("should leave the scene handle unset when it is not passed", () => {
            // Act
            const inputs = new Inputs.Draw.DrawAny<Group>([0, 0, 0]);

            // Assert
            expect(inputs.entity).toStrictEqual([0, 0, 0]);
            expect(inputs.group).toBeUndefined();
        });

        it("should keep every option the shape dto is handed, down to the last of the twenty six", () => {
            // Act
            const everyOne = new Inputs.Draw.DrawOcctShapeOptions(
                0.5, 0.6, "#111111", undefined, "#222222", 3, true, true, true, "#333333", 2, 0.01,
                true, 0.2, "#444444", true, 0.3, "#555555", true, "#666666", 0.7, 4, 25, true, true, true);

            // Assert
            expect(everyOne.keepMeshData).toBe(true);
            expect(everyOne.allowQualityDecrease).toBe(true);
            expect(everyOne.forceFaceDeflection).toBe(true);
        });

        it("should keep a scene handle it is passed", () => {
            // Arrange
            const handle = new Group();

            // Act
            const inputs = new Inputs.Draw.DrawAny<Group>([0, 0, 0], new Inputs.Draw.DrawBasicGeometryOptions(), handle);

            // Assert
            expect(inputs.group).toBe(handle);
        });
    });

    describe("a list of JSCAD paths draws as a list of polylines", () => {

        const movedSquare: Inputs.JSCAD.JSCADPath2 = {
            points: [[0, 0], [1, 0], [1, 1], [0, 1]],
            isClosed: true,
            transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 3, 0, 1],
        };

        const openCorner: Inputs.JSCAD.JSCADPath2 = {
            points: [[0, 0], [1, 0], [1, 1]],
            isClosed: false,
            transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -4, 0, 0, 1],
        };

        const drawnAt = [[[2, 3, 0], [3, 3, 0], [3, 4, 0], [2, 4, 0], [2, 3, 0]], [[-4, 0, 0], [-3, 0, 0], [-3, 1, 0]]];

        it("should stamp the plural kind, not the one a single path gets", () => {
            const res = draw.drawAny({ entity: [movedSquare, openCorner] });
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.jscadPaths);
        });

        it("should draw each path where its own transforms put it, closing only the closed one", () => {
            const spy = vi.spyOn(draw.drawHelper, "drawPolylinesWithColours");
            draw.drawAny({ entity: [movedSquare, openCorner] });
            expect(spy.mock.calls[0]![0].polylines.map((polyline) => polyline.points)).toEqual(drawnAt);
            spy.mockRestore();
        });

        it("should draw the same points again when handed back its own handle", () => {
            const res = draw.drawAny({ entity: [movedSquare, openCorner], options: { ...new Inputs.Draw.DrawBasicGeometryOptions(), updatable: true } });
            const spy = vi.spyOn(draw.drawHelper, "drawPolylinesWithColours");
            draw.drawAny({ entity: [movedSquare, openCorner], group: res });
            expect(spy.mock.calls[0]![0].polylines.map((polyline) => polyline.points)).toEqual(drawnAt);
            spy.mockRestore();
        });
    });

    describe("the options a shape is drawn with", () => {
        it("should mesh an OCCT shape at the default precision when the options hand it undefined", async () => {
            // Arrange
            const callWorker = vi.fn().mockResolvedValue(mockOCCTBoxMeshBuffers());
            occtWorkerManager.genericCallToWorkerPromise = callWorker;

            // Act
            await draw.drawAnyAsync({ entity: { type: "occ-shape", hash: 12314455 }, options: { precision: undefined, faceColour: "#00ff00" } });

            // Assert
            expect(callWorker).toHaveBeenCalledWith("shapeToMeshBuffers", expect.objectContaining({ precision: 0.01, faceColour: "#00ff00" }));
        });

        it("should draw the manifold it is given even when the options it is redrawn with name another", async () => {
            // Arrange
            const callWorker = vi.fn().mockResolvedValue({
                vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
                triVerts: new Uint32Array([0, 1, 2])
            });
            manifoldWorkerManager.genericCallToWorkerPromise = callWorker;
            const group = new Group();
            group.userData["options"] = { manifoldOrCrossSection: manifoldShape(1), faceColour: "#00ff00" };

            // Act
            await draw.drawAnyAsync({ entity: manifoldShape(2), group });

            // Assert
            expect(callWorker).toHaveBeenCalledWith("decomposeManifoldOrCrossSection", expect.objectContaining({ manifoldOrCrossSection: manifoldShape(2) }));
        });
    });

    describe("what the draw layer leaves to the helpers' own defaults", () => {
        it("should draw the OCCT shape it is given even when the options it is redrawn with name another", async () => {
            // Arrange
            const callWorker = vi.fn().mockResolvedValue(mockOCCTBoxMeshBuffers());
            occtWorkerManager.genericCallToWorkerPromise = callWorker;
            const previous: Inputs.OCCT.TopoDSShapePointer = { type: "occ-shape", hash: 1 };
            const current: Inputs.OCCT.TopoDSShapePointer = { type: "occ-shape", hash: 2 };
            const group = new Group();
            group.userData["options"] = { shape: previous, faceColour: "#00ff00" };

            // Act
            await draw.drawAnyAsync({ entity: current, group });

            // Assert
            expect(callWorker).toHaveBeenCalledWith("shapeToMeshBuffers", expect.objectContaining({ shape: current, faceColour: "#00ff00" }));
        });

        it("should draw a point whose options leave out the size as a sphere of the point default 0.1", async () => {
            // Act
            const res = await draw.drawAnyAsync({ entity: [1, 2, 3], options: { colours: "#ff0000" } });

            // Assert
            const sphere = res.children[0] as InstancedMesh;
            expect((sphere.geometry as THREE.SphereGeometry).parameters.radius).toBe(0.05);
        });

        it("should leave a polyline's width to the line DTO rather than the point diameter when its options leave the size out", async () => {
            // Arrange
            const spy = vi.spyOn(draw.drawHelper, "drawPolylineClose");

            // Act
            await draw.drawAnyAsync({ entity: { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] }, options: { colours: "#ff0000" } });

            // Assert
            const handed = spy.mock.calls[0]![0];
            expect(handed.colours).toBe("#ff0000");
            expect(handed.size).toBeUndefined();
            spy.mockRestore();
        });

        it("should leave a verb curve's width to the curve DTO rather than the point diameter when its options leave the size out", async () => {
            // Arrange
            const spy = vi.spyOn(draw.drawHelper, "drawCurve");

            // Act
            await draw.drawAnyAsync({ entity: verbCurve([[0, 0, 0], [1, 0, 0], [1, 1, 0]]), options: { colours: "#ff0000" } });

            // Assert
            const handed = spy.mock.calls[0]![0];
            expect(handed.colours).toBe("#ff0000");
            expect(handed.size).toBeUndefined();
            spy.mockRestore();
        });

        it("should leave verb curves' width to the curves DTO rather than the point diameter when their options leave the size out", async () => {
            // Arrange
            const spy = vi.spyOn(draw.drawHelper, "drawCurves");

            // Act
            await draw.drawAnyAsync({ entity: [verbCurve([[0, 0, 0], [1, 0, 0]]), verbCurve([[0, 1, 0], [1, 1, 0]])], options: { colours: "#ff0000" } });

            // Assert
            const handed = spy.mock.calls[0]![0];
            expect(handed.colours).toBe("#ff0000");
            expect(handed.size).toBeUndefined();
            spy.mockRestore();
        });
    });

    describe("the entity a draw call is handed wins over what its options carry", () => {
        afterEach(() => {
            vi.restoreAllMocks();
        });

        it("should draw a point at the entity, not at a point its options carry", () => {
            // Arrange
            const drawPoint = vi.spyOn(draw.drawHelper, "drawPoint");
            const options = { colours: "#ff0000", point: [9, 9, 9] };

            // Act
            draw.drawAny({ entity: [1, 2, 3], options });

            // Assert
            expect(drawPoint).toHaveBeenCalledWith(expect.objectContaining({ point: [1, 2, 3], colours: "#ff0000" }));
        });

        it("should redraw a point into the group it is handed, not the one its stored options name", () => {
            // Arrange
            const drawPoint = vi.spyOn(draw.drawHelper, "drawPoint").mockReturnValue(new Group());
            const current = new Group();
            current.userData = { type: Inputs.Draw.drawingTypes.point, options: { colours: "#00ff00", point: [9, 9, 9], pointMesh: new Group() } };

            // Act
            draw.drawAny({ entity: [1, 2, 3], group: current });

            // Assert
            expect(drawPoint).toHaveBeenCalledWith(expect.objectContaining({ point: [1, 2, 3], pointMesh: current, colours: "#00ff00" }));
        });

        it("should draw points at the entity, not at points their options carry", () => {
            // Arrange
            const drawPoints = vi.spyOn(draw.drawHelper, "drawPoints");
            const options = { colours: "#ff0000", points: [[9, 9, 9]] };

            // Act
            draw.drawAny({ entity: [[1, 2, 3], [4, 5, 6], [7, 8, 9]], options });

            // Assert
            expect(drawPoints).toHaveBeenCalledWith(expect.objectContaining({ points: [[1, 2, 3], [4, 5, 6], [7, 8, 9]] }));
        });

        it("should draw a line through the entity, not through polylines its options carry", () => {
            // Arrange
            const drawPolylinesWithColours = vi.spyOn(draw.drawHelper, "drawPolylinesWithColours");
            const options = { colours: "#ff0000", polylines: [{ points: [[9, 9, 9], [8, 8, 8]] }] };

            // Act
            draw.drawAny({ entity: { start: [0, 0, 0], end: [1, 0, 0] }, options });

            // Assert
            expect(drawPolylinesWithColours).toHaveBeenCalledWith(expect.objectContaining({ polylines: [{ points: [[0, 0, 0], [1, 0, 0]] }] }));
        });

        it("should draw a polyline through the entity, not through a polyline its options carry", () => {
            // Arrange
            const drawPolylineClose = vi.spyOn(draw.drawHelper, "drawPolylineClose");
            const entity: Inputs.Base.Polyline3 = { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] };
            const options = { colours: "#ff0000", polyline: { points: [[9, 9, 9], [8, 8, 8]] } };

            // Act
            draw.drawAny({ entity, options });

            // Assert
            expect(drawPolylineClose).toHaveBeenCalledWith(expect.objectContaining({ polyline: entity }));
        });

        it("should draw the JSCAD mesh it is handed, not a mesh its options carry", async () => {
            // Arrange
            const drawSolidOrPolygonMesh = vi.spyOn(draw.drawHelper, "drawSolidOrPolygonMesh").mockResolvedValue(new Group());
            const entity = jscadSolid();
            const options = { colours: "#ff0000", mesh: jscadSolid([1, 0, 0]) };

            // Act
            await draw.drawAnyAsync({ entity, options });

            // Assert
            expect(drawSolidOrPolygonMesh).toHaveBeenCalledWith(expect.objectContaining({ mesh: entity }));
        });

        it("should draw the verb curve it is handed, not a curve its options carry", () => {
            // Arrange
            const drawCurve = vi.spyOn(draw.drawHelper, "drawCurve");
            const entity = verbCurve([[0, 0, 0], [1, 0, 0]]);
            const options = { colours: "#ff0000", curve: verbCurve([[9, 9, 9], [8, 8, 8]]) };

            // Act
            draw.drawAny({ entity, options });

            // Assert
            expect(drawCurve).toHaveBeenCalledWith(expect.objectContaining({ curve: entity }));
        });

        it("should draw the verb surface it is handed, not a surface its options carry", () => {
            // Arrange
            const drawSurface = vi.spyOn(draw.drawHelper, "drawSurface");
            const entity = createSurfaceMock();
            const options = { colours: "#ff0000", surface: createSurfaceMock2() };

            // Act
            draw.drawAny({ entity, options });

            // Assert
            expect(drawSurface).toHaveBeenCalledWith(expect.objectContaining({ surface: entity }));
        });

        it("should draw the tag it is handed, not a tag its options carry", () => {
            // Arrange
            const drawTag = vi.spyOn(tag, "drawTag").mockImplementation(inputs => inputs.tag);
            const entity: Inputs.Tag.TagDto = { text: "current", position: [0, 0, 0], colour: "#ffffff", size: 1, adaptDepth: false };
            const options = { colours: "#ff0000", tag: { text: "stale", position: [9, 9, 9] } };

            // Act
            draw.drawAny({ entity, options });

            // Assert
            expect(drawTag).toHaveBeenCalledWith(expect.objectContaining({ tag: entity }));
        });
    });

    describe("Draw frame tests", () => {
        const world: Inputs.Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };
        const raised: Inputs.Base.Frame = { origin: [0, 0, 5], normal: [0, 0, 1], direction: [1, 0, 0] };

        it("should draw a frame as one set of segments: its three axes and the grid in its plane", () => {
            // Act
            const res = draw.drawAny({ entity: world });

            // Assert
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.frame);
            expect(res.children).toHaveLength(1);
            const segments = res.children[0]! as LineSegments2;
            expect(segments.geometry.attributes["instanceStart"]!.count).toBe(13);
            expect(flatOf(segments.geometry.attributes["instanceStart"]!).slice(0, 18)).toEqual([0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1]);
        });

        it("should draw a whole list of frames as one set of segments", () => {
            // Act
            const res = draw.drawAny({ entity: [world, raised] });

            // Assert
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.frames);
            expect(res.children).toHaveLength(1);
            const segments = res.children[0]! as LineSegments2;
            expect(segments.geometry.attributes["instanceStart"]!.count).toBe(26);
            expect(flatOf(segments.geometry.attributes["instanceStart"]!).slice(78, 84)).toEqual([0, 0, 5, 1, 0, 5]);
        });

        it("should draw only the axes, as long as asked, when the plane is left out", () => {
            // Act
            const res = draw.drawAny({ entity: world, options: draw.optionsFrame({ size: 2, drawPlane: false }) });

            // Assert
            const segments = res.children[0]! as LineSegments2;
            expect(segments.geometry.attributes["instanceStart"]!.count).toBe(3);
            expect(flatOf(segments.geometry.attributes["instanceStart"]!).slice(0, 6)).toEqual([0, 0, 0, 2, 0, 0]);
        });

        it("should redraw frames in place when they are updatable", () => {
            // Arrange
            const options = draw.optionsFrame({ updatable: true });
            const res = draw.drawAny({ entity: [world], options });

            // Act
            const res2 = draw.drawAny({ entity: [raised], options, group: res });

            // Assert
            expect(res2).toBe(res);
            expect(res.children).toHaveLength(1);
            const segments = res2.children[0]! as LineSegments2;
            expect(flatOf(segments.geometry.attributes["instanceStart"]!).slice(0, 6)).toEqual([0, 0, 5, 1, 0, 5]);
        });

        const segmentsOf = (drawn: THREE.Group): LineSegments2 => drawn.children[0]! as LineSegments2;
        const segmentColor = (drawn: THREE.Group, segment: number): number[] => flatOf(segmentsOf(drawn).geometry.attributes["instanceColorStart"]!).slice(segment * 6, segment * 6 + 3);
        const expectColor = (received: number[], hex: string): void => {
            const color = new THREE.Color(hex);
            [color.r, color.g, color.b].forEach((value, i) => expect(received[i]).toBeCloseTo(value, 6));
        };
        const flat: Inputs.Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 0], direction: [1, 0, 0] };

        it("should color the axes red, green and blue and the grid gray, at the frame's line width", () => {
            // Act
            const res = draw.drawAny({ entity: world, options: draw.optionsFrame({ lineWidth: 6 }) });

            // Assert
            expectColor(segmentColor(res, 0), "#ff0000");
            expectColor(segmentColor(res, 1), "#00ff00");
            expectColor(segmentColor(res, 2), "#0000ff");
            expectColor(segmentColor(res, 3), "#808080");
            expectColor(segmentColor(res, 12), "#808080");
            expect(segmentsOf(res).material.linewidth).toBe(2);
        });

        it.each([
            { first: world, second: [world, raised], segments: 26, type: Inputs.Draw.drawingTypes.frames },
            { first: [world, raised], second: raised, segments: 13, type: Inputs.Draw.drawingTypes.frame },
        ])("should redraw with a $type, reading whether it is one frame or a list from the entity", ({ first, second, segments, type }) => {
            // Arrange
            const options = draw.optionsFrame({ updatable: true });
            const res = draw.drawAny({ entity: first, options });

            // Act
            const res2 = draw.drawAny({ entity: second, options, group: res });

            // Assert
            expect(res2).toBe(res);
            expect(res2.children).toHaveLength(1);
            expect(segmentsOf(res2).geometry.attributes["instanceStart"]!.count).toBe(segments);
            expect(res2.userData["type"]).toBe(type);
        });

        it("should redraw updatable frames in place when their count changes, with the new colors", () => {
            // Arrange
            const res = draw.drawAny({ entity: [world], options: draw.optionsFrame({ updatable: true }) });

            // Act
            const res2 = draw.drawAny({ entity: [world, raised, world], options: draw.optionsFrame({ updatable: true, colorX: "#ffff00" }), group: res });

            // Assert
            expect(res2).toBe(res);
            expect(res2.children).toHaveLength(1);
            expect(segmentsOf(res2).geometry.attributes["instanceStart"]!.count).toBe(39);
            expectColor(segmentColor(res2, 0), "#ffff00");
            expectColor(segmentColor(res2, 13), "#ffff00");
            expectColor(segmentColor(res2, 14), "#00ff00");
        });

        it("should draw nothing for frames that cannot be squared", () => {
            // Act
            const res = draw.drawAny({ entity: [flat, flat] });

            // Assert
            expect(res).toBeUndefined();
        });

        it("should take an updatable drawing out of the scene when it is redrawn with frames that cannot be squared", () => {
            // Arrange
            const options = draw.optionsFrame({ updatable: true });
            const res = draw.drawAny({ entity: world, options });
            const scene = res.parent;

            // Act
            const res2 = draw.drawAny({ entity: flat, options, group: res });

            // Assert
            expect(scene).not.toBeNull();
            expect(res2).toBeUndefined();
            expect(res.parent).toBeNull();
            expect(scene!.children).not.toContain(res);
        });

        it("should draw a frame through drawAnyAsync as drawAny does", async () => {
            // Act
            const res = await draw.drawAnyAsync({ entity: world });

            // Assert
            expect(res.userData["type"]).toBe(Inputs.Draw.drawingTypes.frame);
            expect(segmentsOf(res).geometry.attributes["instanceStart"]!.count).toBe(13);
        });

        it("should keep what the frame options are given and fill the rest from the defaults", () => {
            // Act
            const result = draw.optionsFrame({ colorPlane: "#ffffff" });

            // Assert
            expect(result).toEqual({ ...new Inputs.Draw.DrawFrameOptions(), colorPlane: "#ffffff" });
        });
    });
});
