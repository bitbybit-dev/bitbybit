import { describe, expect, it } from "vitest";
import { draftOfCage, finishedCage, finishedOnSameFaces, refusal, withTagged } from "./draft";
import { MAX_CAGE_POINTS } from "./subd.constants";
import type { CageDraft, EditRequest } from "./subd-types";
import { unitCube } from "./__test__/subd-samples";

const REQUEST: EditRequest = { request: "Editing the cage", property: "faces" };

const cubeDraft = (): CageDraft => draftOfCage(unitCube())[1];

describe("drafts of edited cages", () => {
    it("should copy a cage into a draft with every id and list present", () => {
        // Arrange
        const cage = unitCube();

        // Act
        const [checked, draft] = draftOfCage(cage);

        // Assert
        expect(draft.pointIds).toEqual(checked.pointIds);
        expect(draft.creases).toEqual([]);
        expect(draft.corners).toEqual([]);
        expect(draft.points).toEqual(cage.points);
        expect(draft.points[0]).not.toBe(cage.points[0]);
    });

    it("should word a refusal after the request and name its property", () => {
        // Act
        const refused = refusal(REQUEST, "do something odd");

        // Assert
        expect(refused.message).toBe("Editing the cage would do something odd.");
        expect(refused.property).toBe("faces");
    });

    it("should add faces to a tag only when there is a tag and faces to add", () => {
        // Arrange
        const tags = { top: ["f3"] };

        // Act
        const joined = withTagged(tags, "top", ["f6"]);
        const fresh = withTagged(undefined, "new", ["f6"]);

        // Assert
        expect(joined).toEqual({ top: ["f3", "f6"] });
        expect(fresh).toEqual({ new: ["f6"] });
        expect(withTagged(tags, undefined, ["f6"])).toBe(tags);
        expect(withTagged(tags, "top", [])).toBe(tags);
        expect(tags).toEqual({ top: ["f3"] });
    });

    it("should start a tag whose name an object inherits as a new tag", () => {
        // Arrange
        const tags = { top: ["f3"] };

        // Act
        const tagged = withTagged(tags, "constructor", ["f6"]);

        // Assert
        expect(tagged).toEqual({ top: ["f3"], constructor: ["f6"] });
    });
});

describe("finishing an edited cage", () => {
    it("should drop loose points, creases on edges that are gone, repeated creases and corners, and tags of faces that are gone", () => {
        // Arrange
        const draft = cubeDraft();
        const edited: CageDraft = {
            ...draft,
            points: [...draft.points, [5, 5, 5]],
            pointIds: [...draft.pointIds, "loose"],
            faces: draft.faces.slice(0, 5),
            faceIds: draft.faceIds.slice(0, 5),
            creases: [{ a: "p0", b: "p1", sharpness: 2 }, { a: "p1", b: "p0", sharpness: 4 }, { a: "p0", b: "p7", sharpness: 1 }, { a: "loose", b: "p0", sharpness: 1 }],
            corners: ["p0", "p0", "loose"],
            tags: { top: ["f5"], kept: ["f0"] },
            symmetry: { origin: [0, 0, 0], normal: [1, 0, 0] },
        };

        // Act
        const cage = finishedCage(edited, REQUEST);

        // Assert
        expect(cage.pointIds).toEqual(draft.pointIds);
        expect(cage.creases).toEqual([{ a: "p0", b: "p1", sharpness: 2 }]);
        expect(cage.corners).toEqual(["p0"]);
        expect(cage.tags).toEqual({ top: [], kept: ["f0"] });
        expect(cage.symmetry).toEqual({ origin: [0, 0, 0], normal: [1, 0, 0] });
    });

    it("should refuse a face of fewer than three points, a face that visits a point twice and too many points", () => {
        // Arrange
        const draft = cubeDraft();
        const many = Array.from({ length: MAX_CAGE_POINTS + 1 }, (): [number, number, number] => [0, 0, 0]);

        // Act & Assert
        expect(() => finishedCage({ ...draft, faces: [...draft.faces.slice(0, 5), [0, 1]] }, REQUEST)).toThrow("Editing the cage would leave face \"f5\" with 2 points; a face needs at least 3.");
        expect(() => finishedCage({ ...draft, faces: [...draft.faces.slice(0, 5), [1, 5, 1, 3]] }, REQUEST)).toThrow("Editing the cage would make face \"f5\" visit \"p1\" twice; a face visits each of its points once.");
        expect(() => finishedCage({ ...draft, points: many, pointIds: many.map((_, at) => `p${at}`), faces: [Array.from({ length: MAX_CAGE_POINTS + 1 }, (_, at) => at)], faceIds: ["f0"] }, REQUEST)).toThrow(`Editing the cage would make ${MAX_CAGE_POINTS + 1} points; a cage holds at most ${MAX_CAGE_POINTS}.`);
    });

    it("should finish an edit that keeps the faces as it finishes any other, a point out of range refused", () => {
        // Arrange
        const [checked, draft] = draftOfCage({ ...unitCube(), creases: [{ a: "p0", b: "p1", sharpness: 2 }], corners: ["p2"], tags: { top: ["f0"] } });
        const edited = { ...draft, points: draft.points.map(([x, y, z]): [number, number, number] => [x + 1, y, z]), creases: [...draft.creases, ...draft.creases], corners: ["p3", "p3"], tags: { top: ["f0", "f1", "f0"] } };
        const misplaced = { ...draft, points: [[Infinity, 0, 0] as [number, number, number], ...draft.points.slice(1)] };

        // Act
        const finished = finishedOnSameFaces(checked, edited, REQUEST);

        // Assert
        expect(finished).toEqual(finishedCage(edited, REQUEST));
        expect(finished).toMatchObject({ creases: draft.creases, corners: ["p3"], tags: { top: ["f0", "f1"] } });
        expect(() => finishedOnSameFaces(checked, misplaced, REQUEST)).toThrow("Editing the cage would");
    });
});
