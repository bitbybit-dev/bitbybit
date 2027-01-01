import { describe, it, expect, beforeEach } from "vitest";
import * as verb from "verb-nurbs-web";
import { GeometryHelper, MathBitByBit } from "@bitbybit-dev/base";
import { OCCTWorkerManager } from "@bitbybit-dev/occt-worker";
import { ContextBase } from "../context";
import { LiveItems } from "../live/live-items";
import { Time } from "./time";
import { Verb } from "./verb/verb";
import { VerbCurve } from "./verb/curve";
import { VerbSurface } from "./verb/surface";
import { VerbIntersect } from "./verb/intersect";
import { OCCTW } from "./occt/occt";
import { OCCTWIO } from "./occt/io";
import { BaseTypes } from "./base-types";
import * as Inputs from "../inputs";

type PostedCall = { action: { functionName: string; inputs: unknown }; uid: string };

class RecordingWorker extends EventTarget implements Worker {
    readonly posted: PostedCall[] = [];
    onmessage: Worker["onmessage"] = null;
    onmessageerror: Worker["onmessageerror"] = null;
    onerror: Worker["onerror"] = null;

    postMessage(message: PostedCall): void {
        this.posted.push(message);
    }

    terminate(): void {
        this.posted.length = 0;
    }
}

describe("Time", () => {
    let context: ContextBase;
    let time: Time;

    beforeEach(() => {
        context = new ContextBase();
        time = new Time(context);
    });

    describe("registerRenderFunction", () => {
        it("should put the function on the render loop", () => {
            // Act
            time.registerRenderFunction(() => undefined);

            // Assert
            expect(context.renderLoopBag).toHaveLength(1);
        });

        it("should hand the registered function the time the loop reports", () => {
            // Arrange
            const seen: number[] = [];
            time.registerRenderFunction((timePassedMs) => seen.push(timePassedMs));

            // Act
            context.renderLoopBag[0]!(16);

            // Assert
            expect(seen).toEqual([16]);
        });

        it("should keep every function that was registered", () => {
            // Act
            time.registerRenderFunction(() => undefined);
            time.registerRenderFunction(() => undefined);

            // Assert
            expect(context.renderLoopBag).toHaveLength(2);
        });
    });

    describe("unregisterRenderFunction", () => {
        it("should take the function off the loop, in the list the hosts hold, and leave the others", async () => {
            // Arrange
            const { renderLoopBag: held } = context;
            const [first, second] = [(): void => undefined, (): void => undefined];
            time.registerRenderFunction(first);
            time.registerRenderFunction(second);

            // Act
            time.unregisterRenderFunction(first);
            await Promise.resolve();

            // Assert
            expect(held).toEqual([second]);
            expect(context.renderLoopBag).toBe(held);
        });

        it("should let the others run in the frame in which a function takes itself off", () => {
            // Arrange
            const ran: string[] = [];
            const once = (): void => {
                ran.push("once");
                time.unregisterRenderFunction(once);
            };
            time.registerRenderFunction(once);
            time.registerRenderFunction(() => ran.push("always"));

            // Act
            context.renderLoopBag.forEach(frame => { frame(16); });
            context.renderLoopBag.forEach(frame => { frame(16); });

            // Assert
            expect(ran).toEqual(["once", "always", "always"]);
        });

        it("should take off one of two registrations of the same function at a time", async () => {
            // Arrange
            const spin = (): void => undefined;
            time.registerRenderFunction(spin);
            time.registerRenderFunction(spin);

            // Act
            time.unregisterRenderFunction(spin);
            await Promise.resolve();

            // Assert
            expect(context.renderLoopBag).toEqual([spin]);
        });

        it("should leave a loop alone that was emptied meanwhile", async () => {
            // Arrange
            const [spin, next] = [(): void => undefined, (): void => undefined];
            time.registerRenderFunction(spin);
            time.unregisterRenderFunction(spin);
            context.renderLoopBag.length = 0;
            time.registerRenderFunction(next);

            // Act
            await Promise.resolve();

            // Assert
            expect(context.renderLoopBag).toEqual([next]);
        });

        it("should ignore a function that is not registered", () => {
            // Arrange
            time.registerRenderFunction(() => undefined);

            // Act
            time.unregisterRenderFunction(() => undefined);

            // Assert
            expect(context.renderLoopBag).toHaveLength(1);
        });
    });

    describe("clock", () => {
        const frames = (count: number): void => {
            Array.from({ length: count }).forEach(() => { context.renderLoopBag.forEach(frame => { frame(20); }); });
        };

        it("should play with the frames of the scene unless it is told not to", () => {
            // Arrange
            const playing = time.clock({ speed: 2 });
            const waiting = time.clock({ playing: false });

            // Act
            frames(3);

            // Assert
            expect([playing.time, waiting.time, waiting.isPlaying]).toEqual([0.08, 0, false]);
        });

        it("should run again when it is played later on", async () => {
            // Arrange
            const clock = time.clock({ seconds: 0.02 });
            frames(3);
            await Promise.resolve();
            const ended = [clock.time, context.renderLoopBag.length];

            // Act
            clock.loops = true;
            clock.play();
            frames(2);

            // Assert
            expect([ended, clock.isPlaying, context.renderLoopBag.length]).toEqual([[0.02, 0], true, 1]);
        });

        it("should go as fast and play as the live values it was given say, without starting over", () => {
            // Arrange
            const speed = time.variable({ value: 1 });
            const isPlaying = time.variable({ value: false });
            const clock = time.clock({ speed: time.live(() => speed.value), playing: isPlaying });
            frames(2);
            const waiting = clock.time;

            // Act
            isPlaying.value = true;
            frames(3);
            const playing = clock.time;
            speed.value = 10;
            frames(2);
            isPlaying.value = false;
            frames(3);

            // Assert
            expect([waiting, playing, clock.speed, clock.isPlaying]).toEqual([0, 0.04, 10, false]);
            expect(clock.time).toBeCloseTo(0.46, 9);
        });

        it("should keep its speed while the list it is given one by is empty", () => {
            // Arrange
            const speeds = time.variable<number[]>({ value: [3] });
            const asVisualProgramsGiveThem: Record<string, unknown> = { speed: new LiveItems(() => speeds.value) };
            const clock = time.clock(asVisualProgramsGiveThem);

            // Act
            speeds.value = [];
            frames(2);

            // Assert
            expect(clock.speed).toBe(3);
        });

        it("should stop with everything else that runs on frames when the loop is cleared", () => {
            // Arrange
            const clock = time.clock({});
            time.registerRenderFunction(() => undefined);
            frames(2);

            // Act
            context.clearRenderLoop();
            frames(2);
            clock.pause();
            clock.play();

            // Assert
            expect([clock.time, context.renderLoopBag]).toEqual([0.02, []]);
        });
    });

    describe("live", () => {
        it("should follow a clock and a variable", () => {
            // Arrange
            const clock = time.clock({ playing: false });
            const radius = time.variable({ value: 2 });
            const place = time.live(() => [radius.value * clock.value, 0, 0]);
            const before = place.value;

            // Act
            clock.seek(3);
            radius.value = 5;

            // Assert
            expect([before, place.value]).toEqual([[0, 0, 0], [15, 0, 0]]);
        });
    });
});

