import { describe, expect, it } from "vitest";
import { FOUR_BAR, frameAt, GRIPPER, LAMP, SIX_AXIS_ARM, TWO_LINKS } from "../__test__/mechanisms";
import { mechanismIssues } from "./check";

type Fields = Record<string, unknown>;

const SHAPE = { file: "x.glb", frame: frameAt([0, 0, 0]) };

const hinge = (fields: Fields = {}): Fields => ({ name: "a", type: "revolute", child: "x", frame: frameAt([0, 0, 0]), ...fields });
const second = (fields: Fields = {}): Fields => hinge({ name: "b", child: "y", parent: "x", ...fields });

const row = (count: number, type: string): Fields[] => Array.from({ length: count }, (_, at) => hinge({ name: `j${at}`, type, child: `l${at}`, parent: at === 0 ? undefined : `l${at - 1}` }));

describe("checking a mechanism", () => {
    it("should take thousands of joints that move and any number that are fastened, and say when more move than can be worked out", () => {
        // Arrange
        const [most, fastened] = [row(5000, "revolute"), row(5001, "fastened").map(joint => ({ ...joint, name: `fastened ${String(joint["name"])}`, child: `fastened ${String(joint["child"])}`, parent: "l0" }))];

        // Act
        const [taken, refused] = [mechanismIssues({ joints: [...most, ...fastened] }), mechanismIssues({ joints: row(5001, "revolute") })];

        // Assert
        expect(taken).toEqual([]);
        expect(refused).toEqual([{ path: "joints", message: "hold 5001 that move; 5000 are the most" }]);
    });

    it("should find nothing wrong with mechanisms of every kind", () => {
        // Act & Assert
        [TWO_LINKS, SIX_AXIS_ARM, FOUR_BAR, GRIPPER, LAMP].forEach(mechanism => expect(mechanismIssues(mechanism)).toEqual([]));
    });

    it.each<readonly [string, unknown, string, string]>([
        ["something else than an object", [1], "", "must be an object with a list of `joints`"],
        ["no joints", {}, "joints", "must be a list of joints"],
        ["a joint that is a number", { joints: [4] }, "joints[0]", "must be an object"],
        ["an unknown property", { joints: [hinge()], conectors: [] }, "conectors", "is not a property of a mechanism, which has schemaVersion, joints, connectors, links"],
        ["a mechanism written for a later version", { schemaVersion: 2, bodies: [], joints: [hinge({ type: "universal" })] }, "schemaVersion", "is 2, newer than this version of the package reads: it reads 1"],
        ["a version that is text", { schemaVersion: "1", joints: [hinge()] }, "schemaVersion", "must be 1, or be left out"],
        ["an unknown property of a joint", { joints: [hinge({ limit: [0, 1] })] }, "joints[0].limit", "is not a property of a joint"],
        ["a joint without a name", { joints: [hinge({ name: "" })] }, "joints[0].name", "must be a name"],
        ["a joint without a link", { joints: [hinge({ child: undefined })] }, "joints[0].child", "must name the link the joint moves"],
        ["an unknown type", { joints: [hinge({ type: "hinge" })] }, "joints[0].type", "must be one of fastened, revolute, slider, cylindrical, planar, ball, free"],
        ["two joints of one name", { joints: [hinge(), second({ name: "a" })] }, "joints[1].name", "is `a`, which another joint has already"],
        ["a frame without a direction", { joints: [hinge({ frame: { origin: [0, 0, 0], normal: [0, 0, 1] } })] }, "joints[0].frame", "must be a frame"],
        ["a frame without a normal's length", { joints: [hinge({ frame: { ...frameAt([0, 0, 0]), normal: [0, 0, 0] } })] }, "joints[0].frame.normal", "has no length"],
        ["a frame with its direction along the normal", { joints: [hinge({ frame: { ...frameAt([0, 0, 0]), direction: [0, 0, 2] } })] }, "joints[0].frame.direction", "runs along the normal"],
        ["an angle that is text", { joints: [hinge({ angle: "30" })] }, "joints[0].angle", "must be a finite number"],
        ["a joint between one link and itself", { joints: [hinge({ parent: "x" })] }, "joints[0].parent", "is the link the joint moves"],
        ["a carrier nothing moves", { joints: [second()] }, "joints[0].parent", "names `x`, which no joint moves"],
        ["a carrier that is a number", { joints: [hinge({ parent: 3 })] }, "joints[0].parent", "must name the link that carries the joint"],
        ["a link moved twice", { joints: [hinge(), second({ child: "x", parent: undefined })] }, "joints[1].child", "is `x`, which the joint `a` moves already"],
        ["a loop closed on a link nothing moves", { joints: [hinge(), second({ closesLoop: true })] }, "joints[1].child", "is `y`, which no other joint moves"],
        ["joints that hang on each other", { joints: [hinge({ parent: "y" }), second()] }, "joints[0]", "hangs on a ring of joints that nothing carries: `a`, `b`"],
        ["limits the wrong way round", { joints: [hinge({ limits: { angle: [90, 0] } })] }, "joints[0].limits.angle", "must be the least and the most it may be"],
        ["limits that are a list", { joints: [hinge({ limits: [0, 90] })] }, "joints[0].limits", "must be an object"],
        ["a limit of another kind of joint", { joints: [hinge({ limits: { offset: [0, 1] } })] }, "joints[0].limits.offset", "does not apply to a revolute joint, which can limit angle"],
        ["a limit on a fastened joint", { joints: [hinge({ type: "fastened", limits: { angle: [0, 1] } })] }, "joints[0].limits.angle", "does not apply: a fastened joint does not move"],
        ["a swing past half a turn", { joints: [hinge({ type: "ball", limits: { swing: 200 } })] }, "joints[0].limits.swing", "must be a number of degrees from 0 to 180"],
        ["limits on a joint that closes a loop", { joints: [hinge(), second(), hinge({ name: "c", child: "y", closesLoop: true, limits: { angle: [0, 1] } })] }, "joints[2].limits", "does not apply to a joint that closes a loop"],
        ["a place on a joint that closes a loop", { joints: [hinge(), second(), hinge({ name: "c", child: "y", type: "planar", closesLoop: true, x: 2 })] }, "joints[2].x", "does not apply to a joint that closes a loop, which has no value of its own"],
        ["a place on a joint that only turns", { joints: [hinge({ x: 2 })] }, "joints[0].x", "does not apply to a revolute joint, which moves by angle"],
        ["an offset on a joint that only turns", { joints: [hinge({ offset: 2 })] }, "joints[0].offset", "does not apply to a revolute joint, which moves by angle"],
        ["an angle on a joint that only slides", { joints: [hinge({ type: "slider", angle: 30 })] }, "joints[0].angle", "does not apply to a slider joint, which moves by offset"],
        ["an angle on a joint that closes a loop", { joints: [hinge(), second(), hinge({ name: "c", child: "y", closesLoop: true, angle: 30 })] }, "joints[2].angle", "does not apply to a joint that closes a loop, which has no value of its own"],
        ["a loop marked with text", { joints: [hinge({ closesLoop: "yes" })] }, "joints[0].closesLoop", "must be true or false"],
        ["a link hidden by text", { joints: [hinge()], links: [{ name: "x", hidden: "yes" }] }, "links[0].hidden", "must be true or false"],
        ["a hidden link with a shape", { joints: [hinge()], links: [{ name: "x", hidden: true, shape: SHAPE }] }, "links[0].hidden", "does not apply to a link with a shape or an add-on, which would be neither drawn nor checked for collisions"],
        ["a hidden link with an add-on", { joints: [hinge()], links: [{ name: "x", hidden: true, addOns: [{ ...SHAPE, name: "lamp" }] }] }, "links[0].hidden", "does not apply to a link with a shape or an add-on"],
        ["a joint that is passive by a number", { joints: [hinge({ passive: 1 })] }, "joints[0].passive", "must be true or false"],
        ["a passive joint that closes a loop", { joints: [hinge(), second(), hinge({ name: "c", child: "y", closesLoop: true, passive: true })] }, "joints[2].passive", "does not apply to a joint that closes a loop"],
        ["a passive joint that follows another", { joints: [hinge(), second({ follows: { joint: "a" }, passive: true })] }, "joints[1].passive", "does not apply to a joint that follows another"],
        ["a joint too far away to measure", { joints: [hinge({ frame: frameAt([1e200, 0, 0]) })] }, "joints[0].frame.origin", "lies too far away: no number of it may be beyond 1e+100"],
        ["a joint that follows nothing", { joints: [hinge({ follows: {} })] }, "joints[0].follows", "must name the `joint` it follows"],
        ["a joint that follows an unknown one", { joints: [hinge({ follows: { joint: "z" } })] }, "joints[0].follows.joint", "names `z`, which is no joint of the mechanism"],
        ["a joint that follows a ball", { joints: [hinge({ type: "ball" }), second({ follows: { joint: "a" } })] }, "joints[1].follows.joint", "has no single value to follow"],
        ["a ball that follows a joint", { joints: [hinge(), second({ type: "ball", follows: { joint: "a" } })] }, "joints[1].follows", "only a revolute or slider joint can follow another"],
        ["a joint that follows a follower", { joints: [hinge(), second({ follows: { joint: "a" } }), second({ name: "c", child: "z", follows: { joint: "b" } })] }, "joints[2].follows.joint", "which follows a joint itself"],
        ["a joint that follows itself", { joints: [hinge({ follows: { joint: "a" } })] }, "joints[0].follows.joint", "which follows a joint itself"],
        ["a joint and its follower with no value in common", { joints: [hinge({ limits: { angle: [0, 20] } }), second({ limits: { angle: [50, 90] }, follows: { joint: "a", ratio: 2 } })] }, "joints[0]", "has no value at which the joints that follow it, `b`, keep their limits too"],
        ["a follower held still outside its own limits", { joints: [hinge(), second({ limits: { angle: [50, 90] }, follows: { joint: "a", ratio: 0, shift: 10 } })] }, "joints[0]", "has no value at which"],
        ["connectors that are no list", { joints: [hinge()], connectors: {} }, "connectors", "must be a list of connectors"],
        ["a connector on an unknown link", { joints: [hinge()], connectors: [{ name: "c", link: "q", frame: frameAt([0, 0, 0]) }] }, "connectors[0].link", "names `q`, which is no link of the mechanism"],
        ["a connector on no link", { joints: [hinge()], connectors: [{ name: "c", frame: frameAt([0, 0, 0]) }] }, "connectors[0].link", "must name the link the connector is on"],
        ["a connector without a name", { joints: [hinge()], connectors: [{ link: "x", frame: frameAt([0, 0, 0]) }] }, "connectors[0].name", "must be a name"],
        ["widths in no list", { joints: [hinge()], connectors: [{ name: "c", link: "x", frame: frameAt([0, 0, 0]), fingers: { joint: "a", table: 7 } }] }, "connectors[0].fingers.table", "must be two or more pairs of a width and a value"],
        ["a single width", { joints: [hinge()], connectors: [{ name: "c", link: "x", frame: frameAt([0, 0, 0]), fingers: { joint: "a", table: [[0, 1]] } }] }, "connectors[0].fingers.table", "must be two or more pairs of a width and a value"],
        ["a width without a value", { joints: [hinge()], connectors: [{ name: "c", link: "x", frame: frameAt([0, 0, 0]), fingers: { joint: "a", table: [[0, 1], [2]] } }] }, "connectors[0].fingers.table", "must be two or more pairs of a width and a value"],
        ["a width below nothing", { joints: [hinge()], connectors: [{ name: "c", link: "x", frame: frameAt([0, 0, 0]), fingers: { joint: "a", table: [[-1, 0], [2, 3]] } }] }, "connectors[0].fingers.table", "must be two or more pairs of a width and a value"],
        ["widths that fall", { joints: [hinge()], connectors: [{ name: "c", link: "x", frame: frameAt([0, 0, 0]), fingers: { joint: "a", table: [[2, 0], [1, 3]] } }] }, "connectors[0].fingers.table", "must be two or more pairs of a width and a value"],
        ["two values for one width", { joints: [hinge()], connectors: [{ name: "c", link: "x", frame: frameAt([0, 0, 0]), fingers: { joint: "a", table: [[1, 0], [1, 3]] } }] }, "connectors[0].fingers.table", "must be two or more pairs of a width and a value"],
        ["fingers that turn back", { joints: [hinge()], connectors: [{ name: "c", link: "x", frame: frameAt([0, 0, 0]), fingers: { joint: "a", table: [[0, 0], [1, 3], [2, 1]] } }] }, "connectors[0].fingers.table", "has values that turn back"],
        ["one value for two widths", { joints: [hinge()], connectors: [{ name: "c", link: "x", frame: frameAt([0, 0, 0]), fingers: { joint: "a", table: [[0, 3], [1, 3]] } }] }, "connectors[0].fingers.table", "has values that turn back"],
        ["a table beside a ratio", { joints: [hinge()], connectors: [{ name: "c", link: "x", frame: frameAt([0, 0, 0]), fingers: { joint: "a", table: [[0, 0], [1, 3]], ratio: 2 } }] }, "connectors[0].fingers.table", "takes the place of `ratio` and `shift`; leave them out"],
        ["tips behind in no list", { joints: [hinge()], connectors: [{ name: "c", link: "x", frame: frameAt([0, 0, 0]), fingers: { joint: "a", behind: 7 } }] }, "connectors[0].fingers.behind", "must be two or more pairs of a width and a distance"],
        ["tips behind at a single width", { joints: [hinge()], connectors: [{ name: "c", link: "x", frame: frameAt([0, 0, 0]), fingers: { joint: "a", behind: [[0, 1]] } }] }, "connectors[0].fingers.behind", "must be two or more pairs of a width and a distance"],
        ["a width without a distance", { joints: [hinge()], connectors: [{ name: "c", link: "x", frame: frameAt([0, 0, 0]), fingers: { joint: "a", behind: [[0, 1], [2]] } }] }, "connectors[0].fingers.behind", "must be two or more pairs of a width and a distance"],
        ["widths that fall, of tips behind", { joints: [hinge()], connectors: [{ name: "c", link: "x", frame: frameAt([0, 0, 0]), fingers: { joint: "a", behind: [[2, 0], [1, 3]] } }] }, "connectors[0].fingers.behind", "must be two or more pairs of a width and a distance"],
        ["two connectors of one name", { joints: [hinge()], connectors: [{ name: "c", link: "x", frame: frameAt([0, 0, 0]) }, { name: "c", link: "x", frame: frameAt([0, 0, 0]) }] }, "connectors[1].name", "which another connector has already"],
        ["a link without a name", { joints: [hinge()], links: [{ mass: 1, center: [0, 0, 0] }] }, "links[0].name", "must be the name the joints use"],
        ["a link no joint or connector names, so that its mass would count for nothing", { joints: [hinge()], links: [{ name: "X", mass: 5, center: [0, 0, 0] }] }, "links[0].name", "is `X`, which no joint and no connector names"],
        ["a mass below nothing", { joints: [hinge()], links: [{ name: "x", mass: -1, center: [0, 0, 0] }] }, "links[0].mass", "must be a finite number, 0 or more"],
        ["a mass without its middle", { joints: [hinge()], links: [{ name: "x", mass: 1 }] }, "links[0].center", "is missing"],
        ["a middle that is no point", { joints: [hinge()], links: [{ name: "x", mass: 1, center: [0, 0] }] }, "links[0].center", "must be a point"],
    ])("should name %s", (_, mechanism, path, message) => {
        // Act
        const issues = mechanismIssues(mechanism);

        // Assert
        expect(issues).toHaveLength(1);
        expect(issues[0]!.path).toBe(path);
        expect(issues[0]!.message).toContain(message);
    });

    it("should take an angle or an offset of 0 on any joint, as what is left out is 0", () => {
        // Act
        const issues = mechanismIssues({ joints: [hinge({ angle: 0, offset: 0 })] });

        // Assert
        expect(issues).toEqual([]);
    });

    it("should take a limit that is left undefined as none", () => {
        // Act
        const issues = mechanismIssues({ joints: [hinge({ limits: { angle: undefined, offset: undefined, speed: 90 } })] });

        // Assert
        expect(issues).toEqual([]);
    });

    it("should let a joint and its follower share a single value", () => {
        // Act & Assert
        expect(mechanismIssues({ joints: [hinge({ limits: { angle: [0, 20] } }), second({ limits: { angle: [40, 90] }, follows: { joint: "a", ratio: 2 } })] })).toEqual([]);
    });

    it("should name every joint of a long ring once", () => {
        // Act
        const issues = mechanismIssues({ joints: [hinge({ parent: "z" }), second(), second({ name: "c", child: "z", parent: "y" }), second({ name: "d", child: "w", parent: "z" })] });

        // Assert
        expect(issues).toHaveLength(1);
        expect(issues[0]!.message).toContain("`a`, `c`, `b`");
    });

    it("should stop listing after a hundred issues", () => {
        // Act & Assert
        expect(mechanismIssues({ joints: Array.from({ length: 200 }, () => hinge({ type: "none" })) })).toHaveLength(100);
    });
});
