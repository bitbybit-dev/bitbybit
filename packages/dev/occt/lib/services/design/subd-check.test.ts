import { describe, expect, it } from "vitest";
import { occtDtoRegistry } from "../../api/dto-registry";
import { documentIssues } from "./document-check";
import { CUBE_FACES, CUBE_TOP_EDGES, cubeCage, prismCage } from "./__test__/subd-cages";

const lid = { id: "lid", type: "subd", cage: cubeCage("size", [0, 0, 0], { tags: { top: [CUBE_FACES.top], rim: [CUBE_FACES.front, CUBE_FACES.back] } }) };
const prism = { id: "prism", type: "subd", cage: prismCage(10, 10) };

const issuesOf = (...features: unknown[]): { path: string; message: string }[] => documentIssues({ schemaVersion: 1, parameters: { size: 2 }, features }, occtDtoRegistry);
const pathsOf = (...features: unknown[]): string[] => issuesOf(...features).map(issue => issue.path);
const roundOn = (...faces: unknown[]): Record<string, unknown> => ({ id: "round", type: "fillet", body: "lid", radius: 0.5, edges: { between: faces, count: 1 } });

describe("checking a document's subd features", () => {
    it("should accept cages whose points, creases and symmetry hold expressions, and references by their tags, surface and face ids", () => {
        // Arrange
        const shaped = {
            ...lid,
            cage: { ...lid.cage, creases: CUBE_TOP_EDGES.map(([a, b]) => ({ a, b, sharpness: "size / 2" })), corners: ["p0"], symmetry: { origin: [0, 0, 0], normal: ["size - 2", 0, "size"] } },
            continuity: "position",
            levels: "size",
        };

        // Act
        const issues = issuesOf(
            shaped, prism,
            roundOn({ of: "lid", role: "top" }, { of: "lid", role: "surface", from: CUBE_FACES.right }),
            { ...roundOn({ of: "prism", role: "surface", from: "f0.2" }, { of: "prism", role: "surface", from: "f2" }), id: "edge", body: "prism" },
            { ...roundOn({ of: "lid", role: "rim", from: CUBE_FACES.front }, { of: "lid", role: "top" }), id: "rimmed" },
        );

        // Assert
        expect(issues).toEqual([]);
    });

    it("should refuse each malformed part of a subd feature at the place it is wrong", () => {
        // Arrange
        const withCage = (cage: Record<string, unknown>): Record<string, unknown> => ({ ...lid, cage: { ...lid.cage, ...cage } });
        const cases: Record<string, unknown>[] = [
            { id: "lid", type: "subd" },
            withCage({ colour: "red" }),
            withCage({ points: [[0, 0], ...lid.cage.points.slice(1)] }),
            withCage({ points: [["width", 0, 0], ...lid.cage.points.slice(1)] }),
            withCage({ creases: [{ a: "p4", b: "p5" }] }),
            withCage({ creases: [{ a: "p4", b: "p5", sharpness: "depth" }] }),
            withCage({ faces: [[0, 3, 2, 99], ...lid.cage.faces.slice(1)] }),
            withCage({ tags: { "2top": [CUBE_FACES.top] } }),
            withCage({ symmetry: { origin: [0, 0, 0] } }),
            withCage({ symmetry: { origin: [0, 0, 0], normal: [0, 0, 0] } }),
            { ...lid, continuity: "curvature" },
            { ...lid, levels: "rounds" },
            { ...lid, join: "merge" },
        ];

        // Act
        const paths = cases.map(feature => pathsOf(feature));

        // Assert
        expect(paths).toEqual([
            ["/features/0/cage"],
            ["/features/0/cage/colour"],
            ["/features/0/cage/points/0"],
            ["/features/0/cage/points/0/0"],
            ["/features/0/cage/creases/0/sharpness"],
            ["/features/0/cage/creases/0/sharpness"],
            ["/features/0/cage/faces"],
            ["/features/0/cage/tags/2top"],
            ["/features/0/cage/symmetry/normal"],
            ["/features/0/cage/symmetry"],
            ["/features/0/continuity"],
            ["/features/0/levels"],
            ["/features/0/join"],
        ]);
    });

    it("should refuse a reference to a cage's faces by a role no tag gives or an id the cage lacks, saying what it names its faces by", () => {
        // Act
        const role = issuesOf(lid, roundOn({ of: "lid", role: "side" }, { of: "lid", role: "top" }));
        const missing = issuesOf(lid, roundOn({ of: "lid", role: "surface", from: "f9" }, { of: "lid", role: "top" }));
        const quad = issuesOf(lid, roundOn({ of: "lid", role: "surface", from: "f0.0" }, { of: "lid", role: "top" }));
        const corner = issuesOf(prism, { ...roundOn({ of: "prism", role: "surface", from: "f0.3" }, { of: "prism", role: "surface", from: "f2" }), body: "prism" });
        const otherRole = issuesOf(lid, roundOn({ of: "lid", role: "rim", from: CUBE_FACES.top }, { of: "lid", role: "top" }));

        // Assert
        expect(role).toEqual([{ path: "/features/1/edges/between/0/role", message: "\"lid\" names its faces by the tags of its cage, and surface where no tag holds a face: rim, surface, top" }]);
        expect(missing).toEqual([{ path: "/features/1/edges/between/0/from", message: "\"f9\" is not the id of a face of the cage of \"lid\" that surface names" }]);
        expect(quad).toEqual([{ path: "/features/1/edges/between/0/from", message: "\"f0.0\" is not the id of a face of the cage of \"lid\" that surface names" }]);
        expect(otherRole).toEqual([{ path: "/features/1/edges/between/0/from", message: `"${CUBE_FACES.top}" is not the id of a face of the cage of "lid" that rim names` }]);
        expect(corner).toEqual([{ path: "/features/1/edges/between/0/from", message: "\"f0.3\" is not the id of a face of the cage of \"prism\" that surface names, or of one of its corner quads such as \"f0.0\"" }]);
    });

    it("should name no surface role for a cage whose every face a tag holds", () => {
        // Arrange
        const tagged = { ...lid, cage: { ...lid.cage, tags: { all: Object.values(CUBE_FACES) } } };

        // Act
        const issues = issuesOf(tagged, roundOn({ of: "lid", role: "surface" }, { of: "lid", role: "all" }));

        // Assert
        expect(issues).toEqual([{ path: "/features/1/edges/between/0/role", message: "\"lid\" names its faces by the tags of its cage, and surface where no tag holds a face: all" }]);
    });

    it("should refuse a freeform face on a face a cage made, joined into another body or not, and an operation that reshapes a face", () => {
        // Arrange
        const bulge = (body: string, of: string): Record<string, unknown> => ({ id: "bulge", type: "freeformFace", body, face: { of, role: "surface" }, moves: [{ at: [1, 1], by: [0, 0, 1] }] });
        const block = { id: "block", type: "operation", operation: "occt.shapes.solid.createBox", params: { width: 40, length: 20, height: 10, center: [0, 0, 0] } };
        const knob = { id: "knob", type: "subd", cage: cubeCage(5, [20, 10, 10]), body: "block" };
        const replacing = { id: "swap", type: "operation", operation: "occt.shapes.face.replaceSurface", params: { shape: { body: "block" }, index: 0, surface: {} }, body: "block" };

        // Act
        const own = issuesOf(lid, bulge("lid", "lid"));
        const joined = issuesOf(block, knob, bulge("block", "knob"));
        const replaced = issuesOf(block, replacing);

        // Assert
        expect(own).toEqual([{ path: "/features/1/face", message: "the faces of \"lid\" follow its cage: move the cage's points to shape them, rather than a freeform face" }]);
        expect(joined).toEqual([{ path: "/features/2/face", message: "the faces of \"knob\" follow its cage: move the cage's points to shape them, rather than a freeform face" }]);
        expect(replaced).toEqual([{ path: "/features/1/operation", message: "a document reshapes a face with a freeformFace feature, which keeps the reshaping with the document" }]);
    });

    it("should refuse a cage whose faces cannot be named apart, a tag named surface, a border where it joins a body, and levels or creases the patches cannot follow", () => {
        // Arrange
        const shell = { ...lid, id: "shell" };
        const pentagon = { points: [[0, 0, 0], [2, 0, 0], [3, 2, 0], [1, 3, 0], [-1, 2, 0], [4, 0, 0], [5, 2, 0]], faces: [[0, 1, 2, 3, 4], [1, 5, 6, 2]] };
        const cases: Record<string, unknown>[] = [
            { ...shell, cage: { ...lid.cage, faceIds: ["f@0", "f1", "f2", "f3", "f4", "f5"] } },
            { id: "sheet", type: "subd", cage: { ...pentagon, faceIds: ["a", "a.0"] } },
            { ...shell, cage: { ...lid.cage, tags: { surface: [CUBE_FACES.top] } } },
            { id: "sheet", type: "subd", cage: pentagon, body: "lid" },
            { ...shell, cage: { ...lid.cage, creases: [{ a: "p4", b: "p5", sharpness: 7 }] } },
            { ...shell, levels: 1 },
            { ...shell, levels: 6 },
        ];

        // Act
        const issues = cases.map(feature => issuesOf(lid, feature).filter(issue => issue.path.startsWith("/features/1")));

        // Assert
        expect(issues).toEqual([
            [{ path: "/features/1/cage/faceIds/0", message: "a face id holds letters, digits, _, -, . and #, and starts with a letter, a digit or _" }],
            [{ path: "/features/1/cage/faceIds/1", message: "\"a.0\" is the id of a face and of a corner quad of face \"a\", and references would name both: give the face another id" }],
            [{ path: "/features/1/cage/tags/surface", message: "surface names the faces no tag holds, so a tag takes another name" }],
            [{ path: "/features/1/cage", message: "the cage has a border, so its surface bounds no volume to join to a body: close the cage, or leave body out to start a surface body" }],
            [{ path: "/features/1/cage", message: "The cage's sharpest crease has a sharpness of 7; patches follow creases with a sharpness of at most 5, or of 10 and more, which stay sharp." }],
            [{ path: "/features/1/levels", message: "`levels` is 1, fewer than this cage needs: tangent continuity needs 2. Leave it out for the least." }],
            [{ path: "/features/1/levels", message: "`levels` must be a whole number from 1 to 5; it is 6." }],
        ]);
    });
});