describe("Verb", () => {
    let verbService: Verb;

    beforeEach(() => {
        const context = new ContextBase();
        context.verb = verb;
        verbService = new Verb(context, new GeometryHelper(), new MathBitByBit());
    });

    it("should gather the curve service", () => {
        expect(verbService.curve).toBeInstanceOf(VerbCurve);
    });

    it("should gather the surface service", () => {
        expect(verbService.surface).toBeInstanceOf(VerbSurface);
    });

    it("should gather the intersection service", () => {
        expect(verbService.intersect).toBeInstanceOf(VerbIntersect);
    });
});

describe("OCCTW", () => {
    let worker: RecordingWorker;
    let occt: OCCTW;
    let context: ContextBase;

    beforeEach(() => {
        const manager = new OCCTWorkerManager();
        worker = new RecordingWorker();
        manager.setOccWorker(worker);
        context = new ContextBase();
        occt = new OCCTW(context, manager);
    });

    it("should replace the io service with the one that can read a file", () => {
        expect(occt.io).toBeInstanceOf(OCCTWIO);
    });

    it("should keep the rest of the kernel API reachable", () => {
        // Act
        void occt.shapes.solid.createSphere({ radius: 1, center: [0, 0, 0] });

        // Assert
        expect(worker.posted[0]!.action.functionName).toBe("shapes.solid.createSphere");
    });

    describe("io.loadSTEPorIGES", () => {
        it("should read the file through the context before sending it, with the unit asked for and the deprecated flag as its upAxis", async () => {
            // Arrange
            const file = new File(["ISO-10303-21;"], "part.step");
            const asked: (File | Blob)[] = [];
            context.getFile = (asset: File | Blob) => {
                asked.push(asset);
                return Promise.resolve("ISO-10303-21;");
            };

            // Act
            void occt.io.loadSTEPorIGES(new Inputs.OCCT.ImportStepIgesDto(file, false, Inputs.Base.unitOfLengthEnum.inch));
            await Promise.resolve();

            // Assert
            expect(asked).toEqual([file]);
            expect(worker.posted[0]!.action).toEqual({
                functionName: "io.loadSTEPorIGES",
                inputs: { filetext: "ISO-10303-21;", assetFile: undefined, fileName: "part.step", upAxis: Inputs.Base.upAxisConversionEnum.keep, unit: "in" },
            });
        });
    });

    describe("io.loadSTEPorIGESFromText", () => {
        it("should send the text under a name carrying the file type", () => {
            // Act
            void occt.io.loadSTEPorIGESFromText(new Inputs.OCCT.ImportStepIgesFromTextDto("ISO-10303-21;", Inputs.OCCT.fileTypeEnum.step, true));

            // Assert
            expect(worker.posted[0]!.action).toEqual({
                functionName: "io.loadSTEPorIGES",
                inputs: { filetext: "ISO-10303-21;", assetFile: undefined, fileName: "fake.step", upAxis: Inputs.Base.upAxisConversionEnum.zUpToYUp, unit: "mm" },
            });
        });
    });
});

describe("BaseTypes", () => {
    describe("IntervalDto", () => {
        it("should run from zero to one until it is told otherwise", () => {
            // Act
            const interval = new BaseTypes.IntervalDto();

            // Assert
            expect(interval).toEqual({ min: 0, max: 1 });
        });
    });

    describe("UVDto", () => {
        it("should start at the origin of the surface", () => {
            // Act
            const uv = new BaseTypes.UVDto();

            // Assert
            expect(uv).toEqual({ u: 0, v: 0 });
        });
    });
});
