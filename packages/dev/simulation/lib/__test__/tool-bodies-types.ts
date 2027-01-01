import type { Base } from "@bitbybit-dev/base";

export interface FlatTriangle {
    readonly corners: readonly [Base.Point3, Base.Point3, Base.Point3];
    readonly normal: Base.Vector3;
    readonly offset: number;
}

export interface SeenBody {
    readonly name: string;
    readonly look: string;
    readonly mesh: Base.Mesh3;
    readonly bounds: Base.BoundingBox;
    readonly directions: ReadonlyMap<string, readonly FlatTriangle[]>;
}
