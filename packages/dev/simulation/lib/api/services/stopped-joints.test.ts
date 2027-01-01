import { describe, expect, it, vi } from "vitest";
import { FOUR_BAR, frameAt, LAMP, TWO_LINKS } from "../../__test__/mechanisms";
import { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

const { mechanisms, motion, robots, tools } = new SimulationService();

const stoppedIn = ({ joints }: Simulation.MechanismPose): string[] => joints.filter(({ stopped }) => stopped).map(({ name }) => name);

describe("a joint its limit holds back", () => {
    it("should be told in a pose asked to go further than its limits, not in one that stands at them", () => {
        // Arrange
        const { values } = mechanisms.inspect({ mechanism: LAMP });
        const most = values.map(({ most: end, modelled }) => end ?? modelled);
        const limited = values.findIndex(({ most: end }) => end !== undefined);

        // Act
        const at = mechanisms.pose({ mechanism: LAMP, values: most });
        const beyond = mechanisms.pose({ mechanism: LAMP, values: most.map((value, index) => (index === limited ? value + 5 : value)) });

        // Assert
        expect(stoppedIn(at)).toEqual([]);
        expect(stoppedIn(beyond)).toEqual([values[limited]!.joint]);
        expect(beyond.values).toEqual(at.values);
    });

    it("should be told of a ball swung too far", () => {
        // Arrange
        const mechanism = mechanisms.create({ joints: [mechanisms.joint({ name: "neck", type: Simulation.jointTypeEnum.ball, child: "head", frame: frameAt([0, 0, 0]), swingLimit: 40 })] });

        // Act & Assert
        expect(stoppedIn(mechanisms.pose({ mechanism, values: [24, 32, 0] }))).toEqual([]);
        expect(stoppedIn(mechanisms.pose({ mechanism, values: [27, 36, 0] }))).toEqual(["neck"]);
    });

    it("should be told while a live mechanism is pulled further than it goes, and no more once it is back", () => {
        // Arrange
        const mechanism = mechanisms.create({ joints: [mechanisms.joint({ name: "door hinge", child: "door", frame: frameAt([0, 0, 0]), angleLimits: [0, 90] })] });
        const live = motion.live({ mechanism });

        // Act
        live.preview({ "door hinge.angle": 120 });
        const pulled = stoppedIn(live.pose);
        live.preview({ "door hinge.angle": 90 });
        const at = stoppedIn(live.pose);
        live.dispose();

        // Assert
        expect(pulled).toEqual(["door hinge"]);
        expect(at).toEqual([]);
    });

    it("should tell who listens to a live mechanism when nothing but that changes", () => {
        // Arrange
        const mechanism = mechanisms.create({ joints: [mechanisms.joint({ name: "door hinge", child: "door", frame: frameAt([0, 0, 0]), angle: 90, angleLimits: [0, 90] })] });
        const live = motion.live({ mechanism });
        live.standAt([90]);
        const changed = vi.fn();
        live.subscribe(changed);

        // Act
        const told = [90, 120, 130].map(angle => {
            live.standAt([angle]);
            return [changed.mock.calls.length, live.pose.values];
        });
        live.dispose();

        // Assert
        expect(told).toEqual([[0, [90]], [1, [90]], [1, [90]]]);
    });
});

describe("the joints that keep a mechanism from its targets", () => {
    const handAt = (point: [number, number, number]): Simulation.MechanismTarget => mechanisms.pointTarget({ connector: "hand", point });
    const limited = (mechanism: Simulation.Mechanism, name: string, angleLimits: [number, number]): Simulation.Mechanism => mechanisms.create({
        ...mechanism, joints: mechanism.joints.map(joint => (joint.name === name ? { ...joint, limits: { angle: angleLimits } } : joint)),
    });

    it("should be the one that would have to go on, and not one a longer arm would need no more of", () => {
        // Arrange
        const mechanism = limited(TWO_LINKS, "elbow", [0, 90]);

        // Act
        const folded = mechanisms.reach({ mechanism, targets: [handAt([20, 0, 0])], values: [0, 45] });
        const stretched = mechanisms.reach({ mechanism, targets: [handAt([200, 0, 0])], values: [0, 45] });

        // Assert
        expect(folded).toMatchObject({ reached: false, atLimits: ["elbow"], stopped: ["elbow"], message: expect.stringContaining("with `elbow` at its limit") });
        expect(stretched).toMatchObject({ reached: false, atLimits: ["elbow"], stopped: [] });
        expect(stretched.message).not.toContain("elbow");
    });

    it("should not be the finger of an open gripper on an arm that is too short", () => {
        // Arrange
        const mechanism = mechanisms.mount({ mechanism: robots.sixAxisArm({}), connector: "tool", mounted: tools.gripper({}), prefix: "gripper " });
        const values = mechanisms.inspect({ mechanism }).values.map(({ kind, modelled, most }) => (kind === "offset" ? most! : modelled));

        // Act
        const { reached, atLimits, stopped } = mechanisms.reach({ mechanism, targets: [mechanisms.pointTarget({ connector: "gripper tcp", point: [5000, 0, 5000] })], values });

        // Assert
        expect(reached).toBe(false);
        expect(atLimits.some(name => name.startsWith("gripper"))).toBe(true);
        expect(stopped.some(name => name.startsWith("gripper"))).toBe(false);
    });

    it("should be none of them once the targets are met", () => {
        // Arrange
        const mechanism = limited(TWO_LINKS, "elbow", [0, 90]);

        // Act
        const { reached, atLimits, stopped } = mechanisms.reach({ mechanism, targets: [handAt([60, 50, 0])], values: [0, 45] });

        // Assert
        expect({ reached, atLimits, stopped }).toEqual({ reached: true, atLimits: ["elbow"], stopped: [] });
    });

    it("should not be one that a target which must hold keeps where it is", () => {
        // Arrange
        const mechanism = limited(TWO_LINKS, "shoulder", [0, 90]);
        const knee = mechanisms.connector({ name: "knee", link: "upper arm", frame: frameAt([60, 0, 0]) });
        const held = mechanisms.create({ ...mechanism, connectors: [...mechanism.connectors ?? [], knee] });
        const targetsOf = (must: boolean): Simulation.MechanismTarget[] => [mechanisms.pointTarget({ connector: "knee", point: [0, 60, 0], must }), handAt([-80, 0, 0])];

        // Act
        const told = [true, false].map(must => mechanisms.reach({ mechanism: held, targets: targetsOf(must), values: [80, 10] }));

        // Assert
        expect(told.map(({ reached, atLimits, stopped }) => ({ reached, atLimits, stopped }))).toEqual([
            { reached: false, atLimits: ["shoulder"], stopped: [] },
            { reached: false, atLimits: ["shoulder"], stopped: ["shoulder"] },
        ]);
    });

    it.each([100, 200, 500, 2000])("should be told of one arm while the other is asked to go to %d", far => {
        // Arrange
        const mechanism = mechanisms.create({
            joints: [
                mechanisms.joint({ name: "left", child: "left arm", frame: frameAt([0, 0, 0]) }),
                mechanisms.joint({ name: "right", child: "right arm", frame: frameAt([0, 100, 0]), angleLimits: [0, 30] }),
            ],
            connectors: [
                mechanisms.connector({ name: "left hand", link: "left arm", frame: frameAt([100, 0, 0]) }),
                mechanisms.connector({ name: "right hand", link: "right arm", frame: frameAt([100, 100, 0]) }),
            ],
        });
        const targets = [mechanisms.pointTarget({ connector: "left hand", point: [far, 0, 0] }), mechanisms.pointTarget({ connector: "right hand", point: [84, 154, 0] })];

        // Act
        const { reached, stopped } = mechanisms.reach({ mechanism, targets, values: [0, 10] });

        // Assert
        expect({ reached, stopped }).toEqual({ reached: false, stopped: ["right"] });
    });

    it.each([[1, 1], [1, 20], [1, 200], [1000, 20]])("should be a short tool on a long rail as well, in units of %d with a rail of %d", (scale, length) => {
        // Arrange
        const mechanism = mechanisms.create({
            joints: [
                mechanisms.joint({ name: "rail", type: Simulation.jointTypeEnum.slider, child: "cart", frame: { origin: [0, 0, 0], normal: [1, 0, 0], direction: [0, 1, 0] }, offsetLimits: [0, length * scale] }),
                mechanisms.joint({ name: "wrist", parent: "cart", child: "tool", frame: frameAt([0, 0, 0]), angleLimits: [0, 45] }),
            ],
            connectors: [mechanisms.connector({ name: "tip", link: "tool", frame: frameAt([0.1 * scale, 0, 0]) }), mechanisms.connector({ name: "end", link: "floor", frame: frameAt([length * scale, 0, 0]) })],
            links: [mechanisms.link({ name: "floor" })],
        });

        // Act
        const { reached, stopped } = mechanisms.reach({ mechanism, targets: [mechanisms.pointTarget({ connector: "tip", point: [0, 0.1 * scale, 0] })], values: [0, 20] });

        // Assert
        expect({ reached, stopped }).toEqual({ reached: false, stopped: ["rail", "wrist"] });
    });

    it("should each bring the target nearer once its limit is moved, while the tool keeps pointing as it must", () => {
        // Arrange
        const ends = [[-90, 60], [-170, -20], [10, 140], [-80, 45], [-100, 35], [-60, 120]] as [number, number][];
        const arm = robots.universalRobots({});
        const armWith = (limits: [number, number][]): Simulation.Mechanism => mechanisms.create({ ...arm, joints: arm.joints.map((joint, at) => ({ ...joint, limits: { angle: limits[at]! } })) });
        const mechanism = armWith(ends);
        const reaches = Array.from({ length: 64 }, (_, at) => ({
            start: ends.map(limits => limits[Math.floor(at / 2 ** ends.indexOf(limits)) % 2]!),
            point: [0, 1, 2].map(axis => Math.cos(at * (axis + 1) + axis)) as [number, number, number],
        }));

        // Act
        const nearer = reaches.flatMap(({ start, point }) => {
            const { normal } = mechanisms.pose({ mechanism, values: start }).connectors.find(({ name }) => name === "tool")!.frame;
            const targets = [mechanisms.directionTarget({ connector: "tool", direction: normal, must: true }), mechanisms.pointTarget({ connector: "tool", point })];
            const here = mechanisms.reach({ mechanism, targets, values: start });
            return here.stopped.map(name => {
                const moved = armWith(ends.map(([least, most], at) => (arm.joints[at]!.name === name ? [least - 2, most + 2] : [least, most])));
                return here.targets[1]!.distance - mechanisms.reach({ mechanism: moved, targets, values: here.values }).targets[1]!.distance;
            });
        });

        // Assert
        expect(nearer.length).toBeGreaterThan(reaches.length / 2);
        expect(Math.min(...nearer)).toBeGreaterThan(0);
    });

    it("should be a ball that would have to swing further", () => {
        // Act
        const { reached, stopped } = mechanisms.reach({ mechanism: LAMP, targets: [mechanisms.pointTarget({ connector: "bulb", point: [100, 0, 50] })] });

        // Assert
        expect({ reached, stopped }).toEqual({ reached: false, stopped: ["neck"] });
    });

    it("should be the joint inside a loop that lets the driven one go no further, in the pose too", () => {
        // Arrange
        const passive = mechanisms.create({ ...FOUR_BAR, joints: FOUR_BAR.joints.map(joint => (joint.name === "crank" || joint.closesLoop === true ? joint : { ...joint, passive: true })) });
        const mechanism = limited(passive, "coupling", [-20, 20]);

        // Act
        const turned = [60, 5].map(crank => stoppedIn(mechanisms.pose({ mechanism, values: [crank, 0, 0] })));

        // Assert
        expect(turned).toEqual([["coupling"], []]);
    });

    it("should be told in the pose of a loop that cannot close", () => {
        // Arrange
        const mechanism = limited(limited(limited(FOUR_BAR, "rocker", [-1, 1]), "coupling", [-1, 1]), "crank", [60, 61]);

        // Act
        const pose = mechanisms.pose({ mechanism, values: [60, 0, 0] });

        // Assert
        expect(pose.closed).toBe(false);
        expect(stoppedIn(pose)).toContain("crank");
    });
});
