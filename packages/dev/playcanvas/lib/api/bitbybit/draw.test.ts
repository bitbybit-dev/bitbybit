import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
/* eslint-disable @typescript-eslint/no-explicit-any */

vi.mock("playcanvas", async () => {
    const { createPlayCanvasMock } = await vi.importActual<typeof import("../__mocks__/playcanvas.mock")>("../__mocks__/playcanvas.mock");
    return await createPlayCanvasMock();
});

import { Tag } from "@bitbybit-dev/core";
import { JSCADText } from "@bitbybit-dev/jscad-worker";
import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { Context } from "../context";
import { DrawHelper } from "../draw-helper";
import { Draw } from "./draw";
import { JSCADWorkerManager } from "@bitbybit-dev/jscad-worker";
import { OCCTWorkerManager } from "@bitbybit-dev/occt-worker/lib";
import * as Inputs from "../inputs";

type DrawnEntity = Inputs.Draw.BitByBitEntity & { bitbybitMeta: Inputs.Draw.BitByBitMeta };
const IDENTITY_TRANSFORM: Inputs.JSCAD.JSCADMat4 = [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
];
const jscadSolid = (): Inputs.JSCAD.JSCADGeom3 => ({ polygons: [], transforms: IDENTITY_TRANSFORM });
const verbCurve = (points: Inputs.Base.Point3[]) => ({ _data: { controlPoints: [], knots: [], degree: 1 }, tessellate: () => points });
import { ManifoldWorkerManager } from "@bitbybit-dev/manifold-worker";

