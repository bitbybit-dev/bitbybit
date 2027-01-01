import { describe, it, expect, beforeEach, vi } from "vitest";
vi.mock("playcanvas", async () => {
    const { createPlayCanvasMock } = await vi.importActual<typeof import("./__mocks__/playcanvas.mock")>("./__mocks__/playcanvas.mock");
    return await createPlayCanvasMock();
});

import { OCCTWorkerManager } from "@bitbybit-dev/occt-worker";
import { Verb, Tag, Time, OCCTW, Asset, JSONBitByBit, CSVBitByBit, Look } from "@bitbybit-dev/core";
import { JSCAD, JSCADWorkerManager } from "@bitbybit-dev/jscad-worker";
import { ManifoldBitByBit, ManifoldWorkerManager } from "@bitbybit-dev/manifold-worker";
import { IFCBitByBit, IFCWorkerManager } from "@bitbybit-dev/ifc-worker";
import { SimulationService } from "@bitbybit-dev/simulation";
import {
    Vector, Point, Frame, Line, Polyline, IoBitByBit, TextBitByBit, Color, MathBitByBit,
    Lists, Logic, Transforms, Dates, MeshBitByBit, Nurbs, Subd, Constraints
} from "@bitbybit-dev/base";
import { Context } from "./context";
import { Draw } from "./bitbybit/draw";
import { PlayCanvas } from "./bitbybit/playcanvas";
import { BitByBitBase } from "./bitbybit-base";
import { Inputs } from "@bitbybit-dev/base";

import * as pc from "playcanvas";

type ServiceField = { [K in keyof BitByBitBase]: BitByBitBase[K] extends (...args: never[]) => unknown ? never : K }[keyof BitByBitBase];

