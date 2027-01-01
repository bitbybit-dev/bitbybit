import { stlOfTriangles } from "@bitbybit-dev/base/lib/api/services/helpers/files/stl";
import { SimulationService } from "@bitbybit-dev/simulation";
import { afterEach, describe, expect, it, vi } from "vitest";
import { partsOfBodies } from "./draw-bodies";
import { MechanismDrawings } from "./draw-mechanism";
import type { LinkMeshOptions, MechanismStyle } from "./draw-mechanism-types";
import type * as Inputs from "./inputs";
import { MeshFiles } from "./mesh-files";

const STYLE: MechanismStyle = {
    colorLinks: "#111111", colorJoints: "#222222", colorStopped: "#333333", colorX: "#ff0000", colorY: "#00ff00", colorZ: "#0000ff",
    drawShapes: true, drawJoints: false, drawConnectors: false, updatable: true,
};
const FRAME: Inputs.Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };
const FOLDED: Inputs.Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], indices: [0, 1, 2, 0, 3, 1] };

const { mechanisms } = new SimulationService();

const poseWith = (shape: Inputs.Simulation.LinkShape): Inputs.Simulation.MechanismPose =>
    mechanisms.pose({ mechanism: mechanisms.create({ joints: [mechanisms.joint({ name: "turn", child: "arm", frame: FRAME })], links: [{ name: "arm", shape }] }), values: [0] });

describe("a shape whose file gives it no color", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("should be drawn as a body in the color its mechanism gives it, and anew when that changes", async () => {
        // Arrange
        vi.stubGlobal("fetch", () => Promise.resolve(new Response(new Uint8Array(stlOfTriangles([[0, 0, 0, 1, 0, 0, 0, 1, 0]])))));
        const drawn: LinkMeshOptions[] = [];
        const files = new MeshFiles();
        await files.ask("arm.stl", true).settled;
        const drawings = new MechanismDrawings<object, object>({
            newRoot: () => ({}), childrenOf: () => [], drawLines: () => ({}), attach: () => undefined, place: () => undefined, remove: () => undefined, isGone: () => false, askForFrame: () => undefined,
            drawMesh: (_, options) => {
                drawn.push(options);
                return {};
            },
        }, () => files);
        const draw = (color: string | undefined, earlier?: object): object | undefined => drawings.draw({
            pose: poseWith({ file: "arm.stl", frame: FRAME, ...(color === undefined ? {} : { color }) }), style: STYLE, widths: { linkWidth: 1, markWidth: 1, followsLinkLength: false }, earlier, finish: () => undefined,
        });

        // Act
        const root = draw("#ff8800");
        draw("#ff8800", root);
        draw("#0088ff", root);
        draw(undefined, root);

        // Assert
        expect(drawn.map(({ look, faceColour, drawTwoSided }) => [look?.color, faceColour, drawTwoSided])).toEqual([["#ff8800", "#ff8800", false], ["#0088ff", "#0088ff", false], [undefined, "#111111", true]]);
    });
});

describe("a body given by its triangles", () => {
    it("should be drawn where its frames put it, its sharp edges sharp", () => {
        // Act
        const [part] = partsOfBodies([{ type: "mesh", mesh: FOLDED, color: "#ff8800", frames: [{ ...FRAME, origin: [5, 0, 0] }] }]);

        // Assert
        const { positions, normals, indices } = part!.mesh;
        expect(part!.look!.color).toBe("#ff8800");
        expect(Math.min(...positions.filter((_, at) => at % 3 === 0))).toBe(5);
        expect(indices).toHaveLength(6);
        expect(positions).toHaveLength(18);
        expect([...new Set(Array.from({ length: 6 }, (_, at) => normals!.slice(at * 3, at * 3 + 3).map(along => Math.round(along)).join(",")))].sort()).toEqual(["0,0,1", "0,1,0"]);
    });

    it("should keep the shading it brings", () => {
        // Arrange
        const normals = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];

        // Act
        const [part] = partsOfBodies([{ type: "mesh", mesh: { ...FOLDED, normals } }]);

        // Assert
        expect(part!.mesh.normals).toEqual(normals);
    });
});
