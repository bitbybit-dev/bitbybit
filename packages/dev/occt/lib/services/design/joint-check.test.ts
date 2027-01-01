import { describe, expect, it } from "vitest";
import { assemblyIssues } from "./assembly-check";
import { occtDtoRegistry } from "../../api/dto-registry";
import { libraryOf } from "./library";

const PLATE = "11111111-1111-4111-8111-111111111111";

const plate = {
    schemaVersion: 1,
    id: PLATE,
    features: [
        { id: "base", type: "sketch", on: { plane: "XY" }, pen: [{ type: "hLine", length: 4 }, { type: "vLine", length: 2 }, { type: "hLine", length: -4 }, { type: "close" }] },
        { id: "plate", type: "extrude", profile: "base", distance: 1 },
    ],
    parts: [{ id: "plate", body: "plate", connectors: [{ id: "top", on: { of: "plate", role: "end" } }] }],
};

type Fields = Record<string, unknown>;

const placed = (id: string, extra: Fields = {}): Fields => ({ id, source: { document: PLATE, part: "plate" }, ...extra });

const joint = (id: string, component: string, to: string, extra: Fields = {}): Fields => ({ id, type: "revolute", component, connector: "top", to: { component: to, connector: "top" }, ...extra });

const issuesOf = (joints: unknown[], components: Fields[] = ["ground", "a", "b", "c"].map(id => placed(id))): string[] =>
    assemblyIssues({ schemaVersion: 1, kind: "assembly", parameters: { size: 3 }, components, joints }, occtDtoRegistry, libraryOf([plate]).library).map(({ path, message }) => `${path}: ${message}`);

const valueIssues = (extra: Fields): string[] => issuesOf([joint("j", "a", "ground", extra)]);

const loop = (last: Fields = {}, first: Fields = {}, second: Fields = { passive: true }): Fields[] => [
    joint("ga", "a", "ground", first),
    joint("ab", "b", "a", second),
    joint("bg", "b", "ground", { closesLoop: true, ...last }),
];

