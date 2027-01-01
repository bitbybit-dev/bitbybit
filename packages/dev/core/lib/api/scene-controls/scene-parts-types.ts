import type { Base } from "@bitbybit-dev/base";
import type { ScenePartOptions, SceneNode } from "./scene-controls-types";
import type { SceneLabel } from "./scene-label";
import type { SceneSpring } from "./scene-spring";

export interface PartPiece {
    readonly roots: SceneNode[];
    readonly meshes: SceneNode[];
}

export interface PartRecord {
    readonly options: ScenePartOptions;
    readonly matches: (node: SceneNode) => boolean;
    readonly glow: SceneSpring;
    readonly shown: SceneSpring;
    readonly label: SceneLabel;
    pieces: PartPiece[];
    marker: Base.Point3 | undefined;
    hidden: boolean;
    found: boolean;
    glowing: boolean;
}

export interface PartTarget {
    readonly record: PartRecord;
    readonly root: SceneNode | undefined;
    readonly point?: Base.Point3 | undefined;
}

export interface NearMark {
    readonly record: PartRecord;
    readonly pixels: number;
}

export interface PartOwner extends PartTarget {
    readonly record: PartRecord;
    readonly root: SceneNode;
}