import * as pc from "playcanvas";
import { testLook } from "../__mocks__/test-helpers";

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
        context.scene = new pc.Entity("root");

        const mockGraphicsDevice = {
            createVertexBufferImpl: vi.fn(),
            createIndexBufferImpl: vi.fn(),
            createTextureImpl: vi.fn(function () {
                return {
                    id: Math.random(),
                    propertyChanged: vi.fn(),
                    destroy: vi.fn()
                };
            }),
            setVertexBuffer: vi.fn(),
            setIndexBuffer: vi.fn(),
            draw: vi.fn(),
            vram: {
                vb: 0,
                ib: 0,
                tex: 0,
                totalUsed: 0
            },
            buffers: [],
            indexBuffers: [],
            _textureRegistry: []
        };

        const mockApp: unknown = {
            graphicsDevice: mockGraphicsDevice,
            systems: {
                render: {
                    defaultMaterial: new pc.StandardMaterial()
                }
            }
        };
        context.app = mockApp as pc.Application;

        tag = new Tag(context);
        draw = new Draw(drawHelper, context, tag, testLook());
    });

    describe("Draw point and points tests", () => {

        it("should draw a point via draw any async without options", async () => {
            const res = await draw.drawAnyAsync({ entity: [1, -2, 3] }) as DrawnEntity;
            expect(res.name).toContain("pointMesh");
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.point);

            expect(res).toBeInstanceOf(pc.Entity);
            expect(res.children.length).toBe(1);
            expect(res.children[0]).toBeDefined();
        });

        it("should draw a point via draw any without options", () => {
            const res = draw.drawAny({ entity: [-1, 2, -3] }) as DrawnEntity;
            expect(res.name).toContain("pointMesh");
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.point);
            expect(res.children.length).toBe(1);
            expect(res.children[0]).toBeDefined();
        });

        it("should draw a point via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
            };
            const res = draw.drawAny({ entity: [-1, 2, -3], options }) as DrawnEntity;

            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.point);

            expect(res.name).toContain("pointMesh");
            expect(res.children.length).toBe(1);
            expect(res.children[0]).toBeDefined();
        });

        it("should update the same point via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true
            };
            const res = draw.drawAny({ entity: [-1, 2, -3], options }) as DrawnEntity;
            const res2 = draw.drawAny({ entity: [2, 5, 5], options, group: res }) as DrawnEntity;

            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.point);
            expect(res2.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.point);

            expect(res2.name).toContain("pointMesh");
            expect(res2.name).toEqual(res.name);
            expect(res2.children.length).toBe(1);
            expect(res2.children[0]).toBeDefined();
        });

        it("should update the same point via draw any with options that have colors in array", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: ["#0000ff"],
                updatable: true
            };
            const res = draw.drawAny({ entity: [-1, 2, -3], options }) as DrawnEntity;
            const res2 = draw.drawAny({ entity: [2, 5, 5], options, group: res }) as DrawnEntity;

            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.point);
            expect(res2.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.point);

            expect(res2.name).toContain("pointMesh");
            expect(res2.name).toEqual(res.name);
            expect(res2.children.length).toBe(1);
            expect(res2.children[0]).toBeDefined();
            res2.children.forEach((child, index) => {
                expect(child.name).toEqual(res.children[index]!.name);
            });
        });

        it("should draw a points via draw any async without options", async () => {
            const res = await draw.drawAnyAsync({ entity: [[1, -2, 3], [2, 3, 4], [-3, 2, -1]] }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.points);
            expect(res.children.length).toBe(1);
            expect(res.name).toContain("pointsMesh");
            expect(res.children[0]).toBeDefined();
        });

        it("should update points via draw any async without options", async () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: ["#0000ff"],
                updatable: true
            };
            const res = await draw.drawAnyAsync({ entity: [[1, -2, 3], [2, 3, 4], [-3, 2, -1]], options }) as DrawnEntity;
            const res2 = await draw.drawAnyAsync({ entity: [[-1, 2, -3], [2.2, 3.5, -3], [3, -2, 1.5]], options, group: res }) as DrawnEntity;

            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.points);
            expect(res2.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.points);

            expect(res2.children.length).toBeGreaterThan(0);
            expect(res.name).toContain("pointsMesh");

            expect(res2.name).toContain("pointsMesh");
            expect(res2.children[0]).toBeDefined();
        });

        it("should create new points if two lists that should update are not of equal length", async () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: ["#0000ff"],
                updatable: true
            };
            const res = await draw.drawAnyAsync({ entity: [[1, -2, 3], [2, 3, 4], [-3, 2, -1]], options }) as DrawnEntity;
            const res2 = await draw.drawAnyAsync({ entity: [[-1, 2, -3], [2.2, 3.5, -3], [3, -2, 1.5], [4, -4, 1.5]], options, group: res }) as DrawnEntity;

            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.points);
            expect(res2.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.points);

            expect(res.name).toContain("pointsMesh");
            expect(res.name).not.toEqual(res2.name);
            expect(res2.children.length).toBeGreaterThan(0);
            expect(res2.children[0]).toBeDefined();
        });

        it("should create detailed points if there are fewer then 1000 points in the list", async () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 3,
                colours: ["#0000ff"]
            };
            const res = await draw.drawAnyAsync({ entity: [[1, -2, 3], [2, 3, 4], [-3, 2, -1]], options }) as DrawnEntity;
            const mesh = res.children[0];
            expect(mesh).toBeDefined();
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
            const res = await draw.drawAnyAsync({ entity: points, options }) as DrawnEntity;
            const mesh = res.children[0];
            expect(mesh).toBeDefined();
        });

        it("should create coloured points", async () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 3,
                colours: ["#0000ff", "#ff0000", "#00ff00"]
            };
            const res = await draw.drawAnyAsync({ entity: [[1, -2, 3], [2, 3, 4], [-3, 2, -1]], options }) as DrawnEntity;
            expect(res.children[0]).toBeDefined();
            expect(res.children[1]).toBeDefined();
            expect(res.children[2]).toBeDefined();
        });

        it("should create all points of the same colour if lengths of positions and colours do not match", async () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 3,
                colours: ["#0000ff", "#ff0000"]
            };
            const res = await draw.drawAnyAsync({ entity: [[1, -2, 3], [2, 3, 4], [-3, 2, -1]], options }) as DrawnEntity;

            expect(res.children.length).toBeGreaterThan(0);
            expect(res.children[0]).toBeDefined();
        });
    });

    describe("Draw line tests", () => {

        it("should draw a line via draw any async without options", async () => {
            const res = await draw.drawAnyAsync({ entity: { start: [1, -2, 3], end: [0, -3, 0] } }) as DrawnEntity;
            expect(res.name).toContain("polylines");
            expect(res.children.length).toBe(1);
            expect(res.children[0]).toBeDefined();
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.line);
        });

        it("should draw a line via draw any without options", () => {
            const res = draw.drawAny({ entity: { start: [1, -3, 3], end: [0, -3, 4] } }) as DrawnEntity;
            expect(res.name).toContain("polylines");
            expect(res.children.length).toBe(1);
            expect(res.children[0]).toBeDefined();
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.line);
        });

        it("should draw a line via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
            };
            const res = draw.drawAny({ entity: { start: [1, -3, 3], end: [0, -3, 4] }, options }) as DrawnEntity;

            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.line);

            const ptMesh = res.children[0];
            expect(res.name).toContain("polylines");
            expect(ptMesh).toBeDefined();
        });

        it("should draw lines via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
            };

            const res = draw.drawAny({ entity: [{ start: [1, -3, 3], end: [0, -3, 4] }, { start: [1, 3, 3], end: [0, 3, -4] }], options }) as DrawnEntity;

            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.lines);

            const ptMesh = res.children[0];
            expect(res.name).toContain("polylines");
            expect(ptMesh).toBeDefined();
        });

        it("should update lines via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
            };
            const res = draw.drawAny({ entity: [{ start: [1, -3, 3], end: [0, -3, 4] }, { start: [1, 3, 3], end: [0, 3, -4] }], options }) as DrawnEntity;
            const res2 = draw.drawAny({ entity: [{ start: [3, -4, 4], end: [1, -4, 5] }, { start: [2, 4, 4], end: [1, 4, -5] }], options, group: res }) as DrawnEntity;

            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.lines);
            expect(res2.name).toEqual(res.name);
            const ptMesh = res.children[0];
            expect(ptMesh).toBeDefined();
            expect(res.name).toContain("polylines");
        });

        it("should update a line via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
            };
            const res = draw.drawAny({ entity: { start: [1, -3, 3], end: [0, -3, 4] }, options }) as DrawnEntity;
            const res2 = draw.drawAny({ entity: { start: [1, 3, -33], end: [0, -33, 4] }, options, group: res }) as DrawnEntity;

            expect(res2.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.line);
            expect(res.name).toEqual(res2.name);

            const lineSegments2 = res2.children[0]!;
            expect(lineSegments2).toBeDefined();
            expect(lineSegments2.name).toBeDefined();
        });

        it("should create a polyline via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff00ff",
                updatable: false,
            };
            const res = draw.drawAny({ entity: { points: [[1, -3, 3], [0, -3, 4], [3, 4, 5]] }, options }) as DrawnEntity;

            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.polyline);
            const lineSegments1 = res.children[0]!;
            expect(lineSegments1).toBeDefined();
            expect(lineSegments1.name).toBeDefined();
        });

        it("should update a polyline via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff00ff",
                updatable: true,
            };
            const res = draw.drawAny({ entity: { points: [[1, -3, 3], [0, -3, 4], [3, 4, 5]] }, options }) as DrawnEntity;
            const res2 = draw.drawAny({ entity: { points: [[2, -4, 4], [1, -4, 3], [4, 5, 6]] }, options, group: res }) as DrawnEntity;

            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.polyline);
            expect(res.name).toEqual(res2.name);
            const lineSegments1 = res.children[0]!;
            expect(lineSegments1).toBeDefined();
            expect(lineSegments1.name).toBeDefined();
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
            }) as DrawnEntity;

            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.polylines);

            const lineSegments1 = res.children[0]!;
            expect(lineSegments1).toBeDefined();
            expect(lineSegments1.name).toBeDefined();
        });

        it("should update a polyline via draw any with options", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
            };
            const res = draw.drawAny({ entity: [{ points: [[1, -3, 3], [0, -3, 4], [3, 4, 5]] }, { points: [[3, -3, 3], [4, -4, 5], [4, 6, 5]] }], options }) as DrawnEntity;
            const res2 = draw.drawAny({ entity: [{ points: [[2, -4, 5], [1, -2, 3], [4, 6, 7]] }, { points: [[9, -4, 2], [3, -3, 5], [6, 4, 3]] }], options, group: res }) as DrawnEntity;

            expect(res2.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.polylines);
            expect(res.name).toEqual(res2.name);

            const lineSegments1 = res.children[0]!;
            const lineSegments2 = res2.children[0]!;

            expect(lineSegments1.name).toEqual(lineSegments2.name);
        });

        it("should update a polyline via draw any with options if at least one polyline has more points", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
            };
            const res = draw.drawAny({ entity: [{ points: [[1, -3, 3], [0, -3, 4], [3, 4, 5]] }, { points: [[3, -3, 3], [4, -4, 5], [4, 6, 5]] }], options }) as DrawnEntity;
            const firstLines = res.children[0]!;
            const scene = res.parent!;
            const groupsBefore = scene.children.length;
            const res2 = draw.drawAny({ entity: [{ points: [[2, -4, 5], [1, -2, 3], [4, 6, 7], [3, 4, 6]] }, { points: [[9, -4, 2], [3, -3, 5], [6, 4, 3]] }], options, group: res }) as DrawnEntity;

            expect(res2.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.polylines);
            expect(res2).toBe(res);
            expect(res2.children).toHaveLength(1);
            expect(res2.children[0]!.name).not.toEqual(firstLines.name);
            expect(firstLines.parent).toBeNull();
            expect(scene.children).toHaveLength(groupsBefore);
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
            const res = await draw.drawAnyAsync({ entity: curveMock, options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbCurve);
            expect(res).toBeDefined();
            expect(res.name).toContain("polyline");
            expect(res.children.length).toBe(1);
            const lineSegments = res.children[0];
            expect(lineSegments).toBeDefined();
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
            const res = await draw.drawAnyAsync({ entity: [curveMock1, curveMock2], options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbCurves);
            expect(res).toBeDefined();
            expect(res.name).toContain("polyline");
            const lineSegments = res.children[0];
            expect(lineSegments).toBeDefined();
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
            const res = await draw.drawAnyAsync({ entity: [curveMock1, curveMock2], options }) as DrawnEntity;
            const res2 = await draw.drawAnyAsync({ entity: [curveMock2, curveMock1], options, group: res }) as DrawnEntity;

            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbCurves);
            expect(res).toBeDefined();
            expect(res.name).toContain("polyline");
            expect(res.name).toEqual(res2.name);
            const lineSegments = res.children[0];
            expect(lineSegments).toBeDefined();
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
            const res = await draw.drawAnyAsync({ entity: curveMock1, options }) as DrawnEntity;
            const res2 = await draw.drawAnyAsync({ entity: curveMock2, options, group: res }) as DrawnEntity;

            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbCurve);
            expect(res).toBeDefined();
            expect(res.name).toContain("polyline");
            expect(res.name).toEqual(res2.name);
            const lineSegments1 = res.children[0]!;
            const lineSegments2 = res2.children[0]!;
            expect(lineSegments1).toBeDefined();
            expect(lineSegments2).toBeDefined();
            expect(lineSegments1.name).toBeDefined();
            expect(lineSegments2.name).toBeDefined();
        });

        it("should draw verb surface", async () => {
            const surfaceMock = createSurfaceMock();
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
                drawTwoSided: false,
            };
            const res = await draw.drawAnyAsync({ entity: surfaceMock, options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbSurface);
            expect(res).toBeDefined();
            expect(res.name).toContain("surface");
            expect(res.children.length).toBe(1);
            const faceMesh = res.children[0];
            expect(faceMesh).toBeDefined();
        });

        it("should draw verb surface and hide it", async () => {
            const surfaceMock = createSurfaceMock();
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
                hidden: true,
                drawTwoSided: false,
            };
            const res = await draw.drawAnyAsync({ entity: surfaceMock, options }) as DrawnEntity;
            expect(res.enabled).toBe(false);
        });

        it("should create new verb surface mesh in the older group when updating as that is not meant for real time updates", async () => {
            const surfaceMock1 = createSurfaceMock();
            const surfaceMock2 = createSurfaceMock2();
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                size: 4,
                colours: "#ff0000",
                updatable: true,
                drawTwoSided: false,
            };
            const res = await draw.drawAnyAsync({ entity: surfaceMock1, options }) as DrawnEntity;
            const res2 = await draw.drawAnyAsync({ entity: surfaceMock2, options, group: res }) as DrawnEntity;

            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbSurface);
            expect(res).toBeDefined();
            expect(res.name).toContain("surface");
            expect(res.children.length).toBe(1);
            expect(res2.name).toEqual(res.name);
            const faceMesh = res.children[0];
            expect(faceMesh).toBeDefined();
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
                drawTwoSided: false,
            };
            const res = await draw.drawAnyAsync({ entity: [surfaceMock1, surfaceMock2], options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbSurfaces);
            expect(res).toBeDefined();
            expect(res.name).toContain("colouredSurfaces");
            expect(res.children.length).toBe(2);

            const faceMesh1 = res.children[0]!.children[0];
            expect(faceMesh1).toBeDefined();

            const faceMesh2 = res.children[1]!.children[0];
            expect(faceMesh2).toBeDefined();
        });
    });

    describe("Draw OCCT geometry tests", () => {

        it("should draw a cube mesh with default options", async () => {
            const options = new Inputs.Draw.DrawOcctShapeOptions();
            options.drawTwoSided = false;
            occtWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue(mockOCCTBoxDecomposedMesh());

            const res = await draw.drawAnyAsync({ entity: { type: "occ-shape", hash: 12314455 }, options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.occt);
            expect(res).toBeDefined();
            expect(res.name).toContain("brepMesh");
            expect(res.children.length).toBe(2);
        });

        it("should draw a cube mesh with custom material", async () => {
            const options = new Inputs.Draw.DrawOcctShapeOptions();
            options.drawTwoSided = false;
            const customMaterial = new pc.StandardMaterial();
            customMaterial.diffuse.set(1, 0, 1);
            options.faceMaterial = customMaterial;

            occtWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue(mockOCCTBoxDecomposedMesh());

            const res = await draw.drawAnyAsync({ entity: { type: "occ-shape", hash: 12314455 }, options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.occt);
            expect(res).toBeDefined();
            expect(res.name).toContain("brepMesh");
            expect(res.children.length).toBe(2);
            const face = res.children[0]!.children[0];
            expect(face).toBeDefined();
        });

        it("should draw a cube mesh with specific options", async () => {
            const options = new Inputs.Draw.DrawOcctShapeOptions();
            options.drawVertices = true;
            options.drawEdgeIndexes = true;
            options.drawFaceIndexes = true;
            occtWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue(mockOCCTBoxDecomposedMesh());
            vi.spyOn(solidText, "createVectorText").mockResolvedValue([[[0.5, 0.3], [0.5, 0.3], [0.5, 0.3], [0.5, 0.3]]]);
            vector.add = vi.fn().mockReturnValue([[[1, 2, 3], [1, 2, 3]], [[1, 2, 3], [1, 2, 3]]]);
            const res = await draw.drawAnyAsync({ entity: { type: "occ-shape", hash: 12314455 }, options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.occt);
            expect(res).toBeDefined();
            expect(res.name).toContain("brepMesh");
        });

        it("should draw multiple cubes mesh with default options", async () => {
            const options = new Inputs.Draw.DrawOcctShapeOptions();
            occtWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue([mockOCCTBoxDecomposedMesh(), mockOCCTBoxDecomposedMesh()]);

            const res = await draw.drawAnyAsync({ entity: [{ type: "occ-shape", hash: 12314455 }, { type: "occ-shape", hash: 12314455 }], options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.occtShapes);
            expect(res).toBeDefined();
            expect(res.name).toContain("shapesMeshContainer");
            expect(res.children.length).toBe(2);
        });

        it("should draw multiple cubes with custom material with default options", async () => {
            const options = new Inputs.Draw.DrawOcctShapeOptions();
            const customMaterial = new pc.StandardMaterial();
            customMaterial.diffuse.set(1, 0, 1);
            options.faceMaterial = customMaterial;
            occtWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue([mockOCCTBoxDecomposedMesh(), mockOCCTBoxDecomposedMesh()]);

            const res = await draw.drawAnyAsync({ entity: [{ type: "occ-shape", hash: 12314455 }, { type: "occ-shape", hash: 12314455 }], options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.occtShapes);
            expect(res).toBeDefined();
            expect(res.name).toContain("shapesMeshContainer");
            expect(res.children.length).toBe(2);
            const face = res.children[0]!.children[0]!.children[0];
            expect(face).toBeDefined();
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
            const setColors = vi.spyOn(pc.Mesh.prototype, "setColors");

            // Act
            await draw.drawAnyAsync({ entity: [analyzed(0, 0), analyzed(10, 10)], options: { drawTwoSided: false } });

            // Assert
            expect(setColors.mock.calls.map(([colors]) => Array.from(colors))).toEqual([[0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1], [1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]]);
            setColors.mockRestore();
        });
    });

    describe("Draw JSCAD meshes", () => {

        it("should draw a JSCAD mesh with default options", async () => {
            const options = new Inputs.Draw.DrawBasicGeometryOptions();
            options.drawTwoSided = false;
            jscadWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue(mockJSCADBoxDecomposedMesh());
            const res = await draw.drawAnyAsync({ entity: { polygons: [] }, options } as any) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.jscadMesh);
            expect(res).toBeDefined();
            expect(res.name).toContain("jscadMesh");
            expect(res.children.length).toBe(1);
        });

        it("should draw a JSCAD mesh with specified color options", async () => {
            const options = new Inputs.Draw.DrawBasicGeometryOptions();
            options.drawTwoSided = false;
            jscadWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue({ ...mockJSCADBoxDecomposedMesh() });
            const res = await draw.drawAnyAsync({ entity: { polygons: [], color: [0, 1, 0] }, options } as any) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.jscadMesh);
            expect(res).toBeDefined();
            expect(res.name).toContain("jscadMesh");
            expect(res.children.length).toBe(1);
            const mesh = res.children[0];
            expect(mesh).toBeDefined();
        });

        it("should draw a JSCAD mesh with specified color options", async () => {
            const options = new Inputs.Draw.DrawBasicGeometryOptions();
            options.colours = "#00ffff";
            options.drawTwoSided = false;
            jscadWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue({ ...mockJSCADBoxDecomposedMesh() });
            const res = await draw.drawAnyAsync({ entity: { polygons: [] }, options } as any) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.jscadMesh);
            expect(res).toBeDefined();
            expect(res.name).toContain("jscadMesh");
            expect(res.children.length).toBe(1);
            const mesh = res.children[0];
            expect(mesh).toBeDefined();
        });

        it("should draw jscad mesh with native color and ignor options color", async () => {
            const options = new Inputs.Draw.DrawBasicGeometryOptions();
            options.colours = "#00ffff";
            options.drawTwoSided = false;
            jscadWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue({ ...mockJSCADBoxDecomposedMesh() });
            const res = await draw.drawAnyAsync({ entity: { polygons: [], color: [0, 0, 1] }, options } as any) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.jscadMesh);
            expect(res).toBeDefined();
            expect(res.name).toContain("jscadMesh");
            expect(res.children.length).toBe(1);
            const mesh = res.children[0];
            expect(mesh).toBeDefined();
        });

        it("should draw multiple JSCAD meshes with default options", async () => {
            const options = new Inputs.Draw.DrawBasicGeometryOptions();
            options.drawTwoSided = false;
            jscadWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue([mockJSCADBoxDecomposedMesh(), mockJSCADBoxDecomposedMesh()]);
            const res = await draw.drawAnyAsync({ entity: [{ polygons: [] }, { polygons: [] }], options } as any) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.jscadMeshes);
            expect(res).toBeDefined();
            expect(res.name).toContain("jscadMesh");
            expect(res.children.length).toBe(2);
        });

        it("should draw multiple JSCAD meshes with custom color", async () => {
            const options = new Inputs.Draw.DrawBasicGeometryOptions();
            options.drawTwoSided = false;
            jscadWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue([mockJSCADBoxDecomposedMesh(), { ...mockJSCADBoxDecomposedMesh(), color: [0, 0, 1] }]);
            const res = await draw.drawAnyAsync({ entity: [{ polygons: [] }, { polygons: [] }], options } as any) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.jscadMeshes);
            expect(res).toBeDefined();
            expect(res.name).toContain("jscadMesh");
            expect(res.children.length).toBe(2);
            const mesh = res.children[1]!.children[0];
            expect(mesh).toBeDefined();

        });
    });

    describe("Draw segment tests", () => {

        it("should draw a segment (2-point array) via draw any", () => {
            const segment: Inputs.Base.Segment3 = [[0, 0, 0], [1, 2, 3]];
            const res = draw.drawAny({ entity: segment }) as DrawnEntity;
            expect(res.name).toContain("polylines");
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.line);
            expect(res.children[0]).toBeDefined();
        });

        it("should draw a segment via draw any async", async () => {
            const segment: Inputs.Base.Segment3 = [[-1, -2, -3], [4, 5, 6]];
            const res = await draw.drawAnyAsync({ entity: segment }) as DrawnEntity;
            expect(res.name).toContain("polylines");
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.line);
        });

        it("should update a segment via draw any", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const segment1: Inputs.Base.Segment3 = [[0, 0, 0], [1, 1, 1]];
            const segment2: Inputs.Base.Segment3 = [[2, 2, 2], [3, 3, 3]];
            const res = draw.drawAny({ entity: segment1, options }) as DrawnEntity;
            const res2 = draw.drawAny({ entity: segment2, options, group: res }) as DrawnEntity;
            expect(res.name).toEqual(res2.name);
        });
    });

    describe("Draw edge cases and undefined handling", () => {

        it("should return undefined for undefined entity via drawAnyAsync", async () => {
            const inputs: unknown = { entity: undefined };
            const res = await draw.drawAnyAsync(inputs as Inputs.Draw.DrawAny<pc.Entity>) as DrawnEntity;
            expect(res).toBeUndefined();
        });

        it("should return undefined for empty array entity via drawAnyAsync", async () => {
            const res = await draw.drawAnyAsync({ entity: [] });
            expect(res).toBeUndefined();
        });

        it("should return undefined for undefined entity via drawAny", () => {
            const res = draw.drawAny({ entity: { unknownType: true } as any }) as DrawnEntity;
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
            const res = draw.drawAny({ entity: [1, 2, 3], options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.point);

            const res2 = draw.drawAny({ entity: [4, 5, 6], options, group: res }) as DrawnEntity;
            expect(res.name).toEqual(res2.name);
            expect(res2.children.length).toBe(1);
            expect(res2.children[0]).toBeDefined();
        });

        it("should update points when group has points type in userData", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const res = draw.drawAny({ entity: [[1, 2, 3], [4, 5, 6]], options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBeDefined();

            const res2 = draw.drawAny({ entity: [[7, 8, 9], [10, 11, 12]], options, group: res }) as DrawnEntity;
            expect(res.name).toEqual(res2.name);
        });

        it("should update line when group has line type in userData", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const res = draw.drawAny({ entity: { start: [0, 0, 0], end: [1, 1, 1] }, options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.line);

            const res2 = draw.drawAny({ entity: { start: [2, 2, 2], end: [3, 3, 3] }, options, group: res }) as DrawnEntity;
            expect(res.name).toEqual(res2.name);
        });

        it("should update polyline when group has polyline type in userData", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const res = draw.drawAny({ entity: { points: [[0, 0, 0], [1, 1, 1], [2, 2, 2]] }, options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.polyline);

            const res2 = draw.drawAny({ entity: { points: [[3, 3, 3], [4, 4, 4], [5, 5, 5]] }, options, group: res }) as DrawnEntity;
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
            const res = draw.drawAny({ entity: curveMock1, options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbCurve);

            const res2 = draw.drawAny({ entity: curveMock2, options, group: res }) as DrawnEntity;
            expect(res.name).toEqual(res2.name);
        });

        it("should update verb surface when group has verbSurface type in userData", () => {
            const surfaceMock1 = createSurfaceMock();
            const surfaceMock2 = createSurfaceMock2();
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const res = draw.drawAny({ entity: surfaceMock1, options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbSurface);

            const res2 = draw.drawAny({ entity: surfaceMock2, options, group: res }) as DrawnEntity;
            expect(res.name).toEqual(res2.name);
        });

        it("should use options from group userData when no options provided", () => {
            const originalOptions = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                colours: "#ff0000",
                size: 5,
                updatable: true,
            };
            const res = draw.drawAny({ entity: [1, 2, 3], options: originalOptions }) as DrawnEntity;

            const res2 = draw.drawAny({ entity: [4, 5, 6], group: res }) as DrawnEntity;
            expect(res.name).toEqual(res2.name);
        });
    });

    describe("Error handling and robustness", () => {

        it("should throw descriptive error when JSCAD worker fails", async () => {
            const mockError = new Error("JSCAD worker timeout");
            jscadWorkerManager.genericCallToWorkerPromise = vi.fn().mockRejectedValue(mockError);

            const inputs = {
                entity: { polygons: [] },
                options: new Inputs.Draw.DrawBasicGeometryOptions()
            };

            await expect(draw.drawAnyAsync(inputs as any))
                .rejects
                .toThrow(/Failed to draw jscadMesh/i);
        });

        it("should throw descriptive error when OCCT worker fails", async () => {
            const mockError = new Error("OCCT wasm module not initialized");
            occtWorkerManager.genericCallToWorkerPromise = vi.fn().mockRejectedValue(mockError);

            const inputs = {
                entity: { type: "occ-shape", hash: 12345 } as Inputs.OCCT.TopoDSShapePointer,
                options: new Inputs.Draw.DrawOcctShapeOptions()
            };

            await expect(draw.drawAnyAsync(inputs))
                .rejects
                .toThrow(/Failed to draw occt/i);
        });

        it("should throw descriptive error when Manifold worker fails", async () => {
            const mockError = new Error("Manifold worker crashed");
            manifoldWorkerManager.genericCallToWorkerPromise = vi.fn().mockRejectedValue(mockError);

            const inputs = {
                entity: { type: "manifold-shape", id: "mf123" },
                options: new Inputs.Manifold.DrawManifoldOrCrossSectionDto({ type: "manifold-shape", id: "mf123" })
            };

            await expect(draw.drawAnyAsync(inputs as any))
                .rejects
                .toThrow();
        });

        it("should handle invalid point coordinates with NaN", () => {
            const invalidCoords: Inputs.Base.Point3 = [NaN, 2, 3];
            const res = draw.drawAny({ entity: invalidCoords }) as DrawnEntity;

            expect(res).toBeUndefined();
        });

        it("should handle Infinity in coordinates", () => {
            const invalidCoords: Inputs.Base.Point3 = [Infinity, 2, 3];
            const res = draw.drawAny({ entity: invalidCoords }) as DrawnEntity;

            expect(res).toBeDefined();
            expect(res.children.length).toBe(1);
            expect(res.children[0]).toBeDefined();
        });

        it("should handle very large coordinate values", () => {
            const largeCoords: Inputs.Base.Point3 = [1e10, 2e10, 3e10];
            const res = draw.drawAny({ entity: largeCoords }) as DrawnEntity;

            expect(res).toBeDefined();
            expect(res.children.length).toBe(1);
            expect(res.children[0]).toBeDefined();
        });

        it("should handle empty polyline gracefully", () => {
            const emptyPolyline = { points: [] };
            const res = draw.drawAny({ entity: emptyPolyline }) as DrawnEntity;

            expect(res).toBeDefined();
        });

        it("should handle single point polyline", () => {
            const singlePointPolyline = { points: [[1, 2, 3]] };
            const res = draw.drawAny({ entity: singlePointPolyline } as any) as DrawnEntity;

            expect(res).toBeDefined();
        });
    });

    describe("Memory management and resource cleanup", () => {

        it("should not create duplicate entities when updating points", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true
            };

            const res1 = draw.drawAny({ entity: [1, 2, 3], options }) as DrawnEntity;
            const initialChildCount = res1.children.length;

            const res2 = draw.drawAny({ entity: [4, 5, 6], options, group: res1 }) as DrawnEntity;

            expect(res2).toBe(res1);
            expect(res2.children.length).toBe(initialChildCount);
        });

        it("should reuse entity when updating lines", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true
            };

            const res1 = draw.drawAny({
                entity: { start: [0, 0, 0], end: [1, 1, 1] },
                options
            }) as DrawnEntity;

            const res2 = draw.drawAny({
                entity: { start: [2, 2, 2], end: [3, 3, 3] },
                options,
                group: res1
            }) as DrawnEntity;

            expect(res2.name).toBe(res1.name);
            expect(res2).toBe(res1);
        });

        it("should handle multiple updates without memory leaks", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true
            };

            let group = draw.drawAny({ entity: [1, 2, 3], options }) as DrawnEntity;

            for (let i = 0; i < 50; i++) {
                group = draw.drawAny({ entity: [i, i, i], options, group }) as DrawnEntity;
            }

            expect(group.children.length).toBeLessThan(5);
        });

        it("should handle rapid updates of polylines", () => {
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true
            };

            let group = draw.drawAny({
                entity: { points: [[0, 0, 0], [1, 1, 1]] },
                options
            }) as DrawnEntity;

            for (let i = 0; i < 20; i++) {
                group = draw.drawAny({
                    entity: { points: [[i, i, i], [i + 1, i + 1, i + 1]] },
                    options,
                    group
                }) as DrawnEntity;
            }

            expect(group).toBeDefined();
            expect(group.children.length).toBeLessThan(10);
        });
    });

    describe("Draw Manifold meshes", () => {

        it("should draw a manifold shape", async () => {
            manifoldWorkerManager.genericCallToWorkerPromise = vi.fn().mockResolvedValue({
                vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
                triVerts: new Uint32Array([0, 1, 2])
            });

            const options = new Inputs.Draw.DrawManifoldOrCrossSectionOptions();
            const res = await draw.drawAnyAsync({ entity: { type: "manifold-shape", id: 123 }, options } as any) as DrawnEntity;
            expect(res).toBeDefined();
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.occt);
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
                    { type: "manifold-shape", id: 123 } as any,
                    { type: "manifold-shape", id: 456 } as any
                ],
                options
            }) as DrawnEntity;
            expect(res).toBeDefined();
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.occt);
        });

        it("should draw a mesh a Manifold worker already sent, without asking the worker again", async () => {
            // Arrange
            const callWorker = vi.fn();
            manifoldWorkerManager.genericCallToWorkerPromise = callWorker;
            const mesh = { numProp: 3, vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: new Uint32Array([0, 1, 2]) };

            // Act
            const res = await draw.drawAnyAsync({ entity: mesh }) as DrawnEntity;

            // Assert
            expect(callWorker).not.toHaveBeenCalled();
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.manifold);
        });

        it("should upload the texture coordinates a Manifold mesh carries after its normals", async () => {
            // Arrange
            const mesh = { numProp: 8, vertProperties: new Float32Array([0, 0, 0, 0, 0, 1, 0.5, 0.25, 1, 0, 0, 0, 0, 1, 1.5, 0.25, 0, 1, 0, 0, 0, 1, 0.5, 1.25]), triVerts: new Uint32Array([0, 1, 2]) };
            const setUvs = vi.spyOn(pc.Mesh.prototype, "setUvs");

            // Act
            await draw.drawAnyAsync({ entity: mesh, options: { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), drawTwoSided: false } });
            const uploaded = setUvs.mock.calls.map(([channel, uvs]) => [channel, ...Array.from(uvs)]);
            setUvs.mockRestore();

            // Assert
            expect(uploaded).toEqual([[0, 0.5, 0.25, 1.5, 0.25, 0.5, 1.25]]);
        });

        it("should draw a list of Manifold meshes into one container", async () => {
            // Arrange
            const mesh = { numProp: 3, vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: new Uint32Array([0, 1, 2]) };
            const options = { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), drawTwoSided: false };

            // Act
            const res = await draw.drawAnyAsync({ entity: [mesh, mesh], options }) as DrawnEntity;

            // Assert
            expect(res.children).toHaveLength(2);
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.manifold);
        });
    });

    describe("Draw indexed meshes", () => {
        it("should draw an indexed mesh as a Manifold mesh is drawn, without asking the worker, tagged as an indexed mesh", async () => {
            // Arrange
            const callWorker = vi.fn();
            manifoldWorkerManager.genericCallToWorkerPromise = callWorker;
            const mesh: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1] };

            // Act
            const res = await draw.drawAnyAsync({ entity: mesh, options: { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), faceColour: "#00ff00" } }) as DrawnEntity;

            // Assert
            expect(callWorker).not.toHaveBeenCalled();
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.indexedMesh);
            expect(res.bitbybitMeta.options).toEqual(expect.objectContaining({ faceColour: "#00ff00" }));
        });

        it("should draw a list of indexed meshes into one container, tagged as indexed meshes", async () => {
            // Arrange
            const mesh: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] };
            const options = { ...new Inputs.Draw.DrawManifoldOrCrossSectionOptions(), drawTwoSided: false };

            // Act
            const res = await draw.drawAnyAsync({ entity: [mesh, mesh], options }) as DrawnEntity;

            // Assert
            expect(res.children).toHaveLength(2);
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.indexedMesh);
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
            const res = draw.drawAny({ entity: polylines, options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.polylines);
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
            const res = draw.drawAny({ entity: polylines, options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.polylines);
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
            const res = await draw.drawAnyAsync({ entity: polylines1, options }) as DrawnEntity;
            const res2 = await draw.drawAnyAsync({ entity: polylines2, options, group: res }) as DrawnEntity;
            expect(res.name).toEqual(res2.name);
            expect(res2.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.polylines);
        });

        it("should return undefined for empty polylines array via drawAnyAsync", async () => {
            const polylines: Inputs.Base.Polyline3[] = [];
            const res = await draw.drawAnyAsync({ entity: polylines }) as DrawnEntity;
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
            const res = draw.drawAny({ entity: lines, options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.lines);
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
            const res = await draw.drawAnyAsync({ entity: segments, options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.lines);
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
            const res = await draw.drawAnyAsync({ entity: lines1, options }) as DrawnEntity;
            const res2 = await draw.drawAnyAsync({ entity: lines2, options, group: res }) as DrawnEntity;
            expect(res.name).toEqual(res2.name);
            expect(res2.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.lines);
        });

        it("should handle mixed line formats in array", async () => {
            const lines: Inputs.Base.Line3[] = [
                { start: [0, 0, 0], end: [1, 0, 0] },
                { start: [1, 0, 0], end: [1, 1, 0] },
                { start: [1, 1, 0], end: [0, 0, 0] }
            ];
            const res = await draw.drawAnyAsync({ entity: lines }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.lines);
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
            const res = draw.drawAny({ entity: [curveMock1, curveMock2, curveMock3], options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbCurves);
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
            const res = await draw.drawAnyAsync({ entity: [curveMock1], options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbCurves);

            const res2 = await draw.drawAnyAsync({ entity: [curveMock2], options, group: res }) as DrawnEntity;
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
            const res = draw.drawAny({ entity: [curveMock1, curveMock2, curveMock3], options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbCurves);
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
            const res = draw.drawAny({ entity: [surfaceMock1, surfaceMock2, surfaceMock3], options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbSurfaces);
            expect(res.name).toContain("colouredSurfaces");
        });

        it("should update multiple verb surfaces when group is provided", async () => {
            const surfaceMock1 = createSurfaceMock();
            const surfaceMock2 = createSurfaceMock2();
            const options = {
                ...new Inputs.Draw.DrawBasicGeometryOptions(),
                updatable: true,
            };
            const res = await draw.drawAnyAsync({ entity: [surfaceMock1], options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbSurfaces);

            const res2 = await draw.drawAnyAsync({ entity: [surfaceMock2], options, group: res }) as DrawnEntity;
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
            const res = draw.drawAny({ entity: [surfaceMock1, surfaceMock2, surfaceMock3], options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbSurfaces);
            expect(res.children.length).toBe(3);
        });
    });

    describe("Draw tags", () => {
        const canvasZoneClass = "bitbybit-canvas-zone";

        const tagNamed = (text: string, position: Inputs.Base.Point3): Inputs.Tag.TagDto => ({
            text, position, colour: "#ff0000", size: 1, adaptDepth: false,
        });

        beforeEach(() => {
            const zone = document.createElement("div");
            zone.className = canvasZoneClass;
            document.body.appendChild(zone);
            draw.context.canvasZoneClass = canvasZoneClass;
            draw.context.tagBag = [];
        });

        afterEach(() => {
            document.querySelectorAll("." + canvasZoneClass).forEach(zone => zone.remove());
        });

        it("should hand back the tag itself, carrying the metadata an update reads", () => {
            // Arrange
            const drawTagSpy = vi.spyOn(tag, "drawTag");
            const tagEntity = tagNamed("Test Tag", [1, 2, 3]);

            // Act
            const res = draw.drawAny({ entity: tagEntity });

            // Assert
            expect(drawTagSpy).toHaveBeenCalledTimes(1);
            expect(drawTagSpy).toHaveBeenCalledWith(expect.objectContaining({ tag: tagEntity }));
            expect(res.text).toBe("Test Tag");
            expect(res.bitbybitMeta?.type).toBe(Inputs.Draw.drawingTypes.tag);
        });

        it("should pass the caller's options through to the tag api", () => {
            // Arrange
            const drawTagSpy = vi.spyOn(tag, "drawTag");
            const tagEntity = tagNamed("Hello World", [0, 0, 0]);
            const options = { ...new Inputs.Draw.DrawBasicGeometryOptions(), updatable: true };

            // Act
            const res = draw.drawAny({ entity: tagEntity, options });

            // Assert
            expect(drawTagSpy).toHaveBeenCalledWith(expect.objectContaining({
                tag: tagEntity,
                updatable: true,
            }));
            expect(res.bitbybitMeta?.type).toBe(Inputs.Draw.drawingTypes.tag);
        });

        it("should register the drawn tag with the context so the renderer can position it", () => {
            // Arrange
            const tagEntity = tagNamed("Registered", [4, 5, 6]);

            // Act
            const res = draw.drawAny({ entity: tagEntity });

            // Assert
            expect(draw.context.tagBag).toStrictEqual([res]);
            expect(res.needsUpdate).toBe(true);
            expect(document.getElementById(res.id!)?.textContent).toBe("Registered");
        });

        it("should hand back every tag of a list, each carrying its own metadata", () => {
            // Arrange
            const drawTagsSpy = vi.spyOn(tag, "drawTags");
            const tagsEntity = [
                tagNamed("Tag 1", [0, 0, 0]),
                tagNamed("Tag 2", [1, 1, 1]),
                tagNamed("Tag 3", [2, 2, 2]),
            ];

            // Act
            const res = draw.drawAny({ entity: tagsEntity }) as Inputs.Draw.DrawnTag[];

            // Assert
            expect(drawTagsSpy).toHaveBeenCalledTimes(1);
            expect(drawTagsSpy).toHaveBeenCalledWith(expect.objectContaining({ tags: tagsEntity }));
            expect(res.map(drawn => drawn.text)).toStrictEqual(["Tag 1", "Tag 2", "Tag 3"]);
            expect(res.map(drawn => drawn.bitbybitMeta?.type))
                .toStrictEqual(Array(3).fill(Inputs.Draw.drawingTypes.tags));
        });

        it("should pass the caller's options through to the tag list api", () => {
            // Arrange
            const drawTagsSpy = vi.spyOn(tag, "drawTags");
            const tagsEntity = [tagNamed("Custom Tag", [5, 5, 5])];
            const options = { ...new Inputs.Draw.DrawBasicGeometryOptions(), updatable: false };

            // Act
            const res = draw.drawAny({ entity: tagsEntity, options }) as Inputs.Draw.DrawnTag[];

            // Assert
            expect(drawTagsSpy).toHaveBeenCalledWith(expect.objectContaining({ tags: tagsEntity }));
            expect(res[0]!.bitbybitMeta?.type).toBe(Inputs.Draw.drawingTypes.tags);
        });

        it("should redraw a tag that is passed back in, rather than refusing it", () => {
            // Arrange
            const first = draw.drawAny({ entity: tagNamed("First", [0, 0, 0]) });
            const drawnTag: unknown = first;
            const group = drawnTag as pc.Entity;

            // Act
            const res = draw.drawAny({ entity: tagNamed("Second", [1, 1, 1]), group });

            // Assert
            expect(res.text).toBe("Second");
            expect(res.bitbybitMeta?.type).toBe(Inputs.Draw.drawingTypes.tag);
        });

        it("should hand the tags already on screen to the tag api as the ones to update, and a first draw none", () => {
            // Arrange
            const tagsEntity = [tagNamed("Tag 1", [0, 0, 0]), tagNamed("Tag 2", [1, 1, 1])];
            const alreadyOnScreen: unknown = draw.drawAny({ entity: tagsEntity });
            const group = alreadyOnScreen as pc.Entity;
            const realDrawTags = Tag.prototype.drawTags.bind(tag);
            const readAsTheCallIsMade: (Inputs.Tag.TagDto[] | undefined)[] = [];
            vi.spyOn(tag, "drawTags").mockImplementation((inputs) => {
                readAsTheCallIsMade.push(inputs.tagsVariable);
                return realDrawTags(inputs);
            });

            // Act
            draw.drawAny({ entity: tagsEntity, group });
            draw.drawAny({ entity: [tagNamed("Tag 3", [2, 2, 2])] });

            // Assert
            expect(readAsTheCallIsMade[0]).toBe(alreadyOnScreen);
            expect(readAsTheCallIsMade[1]).toBeUndefined();
            vi.restoreAllMocks();
        });
    });

    describe("UpdateAny through group userData", () => {

        it("should update polylines when group has polylines type", () => {
            const polylines1 = [{ points: [[0, 0, 0], [1, 0, 0]] as Inputs.Base.Point3[] }];
            const polylines2 = [{ points: [[2, 2, 2], [3, 2, 2]] as Inputs.Base.Point3[] }];
            const options = { ...new Inputs.Draw.DrawBasicGeometryOptions(), updatable: true };

            const res = draw.drawAny({ entity: polylines1, options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.polylines);

            const res2 = draw.drawAny({ entity: polylines2, group: res }) as DrawnEntity;
            expect(res.name).toEqual(res2.name);
        });

        it("should update lines when group has lines type", () => {
            const lines1: Inputs.Base.Line3[] = [{ start: [0, 0, 0], end: [1, 1, 1] }];
            const lines2: Inputs.Base.Line3[] = [{ start: [5, 5, 5], end: [6, 6, 6] }];
            const options = { ...new Inputs.Draw.DrawBasicGeometryOptions(), updatable: true };

            const res = draw.drawAny({ entity: lines1, options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.lines);

            const res2 = draw.drawAny({ entity: lines2, group: res }) as DrawnEntity;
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

            const res = draw.drawAny({ entity: [curveMock1], options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbCurves);

            const res2 = draw.drawAny({ entity: [curveMock2], group: res }) as DrawnEntity;
            expect(res.name).toEqual(res2.name);
        });

        it("should update verb surfaces when group has verbSurfaces type", () => {
            const surfaceMock1 = createSurfaceMock();
            const surfaceMock2 = createSurfaceMock2();
            const options = { ...new Inputs.Draw.DrawBasicGeometryOptions(), updatable: true };

            const res = draw.drawAny({ entity: [surfaceMock1], options }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.verbSurfaces);

            const res2 = draw.drawAny({ entity: [surfaceMock2], group: res }) as DrawnEntity;
            expect(res.name).toEqual(res2.name);
        });

        it("should update tag when group has tag type via spy", () => {
            const mockGroup = new pc.Entity();
            (mockGroup as any).bitbybitMeta = { type: Inputs.Draw.drawingTypes.tag, options: { updatable: true } };
            const tag2: Inputs.Tag.TagDto = { text: "Tag 2", position: [1, 1, 1], colour: "#00ff00", size: 2, adaptDepth: false };
            const drawTagSpy = vi.spyOn(tag, "drawTag").mockReturnValue(tag2);

            const res = draw.drawAny({ entity: tag2, group: mockGroup });
            expect(drawTagSpy).toHaveBeenCalled();
            expect(res.bitbybitMeta?.type).toBe(Inputs.Draw.drawingTypes.tag);
            drawTagSpy.mockRestore();
        });

        it("should update tags when group has tags type via spy", () => {
            // Arrange
            const mockGroup = new pc.Entity();
            (mockGroup as any).bitbybitMeta = { type: Inputs.Draw.drawingTypes.tags, options: { updatable: true } };
            const drawn: Inputs.Tag.TagDto[] = [{ text: "Tag B", position: [1, 1, 1], colour: "#00ff00", size: 2, adaptDepth: false }];
            const drawTagsSpy = vi.spyOn(tag, "drawTags").mockReturnValue(drawn);

            // Act
            const res = draw.drawAny({ entity: drawn, group: mockGroup }) as Inputs.Draw.DrawnTag[];

            // Assert
            expect(drawTagsSpy).toHaveBeenCalled();
            expect(res[0]!.bitbybitMeta?.type).toBe(Inputs.Draw.drawingTypes.tags);
            drawTagsSpy.mockRestore();
        });

        it("should return undefined when group bitbybitMeta type is unknown", () => {
            const mockGroup = {
                bitbybitMeta: { type: "unknownType" },
            };
            const res = draw.drawAny({ entity: [1, 2, 3], group: mockGroup as any }) as DrawnEntity;
            expect(res).toBeUndefined();
        });
    });

    describe("Type guard validation", () => {
        const options = {
            ...new Inputs.Draw.DrawBasicGeometryOptions(),
            updatable: true
        };

        it("should correctly identify pc.Entity instances", () => {
            const result = draw.drawAny({ entity: [1, 2, 3], options }) as DrawnEntity;

            expect(result).toBeInstanceOf(pc.Entity);
            expect(result.name).toBeDefined();
        });

        it("should correctly identify BitByBit entities with metadata", () => {
            const entity = draw.drawAny({ entity: [1, 2, 3], options }) as DrawnEntity;

            expect(entity.bitbybitMeta).toBeDefined();
            expect(entity.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.point);
        });

        it("should correctly identify Tag DTO", () => {
            const tagDto: Inputs.Tag.TagDto = {
                text: "Test Tag",
                position: [1, 2, 3],
                size: 12,
                colour: "#ff0000"
            } as any;

            expect(tagDto.text).toBe("Test Tag");
            expect(tagDto.position).toEqual([1, 2, 3]);
        });

        it("should correctly differentiate between point and point array", () => {
            const singlePoint = draw.drawAny({ entity: [1, 2, 3], options }) as DrawnEntity;
            const multiplePoints = draw.drawAny({
                entity: [[1, 2, 3], [4, 5, 6]],
                options
            }) as DrawnEntity;

            expect(singlePoint.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.point);
            expect(multiplePoints.bitbybitMeta).toBeDefined();
            expect(multiplePoints.bitbybitMeta.type).toBeDefined();
        });

        it("should correctly identify polyline DTO", () => {
            const polylineDto = { points: [[0, 0, 0], [1, 1, 1], [2, 2, 2]] } as Inputs.Base.Polyline3;
            const result = draw.drawAny({ entity: polylineDto, options }) as DrawnEntity;

            expect(result.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.polyline);
        });

        it("should correctly identify polylines DTO array", () => {
            const polylinesDto = [
                { points: [[0, 0, 0], [1, 1, 1]] },
                { points: [[2, 2, 2], [3, 3, 3]] }
            ] as Inputs.Base.Polyline3[];
            const result = draw.drawAny({ entity: polylinesDto, options }) as DrawnEntity;

            expect(result.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.polylines);
            expect(result.children.length).toBeGreaterThan(0);
        });

        it("should handle undefined and null gracefully", async () => {
            const undefinedEntityInputs: unknown = { entity: undefined };
            const nullEntityInputs: unknown = { entity: null };
            const resultUndefined = await draw.drawAnyAsync(undefinedEntityInputs as Inputs.Draw.DrawAny<pc.Entity>) as DrawnEntity;
            const resultNull = await draw.drawAnyAsync(nullEntityInputs as Inputs.Draw.DrawAny<pc.Entity>) as DrawnEntity;

            expect(resultUndefined).toBeUndefined();
            expect(resultNull).toBeUndefined();
        });

        it("should correctly identify entity group for updates", () => {
            const initial = draw.drawAny({ entity: [1, 2, 3], options }) as DrawnEntity;
            const updated = draw.drawAny({ entity: [4, 5, 6], options, group: initial }) as DrawnEntity;

            expect(initial.name).toEqual(updated.name);
            expect(updated.bitbybitMeta).toBeDefined();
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
            expect(result).toBeInstanceOf(pc.StandardMaterial);
            expect(result.name).toBe(inputs.name);
            expect(result.metalness).toBe(0.5);
            expect(result.gloss).toBe(0.5);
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

            // Act
            const result = draw.createPBRMaterial(inputs);

            // Assert
            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(pc.StandardMaterial);
            expect(result.name).toBe("CustomMaterial");
            expect(result.metalness).toBe(0.8);
            expect(result.gloss).toBe(0.7);
            expect(result.opacity).toBe(0.7);
            expect(result.emissiveIntensity).toBe(2);
            expect(result.cull).toBe(pc.CULLFACE_NONE);
        });

        it("should apply alpha modes correctly", () => {
            const opaqueInputs = new Inputs.Draw.GenericPBRMaterialDto();
            opaqueInputs.alphaMode = Inputs.Draw.alphaModeEnum.opaque;
            const opaqueMat = draw.createPBRMaterial(opaqueInputs);
            expect(opaqueMat.blendType).toBe(pc.BLEND_NONE);

            const maskInputs = new Inputs.Draw.GenericPBRMaterialDto();
            maskInputs.alphaMode = Inputs.Draw.alphaModeEnum.mask;
            maskInputs.alphaCutoff = 0.5;
            const maskMat = draw.createPBRMaterial(maskInputs);
            expect(maskMat.blendType).toBe(pc.BLEND_NONE);
            expect(maskMat.alphaTest).toBe(0.5);

            const blendInputs = new Inputs.Draw.GenericPBRMaterialDto();
            blendInputs.alphaMode = Inputs.Draw.alphaModeEnum.blend;
            const blendMat = draw.createPBRMaterial(blendInputs);
            expect(blendMat.blendType).toBe(pc.BLEND_NORMAL);
        });

        it("should apply textures when provided", () => {
            // Arrange
            const mockTexture = {} as any;
            const inputs = new Inputs.Draw.GenericPBRMaterialDto();
            inputs.baseColorTexture = mockTexture;
            inputs.metallicRoughnessTexture = mockTexture;
            inputs.normalTexture = mockTexture;
            inputs.emissiveTexture = mockTexture;
            inputs.occlusionTexture = mockTexture;

            // Act
            const result = draw.createPBRMaterial(inputs);

            // Assert
            expect(result.diffuseMap).toBe(mockTexture);
            expect(result.metalnessMap).toBe(mockTexture);
            expect(result.glossMap).toBe(mockTexture);
            expect(result.normalMap).toBe(mockTexture);
            expect(result.emissiveMap).toBe(mockTexture);
            expect(result.aoMap).toBe(mockTexture);
        });

        it("should apply depth bias for z-offset", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericPBRMaterialDto();
            inputs.zOffset = 1;
            inputs.zOffsetUnits = 2;

            // Act
            const result = draw.createPBRMaterial(inputs);

            // Assert
            expect(result.depthBias).toBe(1);
            expect(result.slopeDepthBias).toBe(2);
        });

        it("should handle back face culling modes", () => {
            const defaultInputs = new Inputs.Draw.GenericPBRMaterialDto();
            const defaultMat = draw.createPBRMaterial(defaultInputs);
            expect(defaultMat.cull).toBe(pc.CULLFACE_BACK);

            const doubleSidedInputs = new Inputs.Draw.GenericPBRMaterialDto();
            doubleSidedInputs.doubleSided = true;
            const doubleSidedMat = draw.createPBRMaterial(doubleSidedInputs);
            expect(doubleSidedMat.cull).toBe(pc.CULLFACE_NONE);

            const backFaceCullingInputs = new Inputs.Draw.GenericPBRMaterialDto();
            backFaceCullingInputs.doubleSided = false;
            const backFaceCullingMat = draw.createPBRMaterial(backFaceCullingInputs);
            expect(backFaceCullingMat.cull).toBe(pc.CULLFACE_BACK);
        });
    });

    describe("createTexture", () => {
        let originalImage: typeof Image;
        let mockImageInstances: any[];

        beforeEach(() => {
            mockImageInstances = [];
            originalImage = global.Image;

            (global as any).Image = class MockImage {
                crossOrigin = "";
                src = "";
                onload: (() => void) | null = null;
                onerror: ((error: any) => void) | null = null;
                width = 256;
                height = 256;

                constructor() {
                    mockImageInstances.push(this);
                }
            };
        });

        afterEach(() => {
            global.Image = originalImage;
        });

        it("should create texture with default properties", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericTextureDto();
            inputs.url = "https://example.com/texture.png";

            // Act
            const result = draw.createTexture(inputs);

            // Assert
            expect(result).toBeDefined();
            expect(result).toBeInstanceOf(pc.Texture);
            expect(result.name).toBe("Texture");
            expect(result.addressU).toBe(pc.ADDRESS_REPEAT);
            expect(result.addressV).toBe(pc.ADDRESS_REPEAT);
        });

        it("should create texture with custom name", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericTextureDto();
            inputs.url = "https://example.com/texture.png";
            inputs.name = "CustomTexture";

            // Act
            const result = draw.createTexture(inputs);

            // Assert
            expect(result).toBeDefined();
            expect(result.name).toBe("CustomTexture");
        });

        it("should set image crossOrigin to anonymous", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericTextureDto();
            inputs.url = "https://example.com/texture.png";

            // Act
            draw.createTexture(inputs);

            // Assert
            expect(mockImageInstances.length).toBe(1);
            expect(mockImageInstances[0].crossOrigin).toBe("anonymous");
        });

        it("should set image src to input url", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericTextureDto();
            inputs.url = "https://example.com/my-texture.png";

            // Act
            draw.createTexture(inputs);

            // Assert
            expect(mockImageInstances.length).toBe(1);
            expect(mockImageInstances[0].src).toBe("https://example.com/my-texture.png");
        });

        it("should apply nearest sampling mode on image load", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericTextureDto();
            inputs.url = "https://example.com/texture.png";
            inputs.samplingMode = Inputs.Draw.samplingModeEnum.nearest;

            // Act
            const texture = draw.createTexture(inputs);

            expect(mockImageInstances.length).toBe(1);
            mockImageInstances[0].onload();

            // Assert
            expect(texture.minFilter).toBe(pc.FILTER_NEAREST);
            expect(texture.magFilter).toBe(pc.FILTER_NEAREST);
        });

        it("should apply bilinear sampling mode on image load", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericTextureDto();
            inputs.url = "https://example.com/texture.png";
            inputs.samplingMode = Inputs.Draw.samplingModeEnum.bilinear;

            // Act
            const texture = draw.createTexture(inputs);

            expect(mockImageInstances.length).toBe(1);
            mockImageInstances[0].onload();

            // Assert
            expect(texture.minFilter).toBe(pc.FILTER_LINEAR);
            expect(texture.magFilter).toBe(pc.FILTER_LINEAR);
        });

        it("should apply trilinear sampling mode on image load", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericTextureDto();
            inputs.url = "https://example.com/texture.png";
            inputs.samplingMode = Inputs.Draw.samplingModeEnum.trilinear;

            // Act
            const texture = draw.createTexture(inputs);

            expect(mockImageInstances.length).toBe(1);
            mockImageInstances[0].onload();

            // Assert
            expect(texture.minFilter).toBe(pc.FILTER_LINEAR_MIPMAP_LINEAR);
            expect(texture.magFilter).toBe(pc.FILTER_LINEAR);
        });

        it("should call setSource on texture with loaded image", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericTextureDto();
            inputs.url = "https://example.com/texture.png";

            // Act
            const texture = draw.createTexture(inputs);
            const setSourceSpy = vi.spyOn(texture, "setSource");

            expect(mockImageInstances.length).toBe(1);
            const mockImage = mockImageInstances[0];
            mockImage.onload();

            // Assert
            expect(setSourceSpy).toHaveBeenCalledWith(mockImage);
        });

        it("should return texture immediately without waiting for image load", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericTextureDto();
            inputs.url = "https://example.com/texture.png";

            // Act
            const texture = draw.createTexture(inputs);

            expect(texture).toBeDefined();
            expect(texture).toBeInstanceOf(pc.Texture);
            expect(mockImageInstances[0].onload).toBeDefined();
        });

        it("should handle multiple textures independently", () => {
            // Arrange
            const inputs1 = new Inputs.Draw.GenericTextureDto();
            inputs1.url = "https://example.com/texture1.png";
            inputs1.name = "Texture1";
            inputs1.samplingMode = Inputs.Draw.samplingModeEnum.nearest;

            const inputs2 = new Inputs.Draw.GenericTextureDto();
            inputs2.url = "https://example.com/texture2.png";
            inputs2.name = "Texture2";
            inputs2.samplingMode = Inputs.Draw.samplingModeEnum.trilinear;

            // Act
            const texture1 = draw.createTexture(inputs1);
            const texture2 = draw.createTexture(inputs2);

            mockImageInstances[0].onload();
            mockImageInstances[1].onload();

            // Assert
            expect(texture1.name).toBe("Texture1");
            expect(texture2.name).toBe("Texture2");
            expect(texture1.minFilter).toBe(pc.FILTER_NEAREST);
            expect(texture2.minFilter).toBe(pc.FILTER_LINEAR_MIPMAP_LINEAR);
        });

        it("should use graphics device from context app", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericTextureDto();
            inputs.url = "https://example.com/texture.png";

            // Act
            const texture = draw.createTexture(inputs);

            // Assert
            expect(texture).toBeDefined();
            expect(texture.device).toBeDefined();
        });

        it("should handle default sampling mode when not specified", () => {
            // Arrange
            const inputs = new Inputs.Draw.GenericTextureDto();
            inputs.url = "https://example.com/texture.png";

            // Act
            const texture = draw.createTexture(inputs);

            mockImageInstances[0].onload();

            expect(texture.minFilter).toBe(pc.FILTER_NEAREST);
            expect(texture.magFilter).toBe(pc.FILTER_NEAREST);
        });
    });


    describe("Draw decomposed meshes", () => {
        const asMesh = (entity: unknown): Inputs.OCCT.DecomposedMeshDto => entity as Inputs.OCCT.DecomposedMeshDto;
        const asMeshes = (entity: unknown): Inputs.OCCT.DecomposedMeshDto[] => entity as Inputs.OCCT.DecomposedMeshDto[];

        it("should draw a decomposed mesh handed in directly", async () => {
            // Arrange
            const options = new Inputs.Draw.DrawOcctShapeOptions();

            // Act
            const res = await draw.drawAnyAsync({ entity: asMesh(mockOCCTBoxDecomposedMesh()), options }) as DrawnEntity;

            // Assert
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.occt);
        });

        it("should draw a list of decomposed meshes into one container", async () => {
            // Arrange
            const options = new Inputs.Draw.DrawOcctShapeOptions();

            // Act
            const res = await draw.drawAnyAsync({ entity: asMeshes([mockOCCTBoxDecomposedMesh(), mockOCCTBoxDecomposedMesh()]), options });

            // Assert
            expect(res.name).toBe("decomposedMeshesContainer");
            expect(res.children).toHaveLength(2);
        });

        it("should add the container of decomposed meshes to the scene the first one landed in", async () => {
            // Arrange
            const options = new Inputs.Draw.DrawOcctShapeOptions();

            // Act
            const res = await draw.drawAnyAsync({ entity: asMeshes([mockOCCTBoxDecomposedMesh()]), options });

            // Assert
            expect(res.parent).not.toBeNull();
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
            const res = draw.drawAny({ entity: movedSquare }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.jscadPath);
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
            const inputs = new Inputs.Draw.DrawAny<pc.Entity>([0, 0, 0]);

            // Assert
            expect(inputs.entity).toStrictEqual([0, 0, 0]);
            expect(inputs.group).toBeUndefined();
        });

        it("should keep a scene handle it is passed", () => {
            // Arrange
            const handle = new pc.Entity("handle");

            // Act
            const inputs = new Inputs.Draw.DrawAny<pc.Entity>([0, 0, 0], new Inputs.Draw.DrawBasicGeometryOptions(), handle);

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
            const res = draw.drawAny({ entity: [movedSquare, openCorner] }) as DrawnEntity;
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.jscadPaths);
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
            const callWorker = vi.fn().mockResolvedValue(mockOCCTBoxDecomposedMesh());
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
            const previous: Inputs.Manifold.ManifoldPointer = { hash: 1, type: "manifold-shape" };
            const current: Inputs.Manifold.ManifoldPointer = { hash: 2, type: "manifold-shape" };
            const group = Object.assign(new pc.Entity(), { bitbybitMeta: { type: Inputs.Draw.drawingTypes.manifold, options: { manifoldOrCrossSection: previous, faceColour: "#00ff00" } } });

            // Act
            await draw.drawAnyAsync({ entity: current, group });

            // Assert
            expect(callWorker).toHaveBeenCalledWith("decomposeManifoldOrCrossSection", expect.objectContaining({ manifoldOrCrossSection: current }));
        });
    });

    describe("what the draw layer leaves to the helpers' own defaults", () => {
        it("should draw the OCCT shape it is given even when the options it is redrawn with name another", async () => {
            // Arrange
            const callWorker = vi.fn().mockResolvedValue(mockOCCTBoxDecomposedMesh());
            occtWorkerManager.genericCallToWorkerPromise = callWorker;
            const previous: Inputs.OCCT.TopoDSShapePointer = { hash: 1, type: "occ-shape" };
            const current: Inputs.OCCT.TopoDSShapePointer = { hash: 2, type: "occ-shape" };
            const group = Object.assign(new pc.Entity(), { bitbybitMeta: { type: Inputs.Draw.drawingTypes.occt, options: { shape: previous, faceColour: "#00ff00" } } });

            // Act
            await draw.drawAnyAsync({ entity: current, group });

            // Assert
            expect(callWorker).toHaveBeenCalledWith("shapeToMeshBuffers", expect.objectContaining({ shape: current, faceColour: "#00ff00" }));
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

        it("should redraw a point into the entity it is handed, not the one its stored options name", () => {
            // Arrange
            const drawPoint = vi.spyOn(draw.drawHelper, "drawPoint").mockReturnValue(new pc.Entity());
            const current = Object.assign(new pc.Entity(), { bitbybitMeta: { type: Inputs.Draw.drawingTypes.point, options: { colours: "#00ff00", point: [9, 9, 9], pointMesh: new pc.Entity() } } });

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
            const drawSolidOrPolygonMesh = vi.spyOn(draw.drawHelper, "drawSolidOrPolygonMesh").mockResolvedValue(new pc.Entity());
            const entity = jscadSolid();
            const options = { colours: "#ff0000", mesh: { polygons: [], transforms: IDENTITY_TRANSFORM, color: [1, 0, 0] } };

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

        it("should draw a frame as one line entity", () => {
            // Act
            const res = draw.drawAny({ entity: world }) as DrawnEntity;

            // Assert
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.frame);
            expect(res.children).toHaveLength(1);
        });

        it("should draw a whole list of frames as one line entity", () => {
            // Act
            const res = draw.drawAny({ entity: [world, raised, world] }) as DrawnEntity;

            // Assert
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.frames);
            expect(res.children).toHaveLength(1);
        });

        it("should keep the frame options it was drawn with", () => {
            // Arrange
            const options = draw.optionsFrame({ size: 2, drawPlane: false });

            // Act
            const res = draw.drawAny({ entity: world, options }) as DrawnEntity;

            // Assert
            expect(res.bitbybitMeta.options).toEqual(options);
        });

        it("should redraw frames in place when they are updatable", () => {
            // Arrange
            const options = draw.optionsFrame({ updatable: true });
            const res = draw.drawAny({ entity: [world], options }) as DrawnEntity;

            // Act
            const res2 = draw.drawAny({ entity: [raised], options, group: res }) as DrawnEntity;

            // Assert
            expect(res2).toBe(res);
            expect(res2.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.frames);
        });

        const flat: Inputs.Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 0], direction: [1, 0, 0] };
        const vertexColor = (colors: number[], vertex: number): number[] => colors.slice(vertex * 4, vertex * 4 + 4);

        it("should color the axes red, green and blue and the grid gray, two vertices a segment", () => {
            // Arrange
            const setColors = vi.spyOn(pc.Mesh.prototype, "setColors32");

            // Act
            draw.drawAny({ entity: world });

            // Assert
            const colors = setColors.mock.calls.at(-1)![0] as number[];
            expect(colors).toHaveLength(13 * 2 * 4);
            expect(vertexColor(colors, 0)).toEqual([255, 0, 0, 255]);
            expect(vertexColor(colors, 2)).toEqual([0, 255, 0, 255]);
            expect(vertexColor(colors, 4)).toEqual([0, 0, 255, 255]);
            expect(vertexColor(colors, 6)).toEqual([128, 128, 128, 255]);
            setColors.mockRestore();
        });

        it.each([
            { first: world, second: [world, raised], type: Inputs.Draw.drawingTypes.frames },
            { first: [world, raised], second: raised, type: Inputs.Draw.drawingTypes.frame },
        ])("should redraw with a $type, reading whether it is one frame or a list from the entity", ({ first, second, type }) => {
            // Arrange
            const options = draw.optionsFrame({ updatable: true });
            const res = draw.drawAny({ entity: first, options }) as DrawnEntity;

            // Act
            const res2 = draw.drawAny({ entity: second, options, group: res }) as DrawnEntity;

            // Assert
            expect(res2).toBe(res);
            expect(res2.children).toHaveLength(1);
            expect(res2.bitbybitMeta.type).toBe(type);
        });

        it("should keep one group in the scene when updatable frames are redrawn with another count", () => {
            // Arrange
            const options = draw.optionsFrame({ updatable: true });
            const res = draw.drawAny({ entity: [world], options }) as DrawnEntity;
            const scene = res.parent!;
            const before = scene.children.length;

            // Act
            const res2 = draw.drawAny({ entity: [world, raised], options, group: res }) as DrawnEntity;

            // Assert
            expect(res2).toBe(res);
            expect(res2.children).toHaveLength(1);
            expect(scene.children).toHaveLength(before);
        });

        it("should recolor updatable frames redrawn in place with the same count", () => {
            // Arrange
            const res = draw.drawAny({ entity: [world], options: draw.optionsFrame({ updatable: true }) }) as DrawnEntity;
            const setColors = vi.spyOn(pc.Mesh.prototype, "setColors32");

            // Act
            const res2 = draw.drawAny({ entity: [raised], options: draw.optionsFrame({ updatable: true, colorX: "#ffff00" }), group: res }) as DrawnEntity;

            // Assert
            expect(res2).toBe(res);
            expect(vertexColor(setColors.mock.calls.at(-1)![0] as number[], 0)).toEqual([255, 255, 0, 255]);
            setColors.mockRestore();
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
            const res = draw.drawAny({ entity: world, options }) as DrawnEntity;
            const scene = res.parent!;

            // Act
            const res2 = draw.drawAny({ entity: flat, options, group: res });

            // Assert
            expect(res2).toBeUndefined();
            expect(scene.children).not.toContain(res);
        });

        it("should draw a frame through drawAnyAsync as drawAny does", async () => {
            // Act
            const res = await draw.drawAnyAsync({ entity: world }) as DrawnEntity;

            // Assert
            expect(res.bitbybitMeta.type).toBe(Inputs.Draw.drawingTypes.frame);
            expect(res.children).toHaveLength(1);
        });

        it("should keep what the frame options are given and fill the rest from the defaults", () => {
            // Act
            const result = draw.optionsFrame({ lineWidth: 4 });

            // Assert
            expect(result).toEqual({ ...new Inputs.Draw.DrawFrameOptions(), lineWidth: 4 });
        });
    });
});