describe("design joint check", () => {
    describe("values", () => {
        it.each([
            [{ type: "planar", x: 1, y: "size", angle: 5, offset: 2, limits: { x: [0, 5], y: ["-size", "size"], angle: [0, 9] } }],
            [{ type: "ball", turnX: 1, turnY: "size", turnZ: -3, offset: 2, limits: { swing: "size * 10" } }],
            [{ type: "ball", limits: { swing: 180 } }],
            [{ type: "cylindrical", angle: 1, offset: 2, limits: { offset: [0, 5] }, passive: true }],
            [{ type: "fastened", angle: 1, offset: 2, passive: false, closesLoop: false }],
        ])("should take %j", extra => {
            // Act
            const issues = valueIssues(extra);

            // Assert
            expect(issues).toEqual([]);
        });

        it.each([
            [{ x: 1 }, "/joints/0/x: a revolute joint takes no x: it takes angle and offset"],
            [{ turnX: 1 }, "/joints/0/turnX: a revolute joint takes no turnX: it turns by angle"],
            [{ type: "fastened", y: 1 }, "/joints/0/y: a fastened joint takes no y: it takes angle and offset"],
            [{ type: "planar", turnZ: 1 }, "/joints/0/turnZ: a planar joint takes no turnZ: it turns by angle"],
            [{ type: "ball", angle: 1 }, "/joints/0/angle: a ball joint takes no angle: it turns by turnX, turnY and turnZ"],
            [{ type: "ball", x: 1 }, "/joints/0/x: a ball joint takes no x: it takes turnX, turnY, turnZ and offset"],
            [{ type: "ball", turnX: "nope" }, expect.stringMatching(/^\/joints\/0\/turnX: /)],
            [{ type: "ball", limits: { angle: [0, 1] } }, "/joints/0/limits/angle: a ball joint is limited by its swing, the most it turns altogether"],
            [{ type: "ball", limits: { swing: 200 } }, "/joints/0/limits/swing: the most a ball joint may turn is from 0 to 180 degrees, not 200"],
            [{ type: "ball", limits: { swing: -1 } }, "/joints/0/limits/swing: the most a ball joint may turn is from 0 to 180 degrees, not -1"],
            [{ type: "planar", limits: { offset: [0, 1] } }, "/joints/0/limits/offset: a planar joint lets only its x, y and angle move"],
            [{ type: "planar", limits: { swing: 5 } }, "/joints/0/limits/swing: a planar joint lets only its x, y and angle move"],
            [{ type: "cylindrical", limits: { x: [0, 1] } }, "/joints/0/limits/x: a cylindrical joint lets only its angle and offset move"],
            [{ type: "planar", x: 9, limits: { x: [0, 5] } }, "/joints/0/x: 9 is outside the joint's limits, 0 to 5"],
            [{ type: "fastened", passive: true }, "/joints/0/passive: a fastened joint moves nothing, so it cannot give way"],
            [{ passive: "yes" }, expect.stringMatching(/^\/joints\/0\/passive: /)],
            [{ closesLoop: 1 }, expect.stringMatching(/^\/joints\/0\/closesLoop: /)],
        ])("should refuse %j", (extra, said) => {
            // Act
            const issues = valueIssues(extra);

            // Assert
            expect(issues).toEqual([said]);
        });
    });

    describe("loops", () => {
        it("should take a loop with a joint that gives way, closed on a component, on a frame or from either side", () => {
            // Arrange
            const frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };

            // Act
            const issues = [
                issuesOf(loop()),
                issuesOf(loop({ to: { frame } })),
                issuesOf(loop({ component: "ground", to: { component: "b", connector: "top" } })),
                issuesOf(loop({ type: "ball", offset: 1 })),
                issuesOf(loop(), [placed("ground", { at: frame }), placed("a"), placed("b"), placed("c")]),
            ];

            // Assert
            expect(issues).toEqual([[], [], [], [], []]);
        });

        it.each([
            [{ angle: 5 }, "/joints/2/angle: the angle of a revolute joint that closes a loop follows from the loop: give it to another joint of the loop"],
            [{ type: "ball", turnY: 5 }, "/joints/2/turnY: the turnY of a ball joint that closes a loop follows from the loop: give it to another joint of the loop"],
            [{ limits: { angle: [0, 5] } }, "/joints/2/limits: a joint that closes a loop has no limits of its own: give them to another joint of the loop"],
            [{ passive: true }, "/joints/2/passive: a joint that closes a loop always follows from it: mark the others of the loop that give way"],
        ])("should refuse %j on the joint that closes a loop", (extra, said) => {
            // Act
            const issues = issuesOf(loop(extra));

            // Assert
            expect(issues).toEqual([said]);
        });

        it("should ask which joints give way in a loop where none does, naming only those that move and only those of the loop", () => {
            // Act
            const issues = issuesOf([...loop({}, {}, {}), joint("bc", "c", "b", { passive: true })]);
            const aside = issuesOf([
                joint("ga", "a", "ground", { passive: true }), joint("ab", "b", "a"), joint("ac", "c", "a", { type: "fastened" }), joint("bc", "c", "b", { closesLoop: true }),
            ]);

            // Assert
            expect(issues).toEqual(["/joints/2: no joint of this loop gives way: mark those that follow the others with passive, among \"ab\" and \"ga\""]);
            expect(aside).toEqual(["/joints/3: no joint of this loop gives way: mark those that follow the others with passive, among \"ab\""]);
        });

        it("should refuse to close what no joint moves or what is fastened all round", () => {
            // Act
            const still = issuesOf([joint("last", "a", "ground", { closesLoop: true })]);
            const onFrame = issuesOf([joint("last", "a", "ground", { closesLoop: true, to: { frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } } })]);
            const rigid = issuesOf(loop({}, { type: "fastened" }, { type: "fastened" }));

            // Assert
            expect(still).toEqual(["/joints/0: neither \"a\" nor \"ground\" is moved by a joint, so there is no loop to close: leave closesLoop out"]);
            expect(onFrame).toEqual(["/joints/0: \"a\" is moved by no joint, so there is no loop to close: leave closesLoop out"]);
            expect(rigid).toEqual(["/joints/2: every joint of this loop is fastened, so nothing in it moves and there is no loop to close"]);
        });

        it("should say one thing of a joint that closes a loop on its own component, and nothing of a loop it does not make", () => {
            // Act
            const issues = issuesOf([...loop().slice(0, 2), joint("last", "b", "b", { closesLoop: true })]);

            // Assert
            expect(issues).toEqual(["/joints/2/to/component: \"b\" is not another component of this assembly"]);
        });

        it("should refuse to close a loop on a component that stands in many places", () => {
            // Arrange
            const rows = [placed("ground"), placed("a"), placed("b"), placed("c", { pattern: { linear: { direction: [1, 0, 0], spacing: 5, count: 3 } } })];

            // Act
            const moved = issuesOf([...loop().slice(0, 2), joint("last", "c", "b", { closesLoop: true })], rows);
            const met = issuesOf([...loop().slice(0, 2), joint("last", "b", "c", { closesLoop: true })], rows);

            // Assert
            expect(moved).toEqual(["/joints/2/component: \"c\" is patterned, so no joint can move it: place it at a frame, or join the assembly it sits in"]);
            expect(met).toEqual(["/joints/2/to/component: \"c\" is patterned, so it has no one place to be joined to"]);
        });
    });
});
