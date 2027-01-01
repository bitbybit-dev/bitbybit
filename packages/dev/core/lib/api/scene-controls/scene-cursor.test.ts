import { describe, expect, it } from "vitest";
import { SceneCursor } from "./scene-cursor";

describe("the look of the pointer over controls", () => {
    const cursorsOn = (element: HTMLElement): SceneCursor[] => [1, 2].map(() => new SceneCursor(element));

    it.each([["the first", 0], ["the last", 1]])("should be the application's own again once two sets of controls let go of it, %s first", (_, first) => {
        // Arrange
        const element = document.createElement("canvas");
        element.style.cursor = "crosshair";
        const cursors = cursorsOn(element);
        cursors.forEach(cursor => { cursor.show("grab"); });

        // Act
        const looks = [cursors[first]!, cursors[1 - first]!].map(cursor => {
            cursor.show("");
            return element.style.cursor;
        });

        // Assert
        expect(looks).toEqual(["grab", "crosshair"]);
    });

    it("should be what the last of them asked for, and what the application sets between two visits", () => {
        // Arrange
        const element = document.createElement("canvas");
        const [first, second] = cursorsOn(element) as [SceneCursor, SceneCursor];
        const looks: string[] = [];
        const steps = [
            () => { first.show("grab"); }, () => { second.show("not-allowed"); }, () => { first.show("pointer"); }, () => { first.show(""); }, () => { second.show(""); },
            () => { element.style.cursor = "move"; }, () => { first.show("grab"); }, () => { first.show(""); },
        ];

        // Act
        steps.forEach(step => {
            step();
            looks.push(element.style.cursor);
        });

        // Assert
        expect(looks).toEqual(["grab", "not-allowed", "pointer", "not-allowed", "", "move", "grab", "move"]);
    });

    it.each([["", "grab"], ["default", "grab"], ["pointer", "grab"], ["wait", "wait"]])("should come back when the engine writes its own over a control, and leave the application's own alone: %s becomes %s", (written, look) => {
        // Arrange
        const element = document.createElement("canvas");
        const [cursor] = cursorsOn(element) as [SceneCursor];
        cursor.show("grab");

        // Act
        element.style.cursor = written;
        cursor.show("grab");
        const over = element.style.cursor;
        cursor.show("grabbing");

        // Assert
        expect([over, element.style.cursor]).toEqual([look, "grabbing"]);
    });

    it("should come back when something else on the page changes it over a control, and leave the application's own behind", () => {
        // Arrange
        const element = document.createElement("canvas");
        const [cursor] = cursorsOn(element) as [SceneCursor];
        const looks: string[] = [];
        const steps = [
            () => { element.style.cursor = "crosshair"; }, () => { cursor.show("grab"); }, () => { element.style.cursor = "default"; }, () => { cursor.show("grab"); }, () => { cursor.show(""); },
            () => { element.style.cursor = "wait"; }, () => { cursor.show(""); },
        ];

        // Act
        steps.forEach(step => {
            step();
            looks.push(element.style.cursor);
        });

        // Assert
        expect(looks).toEqual(["crosshair", "grab", "default", "grab", "crosshair", "wait", "wait"]);
    });
});