function createSurfaceMock() {
    return {
        tessellate: () => {
            return {
                points: [[1, 2, 3], [2, 3, 4], [3, 4, 5], [4, 5, 6], [34, -5, 3]],
                normals: [[1, 2, 3], [2, 3, 4], [3, 4, 5], [4, 5, 6], [34, -5, 3]],
                uvs: [[1, 2], [2, 3], [3, 4], [4, 5], [34, -5]],
                faces: [[0, 1, 2], [1, 2, 3], [2, 3, 4]]
            };
        },
        _data: { controlPoints: [], knotsU: 3, knotsV: 4, degreeU: 3, degreeV: 4 },
    };
}

function createSurfaceMock2() {
    return {
        tessellate: () => {
            return {
                points: [[1, 3, 3], [2, 5, 4], [3, 6, 5], [3, 5, 6], [3, -5, 3]],
                normals: [[1, 2, 3], [2, 3, 4], [3, 4, 5], [4, 5, 6], [34, -5, 3]],
                uvs: [[1, 2], [2, 3], [3, 4], [4, 5], [34, -5]],
                faces: [[0, 1, 2], [1, 2, 3], [2, 3, 4]]
            };
        },
        _data: { controlPoints: [], knotsU: 3, knotsV: 4, degreeU: 3, degreeV: 4 },
    };
}