describe("BitByBitBase unit tests", () => {
    let bitByBit: BitByBitBase;

    beforeEach(() => {
        bitByBit = new BitByBitBase();
    });

    describe("Constructor initialization", () => {
        it("should create a BitByBitBase instance", () => {
            expect(bitByBit).toBeInstanceOf(BitByBitBase);
        });

        const wiring: [ServiceField, new (...args: never[]) => object][] = [
            ["context", Context],
            ["jscadWorkerManager", JSCADWorkerManager],
            ["manifoldWorkerManager", ManifoldWorkerManager],
            ["ifcWorkerManager", IFCWorkerManager],
            ["occtWorkerManager", OCCTWorkerManager],
            ["math", MathBitByBit],
            ["logic", Logic],
            ["lists", Lists],
            ["json", JSONBitByBit],
            ["csv", CSVBitByBit],
            ["vector", Vector],
            ["playcanvas", PlayCanvas],
            ["point", Point],
            ["frame", Frame],
            ["line", Line],
            ["transforms", Transforms],
            ["polyline", Polyline],
            ["io", IoBitByBit],
            ["draw", Draw],
            ["verb", Verb],
            ["jscad", JSCAD],
            ["manifold", ManifoldBitByBit],
            ["ifc", IFCBitByBit],
            ["text", TextBitByBit],
            ["dates", Dates],
            ["tag", Tag],
            ["time", Time],
            ["mesh", MeshBitByBit],
            ["nurbs", Nurbs],
            ["subd", Subd],
            ["constraints", Constraints],
            ["simulation", SimulationService],
            ["occt", OCCTW],
            ["asset", Asset],
            ["color", Color],
        ];

        it.each(wiring)("should wire %s to its own service class", (field, constructor) => {
            expect(bitByBit[field]).toBeInstanceOf(constructor);
        });

        it("should give every service the same context instance", () => {
            expect(bitByBit.draw.context).toBe(bitByBit.context);
        });

        it("should hand draw the look service, with no look at the root", () => {
            expect(bitByBit.draw.look).toBeInstanceOf(Look);
            expect("look" in bitByBit).toBe(false);
        });

        it("should leave no wired field undefined", () => {
            const missing = wiring.filter(([field]) => bitByBit[field] === undefined).map(([field]) => field);

            expect(missing).toEqual([]);
        });
    });

    describe("init method", () => {
        it("should initialize with app and scene", () => {
            const mockApp = {} as pc.AppBase;
            const scene = new pc.Entity("root");
            bitByBit.init(mockApp, scene);
            expect(bitByBit.context.scene).toBe(scene);
            expect(bitByBit.context.app).toBe(mockApp);
        });

        it("should set verb context", () => {
            const mockApp = {} as pc.AppBase;
            const scene = new pc.Entity("root");
            bitByBit.init(mockApp, scene);
            expect(bitByBit.context.verb).toBeDefined();
            expect(bitByBit.context.verb.geom).toBeDefined();
            expect(bitByBit.context.verb.core).toBeDefined();
        });

        it("should set jsonpath context", () => {
            const mockApp = {} as pc.AppBase;
            const scene = new pc.Entity("root");
            bitByBit.init(mockApp, scene);
            expect(bitByBit.context.jsonpath).toBeDefined();
        });

        it("should initialize with app, scene and occt worker", () => {
            const mockApp = {} as pc.AppBase;
            const scene = new pc.Entity("root");
            const mockOcctWorker: Worker = {
                postMessage: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                terminate: vi.fn(),
                onmessage: null,
                onmessageerror: null,
                onerror: null,
                dispatchEvent: vi.fn(),
            };
            
            bitByBit.init(mockApp, scene, mockOcctWorker);
            expect(bitByBit.context.scene).toBe(scene);
            expect(bitByBit.context.app).toBe(mockApp);
        });

        it("should initialize with app, scene and jscad worker", () => {
            const mockApp = {} as pc.AppBase;
            const scene = new pc.Entity("root");
            const mockJscadWorker: Worker = {
                postMessage: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                terminate: vi.fn(),
                onmessage: null,
                onmessageerror: null,
                onerror: null,
                dispatchEvent: vi.fn(),
            };
            
            bitByBit.init(mockApp, scene, undefined, mockJscadWorker);
            expect(bitByBit.context.scene).toBe(scene);
            expect(bitByBit.context.app).toBe(mockApp);
        });

        it("should initialize with app, scene and manifold worker", () => {
            const mockApp = {} as pc.AppBase;
            const scene = new pc.Entity("root");
            const mockManifoldWorker: Worker = {
                postMessage: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                terminate: vi.fn(),
                onmessage: null,
                onmessageerror: null,
                onerror: null,
                dispatchEvent: vi.fn(),
            };
            
            bitByBit.init(mockApp, scene, undefined, undefined, mockManifoldWorker);
            expect(bitByBit.context.scene).toBe(scene);
            expect(bitByBit.context.app).toBe(mockApp);
        });

        it("should initialize with all workers", () => {
            const mockApp = {} as pc.AppBase;
            const scene = new pc.Entity("root");
            const createMockWorker = (): Worker => ({
                postMessage: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                terminate: vi.fn(),
                onmessage: null,
                onmessageerror: null,
                onerror: null,
                dispatchEvent: vi.fn(),
            });
            
            const mockOcctWorker = createMockWorker();
            const mockJscadWorker = createMockWorker();
            const mockManifoldWorker = createMockWorker();
            
            bitByBit.init(mockApp, scene, mockOcctWorker, mockJscadWorker, mockManifoldWorker);
            expect(bitByBit.context.scene).toBe(scene);
            expect(bitByBit.context.app).toBe(mockApp);
        });

        it("should handle undefined workers gracefully", () => {
            const mockApp = {} as pc.AppBase;
            const scene = new pc.Entity("root");
            expect(() => bitByBit.init(mockApp, scene, undefined, undefined, undefined)).not.toThrow();
            expect(bitByBit.context.scene).toBe(scene);
            expect(bitByBit.context.app).toBe(mockApp);
        });
    });

    describe("Service integration", () => {
        it("should have functional math operations", () => {
            const result = bitByBit.math.number({ number: 42 });
            expect(result).toBe(42);
        });

        it("should have functional math rounding", () => {
            const result = bitByBit.math.roundToDecimals({ number: 3.14159, decimalPlaces: 2 });
            expect(result).toBeCloseTo(3.14, 2);
        });

        it("should have functional vector operations", () => {
            const result = bitByBit.vector.add({ first: [1, 2, 3], second: [4, 5, 6] });
            expect(result).toEqual([5, 7, 9]);
        });

        it("should have functional point operations", () => {
            const result = bitByBit.point.distance({ startPoint: [0, 0, 0], endPoint: [3, 4, 0] });
            expect(result).toBeCloseTo(5, 5);
        });

        it("should have functional line creation", () => {
            const result = bitByBit.line.create({ start: [0, 0, 0], end: [1, 1, 1] });
            expect(result).toEqual({ start: [0, 0, 0], end: [1, 1, 1] });
        });

        it("should have functional polyline creation", () => {
            const result = bitByBit.polyline.create({ points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] });
            expect(result.points).toEqual([[0, 0, 0], [1, 0, 0], [1, 1, 0]]);
            expect(result.isClosed).toBe(false);
        });

        it("should have functional list operations", () => {
            const result = bitByBit.lists.getItem({ list: [10, 20, 30], index: 1 });
            expect(result).toBe(20);
        });

        it("should have functional transform operations", () => {
            const result = bitByBit.transforms.translationXYZ({ translation: [1, 2, 3] });
            expect(result).toBeDefined();
            expect(Array.isArray(result)).toBe(true);
        });

        it("should have functional color operations", () => {
            const result = bitByBit.color.hexToRgb({ color: "#ff0000" });
            expect(result).toEqual({ r: 255, g: 0, b: 0 });
        });

        it("should have functional mesh operations", () => {
            const plane = bitByBit.mesh.calculateTrianglePlane({ 
                triangle: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] 
            });
            expect(plane).toBeDefined();
            expect(plane!.normal).toBeDefined();
        });

        it("should have functional logic operations", () => {
            const result = bitByBit.logic.firstDefinedValueGate({ value1: undefined, value2: 5 });
            expect(result).toBe(5);
        });

        it("should have functional boolean operations", () => {
            const result = bitByBit.logic.boolean({ boolean: true });
            expect(result).toBe(true);
        });
    });

    describe("Multiple instances", () => {
        it("should create independent instances", () => {
            const instance1 = new BitByBitBase();
            const instance2 = new BitByBitBase();
            
            expect(instance1).not.toBe(instance2);
            expect(instance1.context).not.toBe(instance2.context);
        });

        it("should have independent scenes after init", () => {
            const instance1 = new BitByBitBase();
            const instance2 = new BitByBitBase();
            
            const mockApp1 = {} as pc.AppBase;
            const mockApp2 = {} as pc.AppBase;
            const scene1 = new pc.Entity("root1");
            const scene2 = new pc.Entity("root2");
            scene1.name = "scene1";
            scene2.name = "scene2";
            
            instance1.init(mockApp1, scene1);
            instance2.init(mockApp2, scene2);
            
            expect(instance1.context.scene).toBe(scene1);
            expect(instance2.context.scene).toBe(scene2);
            expect(instance1.context.scene).not.toBe(instance2.context.scene);
        });
    });

    describe("Scene manipulation after init", () => {
        it("should allow adding objects to the scene via draw", () => {
            const mockApp: unknown = {
                graphicsDevice: {
                    vram: { vb: 0, ib: 0, tex: 0, total: 0 }
                },
                systems: {}
            };
            const scene = new pc.Entity("root");
            bitByBit.init(mockApp as pc.AppBase, scene);
            
            const result = bitByBit.draw.drawAny({ entity: [1, 2, 3] });
            expect(result).toBeDefined();
            expect(scene.children.length).toBeGreaterThan(0);
        });

        it("should allow multiple draws to the same scene", () => {
            const mockApp: unknown = {
                graphicsDevice: {
                    vram: { vb: 0, ib: 0, tex: 0, total: 0 }
                },
                systems: {}
            };
            const scene = new pc.Entity("root");
            bitByBit.init(mockApp as pc.AppBase, scene);
            
            bitByBit.draw.drawAny({ entity: [1, 2, 3] });
            bitByBit.draw.drawAny({ entity: [4, 5, 6] });
            bitByBit.draw.drawAny({ entity: [[0, 0, 0], [1, 1, 1]] });
            
            expect(scene.children.length).toBeGreaterThanOrEqual(3);
        });
    });

    describe("settings", () => {
        it("should name the engine's coordinate system right-handed", () => {
            // Act
            const settings = bitByBit.engineSettings();

            // Assert
            expect(settings).toEqual({ coordinateSystem: "rightHanded" });
        });

        it("should run content of conventions level 1 by the engine's settings, and content of level 0 as it always ran", async () => {
            // Act
            const first = await bitByBit.setConventions(1);
            const firstOnTheContext = { ...bitByBit.context.settings };
            const none = await bitByBit.setConventions(0);

            // Assert
            expect([first, firstOnTheContext, none, bitByBit.context.settings]).toEqual([{ coordinateSystem: "rightHanded" }, { coordinateSystem: "rightHanded" }, {}, {}]);
        });

        it("should refuse a conventions level that is no whole number as a rejection and keep the settings it had", async () => {
            // Arrange
            await bitByBit.setConventions(1);

            // Act
            const refused = bitByBit.setConventions(1.5);

            // Assert
            await expect(refused).rejects.toThrow("A conventions level is a whole number from 0");
            expect(bitByBit.context.settings).toEqual({ coordinateSystem: "rightHanded" });
        });

        it("should hand the settings to the shared services, which keep them on the context its engine services read", async () => {
            // Act
            const settings = await bitByBit.setSettings({ coordinateSystem: Inputs.Base.coordinateSystemEnum.rightHanded });

            // Assert
            expect([settings, bitByBit.context.settings]).toEqual([{ coordinateSystem: "rightHanded" }, { coordinateSystem: "rightHanded" }]);
        });

        it("should refuse a name that is no setting as a rejection and keep the context's settings as they were", async () => {
            // Arrange
            await bitByBit.setSettings({ coordinateSystem: Inputs.Base.coordinateSystemEnum.leftHanded });

            // Act
            const refused = bitByBit.setSettings(JSON.parse("{\"handedness\":\"right\"}"));

            // Assert
            await expect(refused).rejects.toThrow("`handedness` is not a setting");
            expect(bitByBit.context.settings).toEqual({ coordinateSystem: "leftHanded" });
        });
    });
});
