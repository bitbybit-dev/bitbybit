import type { MeshFilePart } from "@bitbybit-dev/base/lib/api/services/helpers/files/mesh-file-types";

/**
 * A mesh file that was asked for: its parts once it is loaded, until when a drawing is held up for it,
 * and until when it is not tried again once loading it has failed.
 * @beta
 */
export interface MeshFile {
    parts: readonly MeshFilePart[] | undefined;
    triedAgainFrom: number | undefined;
    settled: Promise<void>;
    readonly awaitedUntil: number;
    readonly missingParts: Set<string>;
}
