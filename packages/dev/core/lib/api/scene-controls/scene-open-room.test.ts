import { describe, expect, it } from "vitest";
import type { LabelBox } from "./scene-label-types";
import { SceneOpenRoom } from "./scene-open-room";

const box = (x: number, y: number): LabelBox => ({ x, y, width: 100, height: 60 });

describe("the room for what is open", () => {
    it("leaves the first in its place and moves the next the shortest way out", () => {
        // Arrange
        const room = new SceneOpenRoom();
        const [first, second] = [{}, {}];

        // Act
        const places = [room.placeFor(first, box(200, 200), [400, 400]), room.placeFor(second, box(210, 220), [400, 400]), room.placeFor(first, box(200, 200), [400, 400])];

        // Assert
        expect(places).toEqual([box(200, 200), box(210, 260), box(200, 200)]);
    });

    it.each([
        ["up, where that is the shortest way", { width: 400, taken: [130], asked: box(160, 120), placed: box(160, 70) }],
        ["up, where there is no room below", { width: 400, taken: [200], asked: box(160, 220), placed: box(160, 140) }],
        ["aside, where there is no room above or below", { width: 400, taken: [190, 80], asked: box(160, 200), placed: box(240, 200) }],
        ["nowhere, where there is no room at all", { width: 280, taken: [190, 80], asked: box(160, 200), placed: box(160, 200) }],
    ])("moves %s", (_, { width, taken, asked, placed }) => {
        // Arrange
        const room = new SceneOpenRoom();
        taken.forEach((y) => { room.placeFor({}, box(140, y), [width, 270]); });

        // Act
        const place = room.placeFor({}, asked, [width, 270]);

        // Assert
        expect(place).toEqual(placed);
    });

    it("is free again after its owner has left", () => {
        // Arrange
        const room = new SceneOpenRoom();
        const first = {};
        room.placeFor(first, box(200, 200), [400, 400]);

        // Act
        room.leave(first);

        // Assert
        expect(room.placeFor({}, box(210, 220), [400, 400])).toEqual(box(210, 220));
    });
});
