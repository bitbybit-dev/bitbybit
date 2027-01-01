import type { MeshFileLook } from "@bitbybit-dev/base/lib/api/services/helpers/files/mesh-file-types";
import type * as Inputs from "./inputs";

export interface LookedMeshes {
    readonly look: MeshFileLook;
    readonly meshes: Inputs.Base.IndexedMesh[];
}
