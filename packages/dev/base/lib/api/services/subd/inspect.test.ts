import { describe, expect, it } from "vitest";
import { Subd } from "./subd";

const subd = new Subd();

describe("subd.inspect", () => {
    it("should count a box's parts, its eight irregular points and its budget of 8", () => {
        // Arrange
        const cage = subd.create.box({ widthSpans: 2, heightSpans: 2, lengthSpans: 2 });

        // Act
        const info = subd.inspect.info({ cage });

        // Assert
        expect([info.pointCount, info.edgeCount, info.faceCount]).toEqual([26, 48, 24]);
        expect(info.extraordinaryPoints).toHaveLength(8);
        expect(info.budget).toBe(8);
        expect(info.eulerCharacteristic).toBe(2);
    });

    it("should give a signature that changes with the creases and stays when the points move", () => {
        // Arrange
        const cage = subd.create.torus({});
        const moved = { ...cage, points: cage.points.map(([x, y, z]): [number, number, number] => [x * 2, y, z]) };
        const creased = { ...cage, creases: [{ a: "p0", b: "p1", sharpness: 2 }] };

        // Act
        const signature = subd.inspect.signature({ cage });

        // Assert
        expect(subd.inspect.signature({ cage: moved })).toBe(signature);
        expect(subd.inspect.signature({ cage: creased })).not.toBe(signature);
        expect(subd.limit.compile({ cage, level: 1 }).signature).toBe(signature);
    });

    it("should give the control net as closed polylines and named points by their ids", () => {
        // Arrange
        const cage = subd.create.plane({ widthSpans: 2 });

        // Act
        const net = subd.inspect.controlNet({ cage });
        const points = subd.inspect.pointsOf({ cage, ids: ["p5", "p0"] });

        // Assert
        expect(net).toHaveLength(2);
        expect(net.every((polyline) => polyline.isClosed === true && polyline.points.length === 4)).toBe(true);
        expect(points).toEqual([cage.points[5], cage.points[0]]);
    });

    it("should give the ids of every point and every face, which name the points and faces in order", () => {
        // Arrange
        const cage = subd.create.plane({ widthSpans: 2 });

        // Act
        const ids = subd.inspect.pointIds({ cage });
        const faces = subd.inspect.faceIds({ cage });

        // Assert
        expect(ids).toEqual(["p0", "p1", "p2", "p3", "p4", "p5"]);
        expect(subd.inspect.pointsOf({ cage, ids })).toEqual(cage.points);
        expect(faces).toEqual(["f0", "f1"]);
    });

    it("should refuse a cage that is not one and ids the cage does not have, naming the property", () => {
        // Arrange
        const cage = subd.create.box({});

        // Act & Assert
        expect(() => subd.inspect.info({ cage: { points: [], faces: [] } })).toThrow(expect.objectContaining({ property: "cage" }));
        expect(() => subd.inspect.pointsOf({ cage, ids: ["nowhere"] })).toThrow(expect.objectContaining({ property: "ids" }));
    });
});
