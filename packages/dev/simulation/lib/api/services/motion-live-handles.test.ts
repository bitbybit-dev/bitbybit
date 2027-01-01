import type { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { frameAt, GRIPPER, LAMP, SIX_AXIS_ARM, TWO_LINKS } from "../../__test__/mechanisms";
import { refusal } from "../../__test__/refusal";
import { Simulation } from "../inputs";
import { SimulationService } from "../simulation-service";

const { mechanisms, motion, robots } = new SimulationService();

const { slider, cylindrical } = Simulation.jointTypeEnum;

const named = ({ handles }: Simulation.LiveMechanism): string[] => handles.map(({ kind, name }) => `${kind} ${name}`);

const CARRIAGE = mechanisms.create({
    joints: [
        mechanisms.joint({ name: "Rail", type: slider, child: "carriage", frame: frameAt([50, 0, 0], [1, 0, 0]), offsetLimits: [0, 400] }),
        mechanisms.joint({ name: "Stop", parent: "carriage", child: "stop", frame: frameAt([50, 0, 10]), angleLimits: [0, 0] }),
        mechanisms.joint({ name: "Lift", type: cylindrical, parent: "stop", child: "cup", frame: frameAt([50, 0, 40]) }),
    ],
    connectors: [
        mechanisms.connector({ name: "foot", link: "post", frame: frameAt([0, 0, 0]) }),
        mechanisms.connector({ name: "tray", link: "cup", frame: frameAt([150, 0, 40]) }),
        mechanisms.connector({ name: "rim", link: "cup", frame: frameAt([170, 0, 40]) }),
    ],
    links: [mechanisms.link({ name: "post" })],
});

describe("the handles of a live mechanism", () => {
    it("should be the tool of an arm, to move and turn, and each of its joints", () => {
        // Act
        const arm = motion.live({ mechanism: SIX_AXIS_ARM });

        // Assert
        expect(named(arm)).toEqual(["moveAndTurn tool", ...SIX_AXIS_ARM.joints.map(({ name }) => `turn ${name}`)]);
    });

    it("should be one on each link that moves, and a rail and a dial for a joint that slides and turns", () => {
        // Act
        const cart = motion.live({ mechanism: CARRIAGE });

        // Assert
        expect(named(cart)).toEqual(["move tray", "slide Rail", "turn Lift", "slide Lift"]);
    });

    it("should leave out a joint that follows another, and one that nothing drives", () => {
        // Act
        const [gripper, delta] = [GRIPPER, robots.delta({})].map(mechanism => motion.live({ mechanism }));

        // Assert
        expect(named(gripper!)).toEqual(["move left pad", "move right pad", "slide left"]);
        const passive = mechanisms.inspect({ mechanism: robots.delta({}) }).values.filter(value => value.passive).map(({ joint }) => joint);
        expect(passive).not.toEqual([]);
        expect(delta!.handles.filter(({ name }) => passive.includes(name))).toEqual([]);
    });

    it("should let the tool of a stretched arm turn, though it cannot at that moment", () => {
        // Arrange
        const mechanism = robots.sixAxisArm({});
        const straight = mechanism.joints.map(() => 0);

        // Act
        const arm = motion.live({ mechanism, values: straight, handles: Simulation.mechanismHandlesEnum.connectors });

        // Assert
        expect(named(arm)).toEqual(["moveAndTurn tool"]);
    });

    it("should leave out a connector that only turns on the spot", () => {
        // Arrange
        const table = robots.turntable({});

        // Act
        const live = motion.live({ mechanism: table });

        // Assert
        expect(named(live)).toEqual(table.joints.map(({ name }) => `turn ${name}`));
    });

    it("should be the first connector of a link that can move, whatever comes before it", () => {
        // Arrange
        const mechanism = mechanisms.create({
            joints: [mechanisms.joint({ name: "Waist", child: "arm", frame: frameAt([0, 0, 0]) })],
            connectors: [[0, 0, 30], [40, 0, 0], [60, 0, 0]].map((origin, at) => mechanisms.connector({ name: `mark ${at}`, link: "arm", frame: frameAt(origin as Base.Point3) })),
        });

        // Act
        const live = motion.live({ mechanism });

        // Assert
        expect(named(live)).toEqual(["move mark 1", "turn Waist"]);
    });

    it("should be none where nothing can move: on bars that hold each other, and past a joint without room", () => {
        // Arrange
        const bars = mechanisms.create({
            joints: [
                mechanisms.joint({ name: "left", child: "left bar", frame: frameAt([0, 0, 0]) }),
                mechanisms.joint({ name: "right", child: "right bar", frame: frameAt([10, 0, 0]) }),
                mechanisms.joint({ name: "peak", parent: "left bar", child: "right bar", frame: frameAt([5, 8, 0]), closesLoop: true }),
            ],
            connectors: [mechanisms.connector({ name: "top", link: "left bar", frame: frameAt([5, 8, 0]) })],
        });
        const locked = mechanisms.create({
            joints: [mechanisms.joint({ name: "Stop", child: "arm", frame: frameAt([0, 0, 0]), angleLimits: [0, 0] })],
            connectors: [mechanisms.connector({ name: "end", link: "arm", frame: frameAt([20, 0, 0]) })],
        });

        // Act
        const lives = [bars, locked].map(mechanism => motion.live({ mechanism }));

        // Assert
        expect(lives.map(named)).toEqual([[], []]);
    });

    it("should be none once the mechanism is disposed of", () => {
        // Arrange
        const arm = motion.live({ mechanism: SIX_AXIS_ARM });

        // Act
        arm.dispose();

        // Assert
        expect(arm.handles).toEqual([]);
    });

    it.each([
        [Simulation.mechanismHandlesEnum.connectors, ["move tray"]],
        [Simulation.mechanismHandlesEnum.joints, ["slide Rail", "turn Lift", "slide Lift"]],
        [Simulation.mechanismHandlesEnum.none, []],
    ])("should be only the %s when that is asked for", (handles, expected) => {
        // Act
        const cart = motion.live({ mechanism: CARRIAGE, handles });

        // Assert
        expect(named(cart)).toEqual(expected);
    });

    it("should be the named ones, also a second connector on a link", () => {
        // Act
        const cart = motion.live({ mechanism: CARRIAGE, handleNames: ["Rail", "rim"] });

        // Assert
        expect(named(cart)).toEqual(["move rim", "slide Rail"]);
    });

    it("should stand on their connectors, or beside them where that is asked for, and joints keep theirs", () => {
        // Arrange
        const handleOffset: Base.Vector3 = [0, 30, 0];

        // Act
        const [on, beside] = [motion.live({ mechanism: CARRIAGE }), motion.live({ mechanism: CARRIAGE, handleOffset })];
        handleOffset[1] = 99;

        // Assert
        const offsetsOf = ({ handles }: Simulation.LiveMechanism): unknown[] => handles.map(({ offset }) => offset);
        expect(offsetsOf(on)).toEqual([[0, 0, 0], undefined, undefined, undefined]);
        expect(offsetsOf(beside)).toEqual([[0, 30, 0], undefined, undefined, undefined]);
    });

    it("should pull the connector itself, wherever its handle stands", () => {
        // Arrange
        const arm = motion.live({ mechanism: SIX_AXIS_ARM, handleOffset: [0, 200, 0] });
        const { origin } = arm.pose.connectors.find(({ name }) => name === "tool")!.frame;

        // Act
        const { value } = arm.describe("tool.position")!;

        // Assert
        expect(value).toEqual(origin);
    });

    it.each([["two numbers", [0, 1]], ["a number that is none", [0, NaN, 0]]])("should refuse an offset of %s", (_, offset) => {
        // Act
        const refused = refusal(() => motion.live({ mechanism: CARRIAGE, handleOffset: offset as Base.Vector3 }));

        // Assert
        expect(refused).toMatchObject({ property: "handleOffset", message: expect.stringContaining("an offset of three finite numbers") });
    });

    it("should be none for a mechanism of which nothing is held by hand", () => {
        // Act
        const cart = motion.live({ mechanism: CARRIAGE, handleNames: [] });

        // Assert
        expect(named(cart)).toEqual([]);
    });

    it.each([
        ["an unknown name", CARRIAGE, "wheel", "`handleNames` names `wheel`, which is no connector and no joint that can be moved by hand: there are `foot`, `tray`, `rim`, `Rail`, `Lift`."],
        ["a joint that cannot move", CARRIAGE, "Stop", "`handleNames` names `Stop`"],
        ["a link", TWO_LINKS, "base", "`handleNames` names `base`"],
    ])("should refuse %s", (_, mechanism, name, message) => {
        // Act
        const refused = refusal(() => motion.live({ mechanism, handleNames: [name] }));

        // Assert
        expect(refused).toMatchObject({ property: "handleNames", message: expect.stringContaining(message) });
    });

    it("should each have the values that its control changes", () => {
        // Arrange
        const lives = [SIX_AXIS_ARM, CARRIAGE, LAMP, robots.humanoid({}), robots.delta({})].map(mechanism => motion.live({ mechanism }));
        const keysOf: Readonly<Record<Simulation.MechanismHandle["kind"], readonly string[]>> = {
            move: ["position"], moveAndTurn: ["position", "turn"], turn: ["angle"], slide: ["offset"],
        };

        // Act
        const missing = lives.flatMap(live => live.handles.flatMap(({ kind, name }) => keysOf[kind].filter(key => live.describe(`${name}.${key}`) === undefined)));

        // Assert
        expect(missing).toEqual([]);
    });
});
