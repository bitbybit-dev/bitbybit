import { beforeAll, describe, expect, it } from "vitest";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import { OCCTService } from "../../occ-service";

type Feature = Models.OCCT.DesignFeature;
type FaceReference = Models.OCCT.DesignFaceReference;
type Sketch = Models.OCCT.DesignSketchFeature;
type Built = ReturnType<OCCTService["design"]["build"]>;

const BLOCK = 40 * 40 * 20;
const PEG = Math.PI * 4;
const STANDS_OFF = "\"peg\" does not lie on a face: a boss or a pocket starts from a sketch on a face, without an offset";

const block: readonly Feature[] = [
    { id: "base", type: "sketch", on: { plane: "XY" }, pen: [{ type: "hLine", id: "front", length: 40 }, { type: "vLine", id: "right", length: 40 }, { type: "hLine", id: "back", length: -40 }, { type: "close", id: "left" }] },
    { id: "block", type: "extrude", profile: "base", distance: "height" },
];

const top: FaceReference = { of: "block", role: "end" };
const peg = (offset?: Models.OCCT.DesignNumber, face = top): Sketch => ({ id: "peg", type: "sketch", on: { face, ...offset === undefined ? {} : { offset } }, pen: [{ type: "circle", id: "rim", centre: [10, 15], radius: 2 }] });
const documentOf = (...features: Feature[]): Models.OCCT.DesignPartDocument => ({ schemaVersion: 1, up: "z", parameters: { height: 20, gap: 5 }, features: [...block, ...features] });

describe("sketches standing off a face", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const planesAt = ({ parts }: Built, part: number, along: 0 | 1 | 2): number[] => occt.analysis.signatures({ shape: parts[part]!.shape }).faces
        .filter(face => face.type.valueOf() === "plane" && Math.abs(face.normal[along]) > 0.99)
        .map(face => Number(face.centre[along].toFixed(6)) + 0)
        .sort((one, other) => one - other);
    const volumeOf = ({ parts }: Built): number => occt.shapes.solid.getSolidVolume({ shape: parts[0]!.shape });
    const statesOf = ({ report }: Built): string[] => report.map(({ status }) => status);

    it("should keep its distance from the face wherever parameters move the face or the sketch", () => {
        // Arrange
        const document = documentOf(peg("gap"), { id: "pin", type: "extrude", profile: "peg", distance: 3 });

        // Act
        const drawn = occt.design.build({ document });
        const taller = occt.design.build({ document, parameters: { height: 30 } });
        const inside = occt.design.build({ document, parameters: { gap: -8 } });

        // Assert
        expect(statesOf(drawn)).toStrictEqual(["ok", "ok", "ok", "ok"]);
        expect([drawn, taller, inside].map(built => planesAt(built, 1, 2))).toStrictEqual([[25, 28], [35, 38], [12, 15]]);
    });

    it("should measure out of the body on every face it can lie on", () => {
        // Arrange
        const side = (from: string): FaceReference => ({ of: "block", role: "side", from });
        const pinOn = (face: FaceReference): Built => occt.design.build({ document: documentOf(peg(6, face), { id: "pin", type: "extrude", profile: "peg", distance: 1 }) });

        // Act
        const [below, right, front] = [pinOn({ of: "block", role: "start" }), pinOn(side("base.right")), pinOn(side("base.front"))];

        // Assert
        expect(planesAt(below, 1, 2)).toStrictEqual([-7, -6]);
        expect(planesAt(right, 1, 0)).toStrictEqual([46, 47]);
        expect(planesAt(front, 1, 1)).toStrictEqual([-7, -6]);
    });

    it("should lie where it did with an offset of 0, and so still raise a boss", () => {
        // Act
        const built = occt.design.build({ document: documentOf(peg(0), { id: "raised", type: "boss", body: "block", profile: "peg", distance: 4 }) });

        // Assert
        expect(statesOf(built)).toStrictEqual(["ok", "ok", "ok", "ok"]);
        expect(volumeOf(built)).toBeCloseTo(BLOCK + PEG * 4, 6);
    });

    it("should drill a hole at its points from where it stands, not from the face below", () => {
        // Arrange
        const spot: Sketch = { ...peg("gap"), pen: [], points: [{ id: "centre", at: [10, 15] }] };
        const document = documentOf(spot, { id: "bore", type: "hole", body: "block", on: { sketch: "peg" }, diameter: 4, depth: 8 });

        // Act
        const [above, lower, inside] = [5, 1, -2].map(gap => occt.design.build({ document, parameters: { gap } }));

        // Assert
        expect(volumeOf(above!)).toBeCloseTo(BLOCK - PEG * 3, 6);
        expect(volumeOf(lower!)).toBeCloseTo(BLOCK - PEG * 7, 6);
        expect(volumeOf(inside!)).toBeCloseTo(BLOCK - PEG * 8, 6);
    });

    it("should refuse a boss and a pocket of a sketch that stands off its face, and an offset it cannot read", () => {
        // Arrange
        const raised: Feature = { id: "raised", type: "boss", body: "block", profile: "peg", distance: 4 };
        const sunk: Feature = { id: "sunk", type: "pocket", body: "block", profile: "peg", distance: 4 };

        // Act
        const [standing, unread] = [documentOf(peg("gap"), raised, sunk), documentOf(peg("nowhere"), raised)].map(document => occt.design.validate({ document }));

        // Assert
        expect(standing).toStrictEqual([{ path: "/features/3/profile", message: STANDS_OFF }, { path: "/features/4/profile", message: STANDS_OFF }]);
        expect(unread!.map(({ path }) => path)).toStrictEqual(["/features/2/on/offset", "/features/3/profile"]);
    });

    it("should be written as TypeScript where it stands", () => {
        // Arrange
        const square: Sketch = { ...peg("gap"), pen: [{ type: "hLine", length: 4 }, { type: "vLine", length: 4 }, { type: "hLine", length: -4 }, { type: "close" }] };

        // Act
        const code = occt.design.toTypeScript({ document: documentOf(square, { id: "pin", type: "extrude", profile: "peg", distance: 3 }) });

        // Assert
        expect(code).toContain("occt.sketch.pen({ frame: { origin: [0, 0, 25], normal: [0, 0, 1], direction: [1, 0, 0] }, makeFace: true");
    });
});
