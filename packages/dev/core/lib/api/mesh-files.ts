import { englishList } from "@bitbybit-dev/base";
import { partsOfMeshFile } from "@bitbybit-dev/base/lib/api/services/helpers/files/mesh-file-parts";
import type { MeshFilePart } from "@bitbybit-dev/base/lib/api/services/helpers/files/mesh-file-types";
import type * as Inputs from "./inputs";
import { isInLibrary, urlOf } from "./library-address";
import type { MeshFile } from "./mesh-files-types";
import { ANSWERED_WITHIN_MS, MESH_FILE_MOST_BYTES, PARTS_NAMED, SHAPES_WAITED_FOR_MS, TRY_AGAIN_AFTER_MS } from "./mesh-files.constants";
import { bytesWithin } from "./response-bytes";

const MS_IN_A_SECOND = 1000;
const BYTES_IN_A_MEGABYTE = 1048576;

const tooLarge = (): Error => new Error(`it is larger than ${MESH_FILE_MOST_BYTES / BYTES_IN_A_MEGABYTE} MB`);

const partsAt = async (address: string): Promise<MeshFilePart[]> => {
    const quitting = new AbortController();
    const quitLater = (): ReturnType<typeof setTimeout> => setTimeout(() => { quitting.abort(new Error(`the server sent nothing for ${ANSWERED_WITHIN_MS / MS_IN_A_SECOND} seconds`)); }, ANSWERED_WITHIN_MS);
    let timer = quitLater();
    const waitOn = (): void => {
        clearTimeout(timer);
        timer = quitLater();
    };
    try {
        const answer = await fetch(urlOf(address), { signal: quitting.signal });
        if (!answer.ok) {
            throw new Error(`the server answered ${answer.status}`);
        }
        waitOn();
        return partsOfMeshFile(await bytesWithin(answer, MESH_FILE_MOST_BYTES, tooLarge, waitOn));
    } finally {
        clearTimeout(timer);
    }
};

const failureMessage = (address: string, error: unknown): string => {
    const why = error instanceof Error ? error.message : String(error);
    const what = isInLibrary(address) ? `Bitbybit has no 3D shapes to show at the moment (${address})` : `The 3D shapes in ${address} could not be loaded`;
    return `${what}: ${why}. A link without its shape is drawn as lines, and how it moves does not change.`;
};

const missingMessage = (address: string, part: string, parts: readonly MeshFilePart[]): string => {
    const names = [...new Set(parts.flatMap(({ names: own }) => own))];
    const known = names.length === 0 ? "its parts have no names" : `it has ${englishList(names.slice(0, PARTS_NAMED).map(name => `"${name}"`))}${names.length > PARTS_NAMED ? " and more" : ""}`;
    return `${address} has no part named "${part}": ${known}. A link without its shape is drawn as lines.`;
};

/**
 * The glb, STL, Collada and OBJ files shapes are drawn from and checked by, each loaded once and kept. An address that starts
 * with `bitbybit:` is a path in Bitbybit's own library. A file that cannot be loaded throws nothing:
 * the console tells why, and a later drawing asks for it again. A server that does not answer, or stops
 * halfway through a file, counts as having none.
 * @beta
 */
export class MeshFiles implements Inputs.Simulation.ShapeFiles {
    private readonly files = new Map<string, MeshFile>();

    /**
     * Asks for a file, which starts to load at the first call.
     * @param address - The address of the file
     * @param isAskedAnew - Whether a file that failed a while ago is tried again
     */
    ask(address: string, isAskedAnew: boolean): MeshFile {
        const known = this.files.get(address);
        if (known !== undefined && !(isAskedAnew && known.triedAgainFrom !== undefined && Date.now() >= known.triedAgainFrom)) {
            return known;
        }
        const file: MeshFile = { parts: undefined, triedAgainFrom: undefined, settled: Promise.resolve(), awaitedUntil: Date.now() + SHAPES_WAITED_FOR_MS, missingParts: new Set() };
        file.settled = partsAt(address).then(parts => { file.parts = parts; }, (error: unknown) => {
            file.triedAgainFrom = Date.now() + TRY_AGAIN_AFTER_MS;
            console.warn(failureMessage(address, error));
        });
        this.files.set(address, file);
        return file;
    }

    /**
     * The triangles of a file, or of its part of that name with all it holds. Undefined while it loads and
     * when there is nothing to show; asking starts the loading.
     */
    meshesOf(address: string, part: string | undefined): readonly Inputs.Base.IndexedMesh[] | undefined {
        this.ask(address, true);
        const parts = this.partsOf(address, part);
        return parts.length === 0 ? undefined : parts.map(({ mesh }) => mesh);
    }

    /**
     * Waits until a file is loaded or has failed.
     */
    async arrived(address: string): Promise<void> {
        await this.ask(address, true).settled;
    }

    /**
     * What there is to draw of a file now: all of it, or the part of that name with all it holds.
     * Nothing while it loads, when it could not be loaded, and when it has no such part.
     */
    partsOf(address: string, part: string | undefined): readonly MeshFilePart[] {
        const file = this.files.get(address);
        const parts = file?.parts;
        if (file === undefined || parts === undefined || part === undefined) {
            return parts ?? [];
        }
        const found = parts.filter(({ names }) => names.includes(part));
        if (found.length === 0 && !file.missingParts.has(part)) {
            file.missingParts.add(part);
            console.warn(missingMessage(address, part, parts));
        }
        return found;
    }
}
