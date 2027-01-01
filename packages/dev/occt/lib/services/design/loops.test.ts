import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BaseBitByBit } from "@bitbybit-dev/base";
import type * as Simulation from "@bitbybit-dev/simulation/lib/api/inputs";
import { SimulationMechanisms } from "@bitbybit-dev/simulation/lib/api/services/mechanisms";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { OccHelper } from "../../occ-helper";
import { OCCTService } from "../../occ-service";

type Part = Models.OCCT.DesignPartDocument;
type Assembly = Models.OCCT.DesignAssemblyDocument;
type Component = Models.OCCT.DesignComponent;
type Joint = Models.OCCT.DesignJoint;
type Built = Models.OCCT.DesignBuildResult<TopoDS_Shape>;
type Mechanism = Simulation.Simulation.Mechanism;

const BAR_ID = "11111111-1111-4111-8111-111111111111";
const LINKAGE_ID = "22222222-2222-4222-8222-222222222222";

const base = new BaseBitByBit();
const mechanisms = new SimulationMechanisms();

const bar: Part = {
    schemaVersion: 1,
    id: BAR_ID,
    parameters: { length: 6 },
    materials: [{ id: "steel", density: 1_000_000 }],
    features: [
        { id: "outline", type: "sketch", on: { plane: "XY" }, start: [-1, -1], pen: [{ type: "hLine", length: "length + 2" }, { type: "vLine", length: 2 }, { type: "hLine", length: "-(length + 2)" }, { type: "close" }] },
        { id: "bar", type: "extrude", profile: "outline", distance: 1 },
    ],
    parts: [{
        id: "bar", body: "bar", material: "steel",
        connectors: [
            { id: "nearTop", on: { of: "bar", role: "end" }, origin: [0, 0, 1] },
            { id: "farTop", on: { of: "bar", role: "end" }, origin: ["length", 0, 1] },
            { id: "nearBottom", on: { of: "bar", role: "start" }, origin: [0, 0, 0] },
            { id: "farBottom", on: { of: "bar", role: "start" }, origin: ["length", 0, 0] },
        ],
    }],
};

const barOf = (id: string, length: number | string, extra: Partial<Component> = {}): Component => ({ id, source: { document: BAR_ID, part: "bar", parameters: { length } }, ...extra });

const joined = (id: string, component: string, connector: string, to: string, targetConnector: string, extra: Partial<Joint> = {}): Joint =>
    ({ id, type: "revolute", component, connector, to: { component: to, connector: targetConnector }, ...extra });

const fourBar = (extra: Partial<Assembly> = {}, joints: Partial<Record<"crankPin" | "couplerPin" | "rockerPin" | "lastPin", Partial<Joint>>> = {}): Assembly => ({
    schemaVersion: 1,
    kind: "assembly",
    id: LINKAGE_ID,
    parameters: { turn: 40, coupler: 5 },
    components: [barOf("ground", 6), barOf("crank", 2), barOf("coupler", "coupler"), barOf("rocker", 4)],
    joints: [
        joined("crankPin", "crank", "nearBottom", "ground", "nearTop", { angle: "turn", ...joints.crankPin }),
        joined("couplerPin", "coupler", "nearBottom", "crank", "farTop", { passive: true, ...joints.couplerPin }),
        joined("rockerPin", "rocker", "nearBottom", "ground", "farTop", { angle: 90, passive: true, ...joints.rockerPin }),
        joined("lastPin", "coupler", "farBottom", "rocker", "farTop", { closesLoop: true, ...joints.lastPin }),
    ],
    ...extra,
});

const beside = (first: Assembly, joints: Parameters<typeof fourBar>[1]): Assembly => {
    const second = fourBar({}, joints);
    const at = { origin: [0, 30, 0], normal: [0, 0, 1], direction: [1, 0, 0] } satisfies Component["at"];
    return {
        ...first,
        components: [...first.components, ...second.components.map(component => ({ ...component, id: `${component.id}B`, ...(component.id === "ground" ? { at } : {}) }))],
        joints: [...first.joints!, ...second.joints!.map(joint => ({ ...joint, id: `${joint.id}B`, component: `${joint.component}B`, to: "component" in joint.to ? { ...joint.to, component: `${joint.to.component}B` } : joint.to }))],
    };
};

const crossingOf = (turn: number): Inputs.Base.Point2 => {
    const radians = turn * Math.PI / 180;
    const [ax, ay] = [2 * Math.cos(radians), 2 * Math.sin(radians)];
    const apart = Math.hypot(6 - ax, ay);
    const along = (25 - 16 + apart * apart) / (2 * apart);
    const across = Math.sqrt(25 - along * along);
    const [ux, uy] = [(6 - ax) / apart, -ay / apart];
    return [ax + along * ux - across * uy, ay + along * uy + across * ux];
};

