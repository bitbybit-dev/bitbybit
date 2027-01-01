import { describe, expect, it } from "vitest";
import { frameAt } from "../__test__/mechanisms";
import { mechanismIssues } from "./check";

type Fields = Record<string, unknown>;

const hinge = (fields: Fields = {}): Fields => ({ name: "a", type: "revolute", child: "x", frame: frameAt([0, 0, 0]), ...fields });
const second = (fields: Fields = {}): Fields => hinge({ name: "b", child: "y", parent: "x", ...fields });
const weighed = (fields: Fields): Fields => ({ joints: [hinge()], links: [{ name: "x", mass: 1, center: [0, 0, 0], ...fields }] });
const BALL = { bodies: [{ type: "revolved", profile: [[0, -1], [1, -1], [1, 1], [0, 1]], rounding: 1 }], frame: frameAt([0, 0, 0]) };
const ROD = { xx: 2, yy: 2, zz: 0, xy: 0, xz: 0, yz: 0 };

describe("checking what physics reads of a mechanism", () => {
    it.each<readonly [string, unknown]>([
        ["a motor with a force and how far it gives way, brakes and seals", { joints: [hinge({ motor: { force: 80, give: 0.5 }, damping: 2, friction: 0 }), second({ type: "slider", motor: {} })] }],
        ["a passive joint that brakes", { joints: [hinge({ passive: true, damping: 1, friction: 1 })] }],
        ["a follower that brakes", { joints: [hinge(), second({ follows: { joint: "a" }, damping: 1 })] }],
        ["a thin rod, as hard to turn as a body can be", weighed({ inertia: ROD })],
        ["a rod that lies along a diagonal", weighed({ inertia: { xx: 1, yy: 1, zz: 2, xy: -1, xz: 0, yz: 0 } })],
        ["a point mass", weighed({ inertia: { xx: 0, yy: 0, zz: 0, xy: 0, xz: 0, yz: 0 } })],
        ["a link that touches with a ball and one that touches nothing", { joints: [hinge(), second()], links: [{ name: "x", contact: [BALL], friction: 1 }, { name: "y", contact: [] }] }],
    ])("should take %s", (_, mechanism) => {
        // Act
        const issues = mechanismIssues(mechanism);

        // Assert
        expect(issues).toStrictEqual([]);
    });

    it.each<readonly [string, unknown, string, string]>([
        ["a motor that is a number", { joints: [hinge({ motor: 80 })] }, "joints[0].motor", "must be an object with the `force`"],
        ["an unknown property of a motor", { joints: [hinge({ motor: { torque: 80 } })] }, "joints[0].motor.torque", "is not a property of a motor, which has force, give"],
        ["a motor without strength", { joints: [hinge({ motor: { force: 0 } })] }, "joints[0].motor.force", "must be a finite number above 0"],
        ["a motor that gives way without a force", { joints: [hinge({ motor: { give: 1 } })] }, "joints[0].motor.give", "needs the `force`"],
        ["a motor on a follower", { joints: [hinge(), second({ follows: { joint: "a" }, motor: { force: 1 } })] }, "joints[1].motor", "give it to the joint that is followed"],
        ["a motor on a passive joint", { joints: [hinge({ passive: true, motor: { force: 1 } })] }, "joints[0].motor", "which nothing drives"],
        ["a motor on a free joint", { joints: [hinge({ type: "free", motor: { force: 1 } })] }, "joints[0].motor", "does not apply to a free joint"],
        ["brakes on a fastened joint", { joints: [hinge({ type: "fastened", damping: 1 })] }, "joints[0].damping", "does not apply to a fastened joint"],
        ["seals on a joint that closes a loop", { joints: [hinge(), second(), hinge({ name: "c", child: "y", closesLoop: true, friction: 1 })] }, "joints[2].friction", "give it to another joint of the loop"],
        ["brakes that push", { joints: [hinge({ damping: -1 })] }, "joints[0].damping", "must be a finite number, 0 or more"],
        ["a friction below none", weighed({ friction: -0.1 }), "links[0].friction", "must be a finite number, 0 or more"],
        ["an inertia that lacks a number", weighed({ inertia: { xx: 1, yy: 1, zz: 1 } }), "links[0].inertia", "must hold xx, yy, zz, xy, xz, yz"],
        ["an inertia without a mass", { joints: [hinge()], links: [{ name: "x", inertia: ROD }] }, "links[0].inertia", "needs the `mass`"],
        ["an inertia no body has", weighed({ inertia: { ...ROD, zz: 4.1 } }), "links[0].inertia", "belongs to no real body"],
        ["an inertia below nothing", weighed({ inertia: { ...ROD, zz: -0.1 } }), "links[0].inertia", "belongs to no real body"],
        ["an inertia no body has along a diagonal", weighed({ inertia: { xx: 1, yy: 1, zz: 2, xy: -1.1, xz: 0, yz: 0 } }), "links[0].inertia", "belongs to no real body"],
        ["a contact that is no list", weighed({ contact: BALL }), "links[0].contact", "must be a list of shapes"],
        ["a contact without a frame", weighed({ contact: [BALL, { ...BALL, frame: undefined }] }), "links[0].contact[1].frame", "must be a frame"],
    ])("should refuse %s", (_, mechanism, path, message) => {
        // Act
        const issues = mechanismIssues(mechanism);

        // Assert
        expect(issues).toHaveLength(1);
        expect(issues[0]).toMatchObject({ path, message: expect.stringContaining(message) as string });
    });
});
