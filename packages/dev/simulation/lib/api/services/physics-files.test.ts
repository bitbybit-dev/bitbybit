import type { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { blockMesh } from "../../__test__/collisions";
import { frameAt, TWO_LINKS, Y } from "../../__test__/mechanisms";
import { loadedEngine } from "../../__test__/physics";
import type { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

const FILE = "https://example.com/part.glb";
const BLOCK = blockMesh({ size: [0.2, 0.2, 0.2], at: [0, 0, 0.1] });
const WATER = 1000;
const NOWHERE = frameAt([0, 0, 0]);

class FilesDouble implements Simulation.ShapeFiles {
    readonly asked: string[] = [];
    private isThere = false;

    constructor(private readonly parts: Readonly<Record<string, readonly Base.IndexedMesh[]>>, private readonly failure?: Error) { }

    meshesOf(_address: string, part: string | undefined): readonly Base.IndexedMesh[] | undefined {
        return this.isThere ? this.parts[part ?? "all"] : undefined;
    }

    async arrived(address: string): Promise<void> {
        this.asked.push(address);
        await Promise.resolve();
        if (this.failure !== undefined) {
            throw this.failure;
        }
        this.isThere = true;
    }
}

const serviceWith = (files?: Simulation.ShapeFiles): SimulationService => new SimulationService({ files, engine: loadedEngine });

const fromFile = (shape: Partial<Simulation.LinkShape> = {}, names: readonly string[] = ["part"]): Simulation.Mechanism => ({
    schemaVersion: 1, joints: [], connectors: names.map(name => ({ name: `base of ${name}`, link: name, frame: NOWHERE })), links: names.map(name => ({ name, shape: { file: FILE, frame: NOWHERE, ...shape } })),
});

const weightsOf = ({ links }: Simulation.Mechanism): (number | undefined)[] => links!.map(({ mass }) => mass);

describe("what weighs by a shape from a file", () => {
    it("should weigh as the meshes of the file do at the scale and place of the shape, and ask for the file once", async () => {
        // Arrange
        const files = new FilesDouble({ all: [BLOCK] });
        const mechanism = fromFile({ scale: 2, frame: frameAt([0, 0, 3]) }, ["part", "other"]);

        // Act
        const weighed = await serviceWith(files).physics.weigh({ mechanism });

        // Assert
        expect(weightsOf(weighed)).toStrictEqual([expect.closeTo(WATER * 0.4 ** 3, 6), expect.closeTo(WATER * 0.4 ** 3, 6)]);
        expect(weighed.links![0]!.center).toStrictEqual([0, 0, 3.2].map(part => expect.closeTo(part, 9) as number));
        expect(files.asked).toStrictEqual([FILE]);
    });

    it("should weigh by the named part of the file alone", async () => {
        // Arrange
        const files = new FilesDouble({ all: [BLOCK], lid: [blockMesh({ size: [0.2, 0.2, 0.05] })] });

        // Act
        const weighed = await serviceWith(files).physics.weigh({ mechanism: fromFile({ part: "lid" }) });

        // Assert
        expect(weightsOf(weighed)).toStrictEqual([expect.closeTo(WATER * 0.2 * 0.2 * 0.05, 6)]);
    });

    it.each<[string, Simulation.ShapeFiles | undefined]>([
        ["cannot be loaded", new FilesDouble({ all: [BLOCK] }, new Error("not found"))],
        ["holds no meshes", new FilesDouble({ all: [] })],
        ["has nobody to read it", undefined],
    ])("should weigh as a link without a shape when the file %s", async (_case, files) => {
        // Arrange
        const { physics } = serviceWith(files);
        const shapeless = { ...fromFile(), links: [{ name: "part" }] };

        // Act
        const [weighed, bare] = await Promise.all([fromFile(), shapeless].map(async mechanism => physics.weigh({ mechanism })));

        // Assert
        expect(weighed!.links![0]).toMatchObject(bare!.links![0]!);
    });

    it("should lie on the floor with the meshes of its file", async () => {
        // Arrange
        const { cells, physics } = serviceWith(new FilesDouble({ all: [BLOCK] }));
        const scene = cells.create({ objects: [cells.object({ name: "part", mechanism: fromFile({ frame: frameAt([0, 0.5, 0], Y) }), loose: true })] });

        // Act
        const { cellMotion } = await physics.run({ scene, seconds: 1.5 });

        // Assert
        expect(cellMotion!.moves[0]!.motion.values.at(-1)![1]!).toBeCloseTo(-0.5, 3);
    });
});

describe("what weighs a mechanism that lists no links", () => {
    it("should weigh every link its joints name along the lines between them", async () => {
        // Arrange
        const { joints, connectors } = TWO_LINKS;
        const named = ["upper arm", "forearm"].map(name => ({ name }));
        const { physics } = serviceWith();

        // Act
        const [weighed, listed] = await Promise.all([{}, { links: named }].map(async links => physics.weigh({ mechanism: { schemaVersion: 1, joints, connectors: connectors!, ...links } })));

        // Assert
        expect(weighed!.links!.map(({ name }) => name)).toStrictEqual(["upper arm", "forearm"]);
        expect(weighed).toStrictEqual(listed);
        expect(weighed!.links!.map(({ center }) => center![0])).toStrictEqual([expect.closeTo(30, 6), expect.closeTo(85, 6)]);
    });
});
