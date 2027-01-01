import type { InputError } from "@bitbybit-dev/base";
import { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { Y, Z } from "../../__test__/mechanisms";
import { base } from "../../kinematics/geometry";
import type { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

const { leftHanded, rightHanded } = Base.coordinateSystemEnum;
const [left, right] = [leftHanded, rightHanded].map(coordinateSystem => new SimulationService({ settings: () => ({ coordinateSystem }) })) as [SimulationService, SimulationService];

const FILE = "linkage.glb";
const X: Base.Vector3 = [1, 0, 0];

const frameAt = (origin: Base.Point3, normal: Base.Vector3, direction: Base.Vector3): Base.Frame => ({ origin, normal, direction });

const TURNS = { turnX: 20, turnY: -35, turnZ: 10 };

const exported = right.mechanisms.create({
    unit: Base.unitOfLengthEnum.millimetre,
    joints: [
        { name: "stand in place", type: "fastened", child: "stand", frame: frameAt([0, 0, 0], Y, X) },
        { name: "hinge", type: "revolute", parent: "stand", child: "arm", frame: frameAt([10, 20, 30], Z, X), angle: 25, limits: { angle: [-40, 80] } },
        { name: "quill", type: "cylindrical", parent: "arm", child: "quill/pin", frame: frameAt([40, 20, 35], [0.6, 0, 0.8], Y), angle: 15, offset: 4, limits: { angle: [-10, 60], offset: [0, 9] } },
        { name: "table", type: "planar", child: "table", frame: frameAt([0, -5, 60], Y, X), x: 3, y: -7, angle: 12, limits: { x: [-20, 30], y: [-15, 5], angle: [-90, 45] } },
        { name: "socket", type: "ball", parent: "table", child: "stick", frame: frameAt([5, 0, 60], [0, 0.8, 0.6], X), ...TURNS, limits: { swing: 70 } },
        { name: "loose", type: "free", child: "cloth", frame: frameAt([-9, 4, 2], X, Z), x: 1, y: 2, z: 3, ...TURNS },
    ],
    connectors: [right.mechanisms.connector({ name: "tip", link: "quill/pin", frame: frameAt([60, 25, 40], X, Z) }), right.mechanisms.connector({ name: "end", link: "stick", frame: frameAt([5, 30, 70], Y, Z) }), right.mechanisms.connector({ name: "corner", link: "cloth", frame: frameAt([-9, 14, 12], Y, Z) })],
    links: [{ name: "arm", mass: 2, center: [20, 20, 32] }],
});

const VALUES = [70, 45, 8, -11, 3, -60, -30, 15, 25, -4, 6, 1, 12, 40, -8];

const mirrored = ([x, y, z]: Base.Point3): Base.Point3 => [x, y, -z];

const near = (point: readonly number[]): unknown[] => point.map(part => expect.closeTo(part, 9));

const seen = ({ connectors, joints }: Simulation.MechanismPose, shown: (point: Base.Point3) => Base.Point3 = point => point): unknown[] =>
    [...connectors.map(({ frame: { origin, normal, direction } }) => [origin, normal, direction].map(part => near(shown(part)))), ...joints.map(({ frame: { origin } }) => near(shown(origin)))];

const values = ({ connectors, joints }: Simulation.MechanismPose): unknown[] => [...connectors.map(({ frame: { origin, normal, direction } }) => [origin, normal, direction]), ...joints.map(({ frame: { origin } }) => origin)];

describe("a mechanism made from a design", () => {
    it.each([["as designed", undefined], ["with every joint moved", VALUES]])("should stand as the design does in a right-handed scene and turned over in a left-handed one, %s", (_, moved) => {
        // Act
        const [there, here] = [left, right].map(({ mechanisms }) => mechanisms.fromDesign({ mechanism: exported }));

        // Assert
        const designed = right.mechanisms.pose({ mechanism: exported, ...(moved === undefined ? {} : { values: moved }) });
        const [shown, plain] = [there!, here!].map(mechanism => left.mechanisms.pose({ mechanism, ...(moved === undefined ? {} : { values: right.mechanisms.inspect({ mechanism }).values.map(({ joint, kind }) => sameValue(mechanism === there, joint, kind, moved)) }) }));
        expect(values(plain!)).toEqual(seen(designed));
        expect(values(shown!)).toEqual(seen(designed, mirrored));
    });

    it("should give each link the part of the file with its name, in the design's unit, turned over where the scene is left-handed", () => {
        // Act
        const [there, here] = [left, right].map(({ mechanisms }) => mechanisms.fromDesign({ mechanism: exported, file: FILE }));

        // Assert
        const shape = (part: string): object => ({ file: FILE, part, scale: 1000, frame: { origin: near([0, 0, 0]), normal: near(Y), direction: near(X) } });
        const parts = ["arm", "stand", "quill/pin", "table", "stick", "cloth"];
        expect(here!.links!.map(link => [link.name, link.shape])).toEqual(parts.map(part => [part, shape(part)]));
        expect(there!.links!.map(link => link.shape)).toEqual(parts.map(part => ({ ...shape(part), mirrored: true })));
        expect([here!.links![0]!.center, there!.links![0]!.center]).toEqual([near([20, 20, 32]), near([20, 20, -32])]);
        expect([here!.unit, there!.unit]).toEqual([Base.unitOfLengthEnum.millimetre, Base.unitOfLengthEnum.millimetre]);
    });

    it("should stand where its frame says, its up along the normal and its front along the direction", () => {
        // Arrange
        const frame = frameAt([100, 200, 300], Z, Y);

        // Act
        const [there, here] = [left, right].map(({ mechanisms }) => mechanisms.pose({ mechanism: mechanisms.fromDesign({ mechanism: exported, frame }) }));

        // Assert
        const placed = ([x, y, z]: Base.Point3): Base.Point3 => base.frame.pointToWorld({ frame, point: [x, -z, y] });
        const tips = [here!, there!].map(({ connectors }) => connectors[0]!.frame.origin);
        const designed = right.mechanisms.pose({ mechanism: exported }).connectors[0]!.frame.origin;
        expect(tips).toEqual([near(placed(designed)), near(placed(mirrored(designed)))]);
    });

    it.each<[string, object, string, RegExp]>([
        ["a mechanism that is none", { mechanism: { joints: [{ name: "a" }] } }, "mechanism", /`joints\[0\]\.child` must name the link/],
        ["a frame that is none", { frame: { origin: [0, 0, 0] } }, "frame", /must be a frame/],
        ["a file that is no address", { file: 5 }, "file", /must be the address of a glb/],
    ])("should refuse %s", (_, wrong, property, message) => {
        // Act
        let thrown: InputError | undefined;
        try {
            right.mechanisms.fromDesign({ mechanism: exported, ...wrong });
        } catch (error) {
            thrown = error as InputError;
        }

        // Assert
        expect(thrown?.property).toBe(property);
        expect(thrown?.message).toMatch(message);
    });
});

function sameValue(isTurnedOver: boolean, joint: string, kind: string, moved: readonly number[]): number {
    const at = right.mechanisms.inspect({ mechanism: exported }).values.findIndex(value => value.joint === joint && value.kind === kind);
    const isOtherWay = isTurnedOver && ((joint === "quill" && kind === "angle") || (joint === "loose" && ["y", "turnX", "turnZ"].includes(kind)));
    return isOtherWay ? -moved[at]! : moved[at]!;
}