const placedPoint = (built: Built, component: string, point: Inputs.Base.Point3): Inputs.Base.Point3 =>
    base.point.transformPoint({ point, transformation: [built.components!.find(({ path }) => path === component)!.world] });

const closeTo = (point: readonly number[]): unknown => point.map(value => expect.closeTo(value, 6) as unknown);

const saidOf = (built: Built): string[] => built.issues.map(({ path, message }) => `${path}: ${message}`);

const jointOf = (built: Built, path: string): Models.OCCT.DesignBuiltJoint => built.joints!.find(joint => joint.path === path)!;

describe("design loops", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        const kernel: BitbybitOcctModule = await createBitbybitOcct();
        occt = new OCCTService(kernel, new OccHelper(kernel));
    }, 120_000);

    afterEach(() => {
        vi.restoreAllMocks();
    });

    const buildOf = (document: Assembly, parameters: Record<string, number> = {}, others: Models.OCCT.DesignDocument[] = []): Built => occt.design.build({ document, documents: [bar, ...others], parameters });

    const settledAt = (mechanism: Mechanism, joint: string, value: number): Simulation.Simulation.MechanismPose => {
        const { values } = mechanisms.reach({ mechanism, targets: [mechanisms.valueTarget({ joint, value })], passes: 200 });
        return mechanisms.pose({ mechanism, values });
    };

    describe("closing", () => {
        it.each([-150, -30, 0, 40, 90, 175])("should close a four-bar linkage with its crank turned to %d degrees, the passive joints giving way", turn => {
            // Act
            const built = buildOf(fourBar(), { turn });

            // Assert
            const pin = placedPoint(built, "rocker", [4, 0, 1]);
            expect(saidOf(built)).toEqual([]);
            expect(jointOf(built, "crankPin").angle).toBe(turn);
            expect(placedPoint(built, "coupler", [5, 0, 0])).toEqual(closeTo(pin));
            expect(pin[2]).toBeCloseTo(2, 6);
            expect([Math.hypot(pin[0] - 6, pin[1]), Math.hypot(pin[0] - 2 * Math.cos(turn * Math.PI / 180), pin[1] - 2 * Math.sin(turn * Math.PI / 180))]).toEqual(closeTo([4, 5]));
        });

        it("should keep the side a linkage is written on: the rocker that starts above the ground stays above it", () => {
            // Act
            const above = buildOf(fourBar());
            const below = buildOf(fourBar({}, { rockerPin: { angle: -90 }, couplerPin: { angle: -90 } }));

            // Assert
            expect(placedPoint(above, "rocker", [4, 0, 1])).toEqual(closeTo([...crossingOf(40), 2]));
            expect(placedPoint(below, "rocker", [4, 0, 1])[1]).toBeLessThan(0);
            expect(saidOf(below)).toEqual([]);
        });

        it("should turn a slider-crank's turn into the slide the triangle of its rods gives", () => {
            // Arrange
            const engine: Assembly = {
                schemaVersion: 1, kind: "assembly", parameters: { turn: 60 },
                components: [barOf("ground", 1), barOf("crank", 2), barOf("rod", 5), barOf("piston", 1)],
                joints: [
                    joined("crankPin", "crank", "nearBottom", "ground", "nearTop", { angle: "turn" }),
                    joined("rodPin", "rod", "nearBottom", "crank", "farTop", { passive: true }),
                    { id: "bore", type: "planar", component: "piston", connector: "nearBottom", to: { frame: { origin: [0, 0, 1], normal: [0, 0, 1], direction: [1, 0, 0] } }, x: 7, limits: { y: [0, 0], angle: [0, 0], x: [0, 20] }, passive: true },
                    joined("pistonPin", "rod", "farBottom", "piston", "nearTop", { closesLoop: true }),
                ],
            };

            // Act
            const built = buildOf(engine);

            // Assert
            const slide = 2 * Math.cos(Math.PI / 3) + Math.sqrt(25 - (2 * Math.sin(Math.PI / 3)) ** 2);
            expect(saidOf(built)).toEqual([]);
            expect(jointOf(built, "bore").x).toBeCloseTo(slide, 6);
            expect(placedPoint(built, "piston", [0, 0, 1])).toEqual(closeTo([slide, 0, 2]));
        });

        it("should close a loop out of one plane through ball joints", () => {
            // Arrange
            const upright = { frame: { origin: [8, 0, 1] as Inputs.Base.Point3, normal: [0, 1, 0] as Inputs.Base.Vector3, direction: [0, 0, 1] as Inputs.Base.Vector3 } };
            const linkage: Assembly = {
                schemaVersion: 1, kind: "assembly", parameters: { turn: 70 },
                components: [barOf("ground", 1), barOf("crank", 2), barOf("rod", 8), barOf("lever", 4)],
                joints: [
                    joined("crankPin", "crank", "nearBottom", "ground", "nearTop", { angle: "turn" }),
                    joined("rodBall", "rod", "nearBottom", "crank", "farTop", { type: "ball", passive: true }),
                    { id: "leverPin", type: "revolute", component: "lever", connector: "nearBottom", to: upright, passive: true },
                    joined("lastBall", "rod", "farBottom", "lever", "farTop", { type: "ball", closesLoop: true }),
                ],
            };

            // Act
            const built = buildOf(linkage);

            // Assert
            const ball = placedPoint(built, "lever", [4, 0, 1]);
            expect(saidOf(built)).toEqual([]);
            expect(placedPoint(built, "rod", [8, 0, 0])).toEqual(closeTo(ball));
            expect(Math.hypot(ball[0] - 8, ball[2] - 1)).toBeCloseTo(4, 6);
            expect(ball[1]).toBeCloseTo(1, 6);
        });

        it("should close a loop on a frame that stands in the assembly, by a component that hangs on another", () => {
            // Arrange
            const folded = fourBar({
                components: [barOf("ground", 6), barOf("crank", 2), barOf("coupler", 5)],
                joints: [
                    joined("crankPin", "crank", "nearBottom", "ground", "nearTop", { angle: 40, passive: true }),
                    joined("couplerPin", "coupler", "nearBottom", "crank", "farTop", { passive: true }),
                    { id: "held", type: "revolute", component: "coupler", connector: "farBottom", to: { frame: { origin: [5, 2, 2], normal: [0, 0, 1], direction: [1, 0, 0] } }, closesLoop: true },
                ],
            });

            // Act
            const built = buildOf(folded);

            // Assert
            expect(saidOf(built)).toEqual([]);
            expect(placedPoint(built, "coupler", [5, 0, 0])).toEqual(closeTo([5, 2, 2]));
        });

        it("should close a loop by a joint named from its standing side, and carry what is joined to its parts", () => {
            // Arrange
            const turnedRound = fourBar({
                components: [barOf("ground", 6), barOf("crank", 2), barOf("coupler", 5), barOf("tip", 1), barOf("above", 1)],
                joints: [
                    joined("crankPin", "crank", "nearBottom", "ground", "nearTop", { angle: 40, passive: true }),
                    joined("couplerPin", "coupler", "nearBottom", "crank", "farTop", { passive: true }),
                    joined("last", "ground", "farTop", "coupler", "farBottom", { closesLoop: true, flip: false, offset: 1 }),
                    joined("tipOn", "tip", "nearBottom", "coupler", "farTop", { type: "fastened" }),
                    joined("aboveTip", "above", "nearBottom", "tip", "nearTop", { angle: 30 }),
                ],
            });

            // Act
            const built = buildOf(turnedRound);

            // Assert
            expect(saidOf(built)).toEqual([]);
            expect(placedPoint(built, "ground", [0, 0, 0])).toEqual(closeTo([0, 0, 0]));
            expect(placedPoint(built, "coupler", [5, 0, 0])).toEqual(closeTo([6, 0, 2]));
            expect(placedPoint(built, "tip", [0, 0, 0])).toEqual(closeTo([6, 0, 3]));
            expect(placedPoint(built, "above", [0, 0, 0])).toEqual(closeTo([6, 0, 4]));
        });

        it("should measure the joint that closes the loop where it came to stand, and name both its sides", () => {
            // Act
            const built = buildOf(fourBar());

            // Assert
            const { component, to, closesLoop, passive, angle, offset, limits, frame } = jointOf(built, "lastPin");
            const [couplerTurn, rockerTurn] = [jointOf(built, "crankPin").angle + jointOf(built, "couplerPin").angle, jointOf(built, "rockerPin").angle];
            expect({ component, to, closesLoop, passive, limits }).toEqual({ component: "coupler", to: "rocker", closesLoop: true, passive: undefined, limits: {} });
            expect(angle).toBeCloseTo(couplerTurn - rockerTurn, 6);
            expect(offset).toBe(0);
            expect(frame.origin).toEqual(closeTo([...crossingOf(40), 2]));
            expect(jointOf(built, "couplerPin").passive).toBe(true);
            expect(jointOf(built, "crankPin").passive).toBeUndefined();
        });

        it("should leave a loop open without a word when one of its sides is suppressed", () => {
            // Arrange
            const open = fourBar();
            open.components[3] = { ...open.components[3]!, suppressed: true };

            // Act
            const built = buildOf(open);

            // Assert
            expect(saidOf(built)).toEqual([]);
            expect(built.joints!.map(({ path }) => path)).toEqual(["crankPin", "couplerPin"]);
            expect(jointOf(built, "couplerPin").angle).toBe(0);
        });

        it("should say where two sides stay apart, by how much, and where that leaves the crank, when a part is too long for them to meet", () => {
            // Act
            const built = buildOf(fourBar(), { coupler: 14 });

            // Assert
            expect(saidOf(built)).toEqual([
                "/joints/3: the loop does not close: its two sides stay 2 apart",
                expect.stringMatching(/^\/joints\/0\/angle: the loops let "crankPin" stand at -?180, not at 40$/),
            ]);
            expect(Math.abs(jointOf(built, "crankPin").angle)).toBeCloseTo(180, 2);
            expect(built.components!).toHaveLength(4);
        });

        it("should leave a linkage and the passive joints of no loop as they are when the linkage beside them takes several starts to close", () => {
            // Arrange
            const alone = buildOf(fourBar());
            const document = beside(fourBar(), { rockerPin: { angle: 15, limits: { angle: [-69, 99] } }, couplerPin: { angle: 66 } });
            document.components.push(barOf("pendulum", 1), barOf("puck", 1));
            document.joints!.push(
                joined("hang", "pendulum", "nearBottom", "ground", "nearBottom", { angle: 33, passive: true }),
                joined("glide", "puck", "nearBottom", "ground", "nearBottom", { type: "planar", x: 3, y: 4, angle: 12, passive: true }),
            );

            // Act
            const built = buildOf(document);

            // Assert
            expect(saidOf(built)).toEqual([]);
            expect(["couplerPin", "rockerPin"].map(path => jointOf(built, path).angle)).toEqual(["couplerPin", "rockerPin"].map(path => expect.closeTo(jointOf(alone, path).angle, 6) as unknown));
            expect(jointOf(built, "hang").angle).toBe(33);
            expect(jointOf(built, "glide")).toMatchObject({ x: 3, y: 4, angle: 12 });
        });

        it("should name only the limits of the loop that stays open, not those of a loop beside it", () => {
            // Arrange
            const stuck = { rockerPin: { angle: 170, limits: { angle: [160, 175] as [number, number] } } };

            // Act
            const built = buildOf(beside(fourBar({}, stuck), stuck), { turn: 0 });

            // Assert
            expect(saidOf(built).filter(said => said.includes("does not close"))).toEqual([
                expect.stringMatching(/^\/joints\/3: .* apart, with "rockerPin" at its limit$/), expect.stringMatching(/^\/joints\/7: .* apart, with "rockerPinB" at its limit$/),
            ]);
        });

        it("should close a loop with a joint whose limits are the wrong way round by rounding alone", () => {
            // Act
            const built = buildOf(fourBar({}, { crankPin: { angle: 0.3, limits: { angle: ["0.1 + 0.2", 0.3] } } }));

            // Assert
            expect(saidOf(built)).toEqual([]);
            expect(jointOf(built, "crankPin")).toMatchObject({ angle: 0.3, limits: { angle: [0.3, 0.3] } });
        });

        it("should close a loop beside a component that is replicated under the name of one of the joints", () => {
            // Arrange
            const cap = barOf("lastPin", 1, { replicate: { connector: "nearBottom", to: { component: "ground", connector: "nearTop" } } });
            const document = fourBar({ components: [...fourBar().components, cap] });

            // Act
            const built = buildOf(document);

            // Assert
            expect(saidOf(built)).toEqual([]);
            expect(built.joints!.map(({ path }) => path)).toEqual(["crankPin", "couplerPin", "rockerPin", "lastPin", "lastPin"]);
            expect(mechanisms.pose({ mechanism: built.mechanism! }).closed).toBe(true);
            expect(built.mechanism!.joints.filter(({ child }) => child === "lastPin").map(({ name, type }) => [name, type])).toEqual([["lastPin in place", "fastened"]]);
        });

        it("should say which joints at their limits keep a loop open", () => {
            // Act
            const built = buildOf(fourBar({}, { rockerPin: { angle: 170, limits: { angle: [160, 175] } } }), { turn: 0 });

            // Assert
            expect(saidOf(built)).toEqual([
                expect.stringMatching(/^\/joints\/3: the loop does not close: its two sides stay [\d.]+ apart, with "rockerPin" at its limit$/),
                expect.stringMatching(/^\/joints\/0\/angle: the loops let "crankPin" stand at -?[\d.]+, not at 0, with "rockerPin" at its limit$/),
            ]);
        });

        it("should say at the joint's value how near the loops let it come, when the linkage does not turn that far", () => {
            // Arrange
            const short = fourBar({ parameters: { turn: 40, coupler: 2.5 } });

            // Act
            const built = buildOf(short, { turn: 170 });

            // Assert
            const reached = Math.acos((2 * 2 + 6 * 6 - (4 + 2.5) ** 2) / (2 * 2 * 6)) * 180 / Math.PI;
            const stands = jointOf(built, "crankPin").angle;
            expect(stands).toBeCloseTo(reached, 3);
            expect(saidOf(built)).toEqual([`/joints/0/angle: the loops let "crankPin" stand at ${Number(reached.toPrecision(4))}, not at 170`]);
            expect(placedPoint(built, "coupler", [2.5, 0, 0])).toEqual(closeTo(placedPoint(built, "rocker", [4, 0, 1])));
        });
    });

    describe("planar and ball joints", () => {
        const on = (joint: Partial<Joint>): Assembly => ({ schemaVersion: 1, kind: "assembly", components: [barOf("ground", 6), barOf("rider", 2)], joints: [joined("ride", "rider", "nearBottom", "ground", "nearTop", joint)] });

        it("should slide a planar joint across the face it meets, then turn it there", () => {
            // Act
            const built = buildOf(on({ type: "planar", x: 3, y: 4, angle: 90, offset: 2, limits: { x: [0, 5] } }));

            // Assert
            const { x, y, angle, offset, limits } = jointOf(built, "ride");
            expect({ x, y, angle, offset, limits }).toEqual({ x: 3, y: 4, angle: 90, offset: 2, limits: { x: [0, 5] } });
            expect(placedPoint(built, "rider", [0, 0, 0])).toEqual(closeTo([3, 4, 3]));
            expect(placedPoint(built, "rider", [2, 0, 0])).toEqual(closeTo([3, 6, 3]));
        });

        it("should turn a ball joint once about the direction its three turns make in the axes of what it meets", () => {
            // Act
            const tilted = buildOf(on({ type: "ball", turnY: -90 }));
            const third = 120 / Math.sqrt(3);
            const cornered = buildOf(on({ type: "ball", turnX: third, turnY: third, turnZ: third, offset: 1 }));

            // Assert
            expect(placedPoint(tilted, "rider", [2, 0, 0])).toEqual(closeTo([0, 0, 3]));
            expect(placedPoint(cornered, "rider", [2, 0, 0])).toEqual(closeTo([0, 2, 2]));
            expect(placedPoint(cornered, "rider", [0, 2, 0])).toEqual(closeTo([0, 0, 4]));
            expect(jointOf(tilted, "ride")).toMatchObject({ turnX: 0, turnY: -90, turnZ: 0, angle: 0, offset: 0 });
        });

        it("should fail a component whose ball turns further than its swing allows", () => {
            // Arrange
            const swung = on({ type: "ball", turnX: "tilt", turnY: 40, limits: { swing: 45 } });

            // Act
            const built = buildOf({ ...swung, parameters: { tilt: 30 } });
            const within = buildOf({ ...swung, parameters: { tilt: 20 } });

            // Assert
            expect(built.report.find(({ id }) => id === "rider")).toMatchObject({ status: "failed", messages: ["/joints/0: it is turned by 50 degrees, more than the 45 its swing allows"] });
            expect(jointOf(within, "ride").limits).toEqual({ swing: 45 });
        });
    });

    describe("the mechanism of a build", () => {
        it("should leave it out when nothing can move", () => {
            // Act
            const built = buildOf({ schemaVersion: 1, kind: "assembly", components: [barOf("ground", 6), barOf("rider", 2)], joints: [joined("ride", "rider", "nearBottom", "ground", "nearTop", { type: "fastened" })] });

            // Assert
            expect(built.mechanism).toBeUndefined();
        });

        it("should be one the simulation takes, closed where it stands, with every joint at the value it was built with", () => {
            // Act
            const document = fourBar({ connectors: [{ id: "hand", component: "coupler", connector: "farTop" }], units: { length: "cm" } });
            const built = occt.design.build({ document, documents: [{ ...bar, units: { length: "cm" } }] });

            // Assert
            const mechanism = mechanisms.create({ ...built.mechanism! });
            const pose = mechanisms.pose({ mechanism });
            const { values, freedom } = mechanisms.inspect({ mechanism });
            expect(pose.closed).toBe(true);
            expect(freedom).toBe(1);
            expect(values.map(({ joint, passive }) => [joint, passive])).toEqual([["crankPin", false], ["couplerPin", true], ["rockerPin", true]]);
            expect(values.map(({ modelled }) => modelled)).toEqual(["crankPin", "couplerPin", "rockerPin"].map(path => jointOf(built, path).angle));
            expect(built.mechanism!.unit).toBe("cm");
            expect(built.mechanism!.connectors).toEqual([{ name: "hand", link: "coupler", frame: { origin: closeTo([...crossingOf(40), 3]), normal: closeTo([0, 0, 1]), direction: expect.any(Array) as unknown } }]);
        });

        it("should stand open where a loop of the build could not close, by as much", () => {
            // Act
            const built = buildOf(fourBar(), { coupler: 14 });

            // Assert
            const pose = mechanisms.pose({ mechanism: built.mechanism! });
            const { frame, moved } = pose.joints.find(({ name }) => name === "lastPin")!;
            expect(pose.closed).toBe(false);
            expect(base.vector.dist({ first: frame.origin, second: moved.origin })).toBeCloseTo(2, 6);
        });

        it("should move its links as a build with the new value places the parts", () => {
            // Arrange
            const built = buildOf(fourBar());

            // Act
            const pose = settledAt(built.mechanism!, "crankPin", 95);
            const rebuilt = buildOf(fourBar(), { turn: 95 });

            // Assert
            const posed = built.components!.map(({ world, path }) => base.transforms.combine({ transformation: [world, pose.links.find(({ link }) => link === path)!.matrix] })[0]!);
            expect(posed.map(closeTo)).toHaveLength(4);
            posed.forEach((matrix, at) => expect(matrix).toEqual(closeTo(rebuilt.components![at]!.world)));
        });

        it("should be modelled where planar and ball joints stand, so their own values bring them back to where they started", () => {
            // Arrange
            const document: Assembly = {
                schemaVersion: 1, kind: "assembly",
                components: [barOf("ground", 6), barOf("rider", 2), barOf("arm", 3)],
                joints: [
                    joined("ride", "rider", "nearBottom", "ground", "nearTop", { type: "planar", x: 3, y: 1, angle: 50, offset: 1 }),
                    joined("shoulder", "arm", "nearBottom", "rider", "farTop", { type: "ball", turnX: 20, turnY: -35, turnZ: 10 }),
                ],
            };
            const straight: Assembly = { ...document, joints: document.joints!.map(({ id, type, component, connector, to, offset }) => ({ id, type, component, connector, to, ...(offset === undefined ? {} : { offset }) })) };

            // Act
            const built = buildOf(document);
            const { mechanism, components } = built;
            const { values } = mechanisms.inspect({ mechanism: mechanism! });
            const pose = mechanisms.pose({ mechanism: mechanism!, values: values.map(() => 0) });

            // Assert
            const start = buildOf(straight);
            expect(values.map(({ modelled }) => modelled)).toEqual([3, 1, 50, 20, -35, 10]);
            components!.forEach(({ world, path }, at) => {
                const posed = base.transforms.combine({ transformation: [world, pose.links.find(({ link }) => link === path)!.matrix] })[0]!;
                expect(posed).toEqual(closeTo(start.components![at]!.world));
            });
        });

        it("should have every component as a link of its own, held by its joint or fastened where it stands", () => {
            // Arrange
            const document: Assembly = {
                schemaVersion: 1, kind: "assembly",
                components: [barOf("ground", 6), barOf("wall", 6, { at: { origin: [0, 9, 0], normal: [0, 0, 1], direction: [1, 0, 0] } }), barOf("door", 2), barOf("knob", 1), barOf("sill", 1)],
                joints: [
                    joined("hinge", "door", "nearBottom", "ground", "nearTop"),
                    joined("knobOn", "knob", "nearBottom", "door", "farTop", { type: "fastened" }),
                    joined("sillOn", "sill", "nearBottom", "ground", "farTop", { type: "fastened" }),
                ],
            };

            // Act
            const built = buildOf(document);

            // Assert
            const frame = expect.any(Object) as unknown;
            expect(built.mechanism!.joints).toEqual([
                { name: "ground in place", type: "fastened", child: "ground", frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } },
                { name: "wall in place", type: "fastened", child: "wall", frame: { origin: [0, 9, 0], normal: [0, 0, 1], direction: [1, 0, 0] } },
                { name: "hinge", type: "revolute", parent: "ground", child: "door", frame },
                { name: "knobOn", type: "fastened", parent: "door", child: "knob", frame },
                { name: "sillOn", type: "fastened", parent: "ground", child: "sill", frame },
            ]);
        });

        it("should weigh each link by its part, with its middle and how hard it is to turn where it stands, and leave out what has no density", () => {
            // Arrange
            const light: Part = { ...bar, id: "33333333-3333-4333-8333-333333333333", materials: [] };
            light.parts = [{ ...bar.parts![0]!, connectors: bar.parts![0]!.connectors! }];
            Reflect.deleteProperty(light.parts[0]!, "material");
            const document = (knobFrom: string): Assembly => ({
                schemaVersion: 1, kind: "assembly",
                components: [barOf("ground", 6), barOf("door", 2), { id: "knob", source: { document: knobFrom, part: "bar", parameters: { length: 4 } } }],
                joints: [joined("hinge", "door", "nearBottom", "ground", "nearTop", { angle: 90 }), joined("knobOn", "knob", "nearBottom", "door", "farTop", { type: "fastened" })],
            });

            // Act
            const heavy = buildOf(document(BAR_ID)).mechanism!.links!;
            const unknown = buildOf(document(light.id!), {}, [light]).mechanism!.links!;

            // Assert
            const inertiaOfBlock = (mass: number, [x, y, z]: Inputs.Base.Vector3): Record<string, unknown> =>
                Object.fromEntries(Object.entries({ xx: y * y + z * z, yy: x * x + z * z, zz: x * x + y * y, xy: 0, xz: 0, yz: 0 }).map(([name, squares]) => [name, expect.closeTo(mass * squares / 12, 9)]));
            const [ground, door, knob] = [
                { name: "ground", mass: expect.closeTo(16e-3, 9) as unknown, center: closeTo([3, 0, 0.5]), inertia: inertiaOfBlock(16e-3, [8, 2, 1]) },
                { name: "door", mass: expect.closeTo(8e-3, 9) as unknown, center: closeTo([0, 1, 1.5]), inertia: inertiaOfBlock(8e-3, [2, 4, 1]) },
                { name: "knob", mass: expect.closeTo(12e-3, 9) as unknown, center: closeTo([0, 4, 2.5]), inertia: inertiaOfBlock(12e-3, [2, 6, 1]) },
            ];
            expect(heavy).toEqual([ground, door, knob]);
            expect(unknown).toEqual([ground, door]);
        });

        it("should measure a part's weight once, and weigh it anew when only what it is made of changes", () => {
            // Arrange
            const document: Assembly = { schemaVersion: 1, kind: "assembly", components: [barOf("ground", 6), barOf("door", 3.5)], joints: [joined("hinge", "door", "nearBottom", "ground", "nearTop")] };
            const madeOf = (density: number): number => occt.design.build({ document, documents: [{ ...bar, materials: [{ id: "steel", density }] }] }).mechanism!.links![1]!.inertia!.zz;
            const light = madeOf(1_000_000);
            const measuring = vi.spyOn(occt.analysis.measure, "massProperties");

            // Act
            const heavy = madeOf(3_000_000);

            // Assert
            expect(measuring).not.toHaveBeenCalled();
            expect(light).toBeCloseTo(11e-3 * (5.5 * 5.5 + 4) / 12, 9);
            expect(heavy).toBeCloseTo(3 * light, 9);
        });
    });

    describe("sub-assemblies", () => {
        const HAND = { id: "hand", component: "coupler", connector: "farTop" };
        const FOOT = { id: "foot", component: "ground", connector: "nearBottom" };
        const linkage = fourBar({ connectors: [HAND, FOOT] });
        const top = (joints: Joint[], components: Component[] = []): Assembly => ({
            schemaVersion: 1, kind: "assembly",
            components: [barOf("floor", 6), { id: "unit", source: { document: LINKAGE_ID, parameters: { turn: 75 } } }, ...components],
            joints,
        });
        const stands = joined("stand", "unit", "foot", "floor", "farTop", { angle: 90, type: "revolute" });

        it("should close the loops of a sub-assembly inside it, then place it whole", () => {
            // Act
            const built = buildOf(top([stands, joined("rests", "rest", "nearBottom", "unit", "hand", { type: "fastened" })], [barOf("rest", 1)]), {}, [linkage]);

            // Assert
            const [x, y] = crossingOf(75);
            expect(saidOf(built)).toEqual([]);
            expect(placedPoint(built, "unit/rocker", [4, 0, 1])).toEqual(closeTo([6 - y, x, 3]));
            expect(placedPoint(built, "rest", [0, 0, 0])).toEqual(closeTo([6 - y, x, 4]));
        });

        it("should carry what is joined to a part moving in a sub-assembly with that part when the linkage turns", () => {
            // Arrange
            const built = buildOf(top([stands, joined("rests", "rest", "nearBottom", "unit", "hand", { type: "fastened" })], [barOf("rest", 1)]), {}, [linkage]);

            // Act
            const pose = settledAt(built.mechanism!, "unit/crankPin", 20);

            // Assert
            const rest = built.components!.find(({ path }) => path === "rest")!;
            const [x, y] = crossingOf(20);
            expect(built.mechanism!.joints.filter(({ child }) => child === "rest" || child === "unit/ground").map(({ name, type, parent }) => [name, type, parent])).toEqual([["unit/ground in place", "fastened", "unit"], ["rests", "fastened", "unit/coupler"]]);
            expect(base.point.transformPoint({ point: [0, 0, 0], transformation: [rest.world, pose.links.find(({ link }) => link === "rest")!.matrix] })).toEqual(closeTo([6 - y, x, 4]));
        });

        it("should hide the link of a sub-assembly, which has no shape of its own, so a drawing shows its parts alone", () => {
            // Act
            const { components, mechanism } = buildOf(top([stands]), {}, [linkage]);

            // Assert
            expect(components!.filter(({ part }) => part === undefined).map(({ path }) => path)).toEqual(["unit"]);
            expect(mechanism!.links!.filter(({ hidden }) => hidden)).toEqual([{ name: "unit", hidden: true }]);
            expect(mechanisms.pose({ mechanism: mechanism! }).links.filter(({ lines }) => lines.length === 0).map(({ link }) => link)).toContain("unit");
        });

        it("should hold still the part a sub-assembly is itself held by, so that what turns is the whole of it", () => {
            // Arrange
            const hung = top([joined("hang", "unit", "hand", "floor", "farTop", { flip: true })]);

            // Act
            const built = buildOf(hung, {}, [linkage]);

            // Assert
            expect(built.mechanism!.joints.map(({ name, type, parent, child }) => [name, type, parent, child])).toEqual([
                ["floor in place", "fastened", undefined, "floor"],
                ["unit/ground in place", "fastened", "unit", "unit/ground"],
                ["unit/crankPin", "fastened", "unit/ground", "unit/crank"],
                ["unit/couplerPin", "fastened", "unit/crank", "unit/coupler"],
                ["unit/rockerPin", "revolute", "unit/ground", "unit/rocker"],
                ["hang", "revolute", "floor", "unit"],
                ["unit/lastPin", "revolute", "unit/rocker", "unit/coupler"],
            ]);
            expect(mechanisms.pose({ mechanism: built.mechanism! }).closed).toBe(true);
        });

        it("should report what the loops of a sub-assembly do not allow in its own document, once however often it is placed", () => {
            // Arrange
            const cannot = fourBar({}, { rockerPin: { angle: 90, limits: { angle: [85, 95] } } });
            const twice: Assembly = { schemaVersion: 1, kind: "assembly", components: ["a", "b"].map(id => ({ id, source: { document: LINKAGE_ID, parameters: { turn: 200 } } })) };

            // Act
            const built = buildOf(twice, {}, [cannot]);

            // Assert
            expect(built.issues.map(({ path }) => path)).toEqual(["/documents/1/joints/0/angle"]);
            expect(built.issues[0]!.message).toMatch(/^the loops let "crankPin" stand at [\d.-]+, not at 200, with "rockerPin" at its limit$/);
        });

        it("should name what is wrong with a component of a sub-assembly where that document writes it, once however often it is placed", () => {
            // Arrange
            const numbered: Part = { ...bar, parts: [{ ...bar.parts![0]!, properties: { partNumber: "BAR" } }] };
            const pair: Assembly = {
                schemaVersion: 1, kind: "assembly", id: LINKAGE_ID, parameters: { none: 0 },
                components: [barOf("short", 3), barOf("long", 9, { properties: { place: "{1 / none}" } })],
            };
            const twice: Assembly = { schemaVersion: 1, kind: "assembly", components: ["a", "b"].map(id => ({ id, source: { document: LINKAGE_ID } })) };

            // Act
            const built = occt.design.build({ document: twice, documents: [numbered, pair] });

            // Assert
            expect(built.issues.map(({ path }) => path)).toEqual(["/documents/1/components/1/properties/place", "/documents/1/components/1/source/part"]);
        });
    });
});