function mockOCCTBoxDecomposedMesh() {
    return { "faceList": [{ "vertexCoord": [-0.5, -1, -1.5, -0.5, -1, 1.5, -0.5, 1, -1.5, -0.5, 1, 1.5], "normalCoord": [-1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0], "uvs": [0, 0, 3, 0, 0, -2, 3, -2], "triIndexes": [0, 1, 2, 2, 1, 3], "vertexCoordVec": [[-0.5, -1, -1.5], [-0.5, -1, 1.5], [-0.5, 1, -1.5], [-0.5, 1, 1.5]], "numberOfTriangles": 2, "centerPoint": [-0.5, 0, 0], "centerNormal": [-1, 0, 0], "faceIndex": 0 }, { "vertexCoord": [0.5, -1, -1.5, 0.5, -1, 1.5, 0.5, 1, -1.5, 0.5, 1, 1.5], "normalCoord": [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0], "uvs": [0, 0, 3, 0, 0, -2, 3, -2], "triIndexes": [1, 0, 2, 1, 2, 3], "vertexCoordVec": [[0.5, -1, -1.5], [0.5, -1, 1.5], [0.5, 1, -1.5], [0.5, 1, 1.5]], "numberOfTriangles": 2, "centerPoint": [0.5, 0, 0], "centerNormal": [1, 0, 0], "faceIndex": 1 }, { "vertexCoord": [-0.5, -1, -1.5, 0.5, -1, -1.5, -0.5, -1, 1.5, 0.5, -1, 1.5], "normalCoord": [0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0], "uvs": [0, 0, 0, 1, 3, 0, 3, 1], "triIndexes": [1, 3, 0, 0, 3, 2], "vertexCoordVec": [[-0.5, -1, -1.5], [0.5, -1, -1.5], [-0.5, -1, 1.5], [0.5, -1, 1.5]], "numberOfTriangles": 2, "centerPoint": [0, -1, 0], "centerNormal": [0, -1, 0], "faceIndex": 2 }, { "vertexCoord": [-0.5, 1, -1.5, 0.5, 1, -1.5, -0.5, 1, 1.5, 0.5, 1, 1.5], "normalCoord": [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], "uvs": [0, 0, 0, 1, 3, 0, 3, 1], "triIndexes": [3, 1, 0, 3, 0, 2], "vertexCoordVec": [[-0.5, 1, -1.5], [0.5, 1, -1.5], [-0.5, 1, 1.5], [0.5, 1, 1.5]], "numberOfTriangles": 2, "centerPoint": [0, 1, 0], "centerNormal": [0, 1, 0], "faceIndex": 3 }, { "vertexCoord": [-0.5, -1, -1.5, -0.5, 1, -1.5, 0.5, -1, -1.5, 0.5, 1, -1.5], "normalCoord": [0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1], "uvs": [0, 0, 0, 2, 1, 0, 1, 2], "triIndexes": [1, 3, 0, 0, 3, 2], "vertexCoordVec": [[-0.5, -1, -1.5], [-0.5, 1, -1.5], [0.5, -1, -1.5], [0.5, 1, -1.5]], "numberOfTriangles": 2, "centerPoint": [0, 0, -1.5], "centerNormal": [0, 0, -1], "faceIndex": 4 }, { "vertexCoord": [-0.5, -1, 1.5, -0.5, 1, 1.5, 0.5, -1, 1.5, 0.5, 1, 1.5], "normalCoord": [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], "uvs": [0, 0, 0, 2, 1, 0, 1, 2], "triIndexes": [3, 1, 0, 3, 0, 2], "vertexCoordVec": [[-0.5, -1, 1.5], [-0.5, 1, 1.5], [0.5, -1, 1.5], [0.5, 1, 1.5]], "numberOfTriangles": 2, "centerPoint": [0, 0, 1.5], "centerNormal": [0, 0, 1], "faceIndex": 5 }], "edgeList": [{ "vertexCoord": [[-0.5, -1, -1.5], [-0.5, -1, 1.5]], "middlePoint": [-0.5, -1, 0], "edgeIndex": 0 }, { "vertexCoord": [[-0.5, -1, 1.5], [-0.5, 1, 1.5]], "middlePoint": [-0.5, 0, 1.5], "edgeIndex": 1 }, { "vertexCoord": [[-0.5, 1, -1.5], [-0.5, 1, 1.5]], "middlePoint": [-0.5, 1, 0], "edgeIndex": 2 }, { "vertexCoord": [[-0.5, -1, -1.5], [-0.5, 1, -1.5]], "middlePoint": [-0.5, 0, -1.5], "edgeIndex": 3 }, { "vertexCoord": [[0.5, -1, -1.5], [0.5, -1, 1.5]], "middlePoint": [0.5, -1, 0], "edgeIndex": 4 }, { "vertexCoord": [[0.5, -1, 1.5], [0.5, 1, 1.5]], "middlePoint": [0.5, 0, 1.5], "edgeIndex": 5 }, { "vertexCoord": [[0.5, 1, -1.5], [0.5, 1, 1.5]], "middlePoint": [0.5, 1, 0], "edgeIndex": 6 }, { "vertexCoord": [[0.5, -1, -1.5], [0.5, 1, -1.5]], "middlePoint": [0.5, 0, -1.5], "edgeIndex": 7 }, { "vertexCoord": [[-0.5, -1, -1.5], [0.5, -1, -1.5]], "middlePoint": [0, -1, -1.5], "edgeIndex": 8 }, { "vertexCoord": [[-0.5, -1, 1.5], [0.5, -1, 1.5]], "middlePoint": [0, -1, 1.5], "edgeIndex": 9 }, { "vertexCoord": [[-0.5, 1, -1.5], [0.5, 1, -1.5]], "middlePoint": [0, 1, -1.5], "edgeIndex": 10 }, { "vertexCoord": [[-0.5, 1, 1.5], [0.5, 1, 1.5]], "middlePoint": [0, 1, 1.5], "edgeIndex": 11 }], "pointsList": [[-0.5, -1, 1.5], [-0.5, -1, -1.5], [-0.5, 1, 1.5], [-0.5, -1, 1.5], [-0.5, 1, 1.5], [-0.5, 1, -1.5], [-0.5, 1, -1.5], [-0.5, -1, -1.5], [0.5, -1, 1.5], [0.5, -1, -1.5], [0.5, 1, 1.5], [0.5, -1, 1.5], [0.5, 1, 1.5], [0.5, 1, -1.5], [0.5, 1, -1.5], [0.5, -1, -1.5], [0.5, -1, -1.5], [-0.5, -1, -1.5], [0.5, -1, 1.5], [0.5, -1, -1.5], [0.5, -1, 1.5], [-0.5, -1, 1.5], [-0.5, -1, 1.5], [-0.5, -1, -1.5], [0.5, 1, -1.5], [-0.5, 1, -1.5], [0.5, 1, 1.5], [0.5, 1, -1.5], [0.5, 1, 1.5], [-0.5, 1, 1.5], [-0.5, 1, 1.5], [-0.5, 1, -1.5], [-0.5, 1, -1.5], [-0.5, -1, -1.5], [0.5, 1, -1.5], [-0.5, 1, -1.5], [0.5, 1, -1.5], [0.5, -1, -1.5], [0.5, -1, -1.5], [-0.5, -1, -1.5], [-0.5, 1, 1.5], [-0.5, -1, 1.5], [0.5, 1, 1.5], [-0.5, 1, 1.5], [0.5, 1, 1.5], [0.5, -1, 1.5], [0.5, -1, 1.5], [-0.5, -1, 1.5]] };
}

function mockJSCADBoxDecomposedMesh() {
    return { "positions": [-0.5, -1, -1.5, -0.5, 1, 1.5, -0.5, 1, -1.5, -0.5, -1, -1.5, -0.5, -1, 1.5, -0.5, 1, 1.5, 0.5, -1, -1.5, 0.5, 1, 1.5, 0.5, -1, 1.5, 0.5, -1, -1.5, 0.5, 1, -1.5, 0.5, 1, 1.5, -0.5, -1, -1.5, 0.5, -1, 1.5, -0.5, -1, 1.5, -0.5, -1, -1.5, 0.5, -1, -1.5, 0.5, -1, 1.5, -0.5, 1, -1.5, 0.5, 1, 1.5, 0.5, 1, -1.5, -0.5, 1, -1.5, -0.5, 1, 1.5, 0.5, 1, 1.5, -0.5, -1, -1.5, 0.5, 1, -1.5, 0.5, -1, -1.5, -0.5, -1, -1.5, -0.5, 1, -1.5, 0.5, 1, -1.5, -0.5, -1, 1.5, 0.5, 1, 1.5, -0.5, 1, 1.5, -0.5, -1, 1.5, 0.5, -1, 1.5, 0.5, 1, 1.5], "normals": [], "indices": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35], "transforms": [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], "hash": -1894319935 };
}