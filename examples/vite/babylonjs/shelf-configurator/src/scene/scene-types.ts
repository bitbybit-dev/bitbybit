import type { ArcRotateCamera, DefaultRenderingPipeline, DirectionalLight, Scene, ShadowGenerator, Vector3 } from "@babylonjs/core";
import type { BitByBitBase } from "@bitbybit-dev/babylonjs";
import type { LightBox } from "../light/light-types";
import type { HourId, Point } from "../shelf/shelf-types";

export interface Stage {
    scene: Scene;
    camera: ArcRotateCamera;
    sun: DirectionalLight;
    shadows: ShadowGenerator;
    pipeline: DefaultRenderingPipeline;
}

export interface Covered {
    right: number;
    bottom: number;
}

export interface Fit {
    target: Vector3;
    radius: number;
}

export interface MaterialLook {
    texture?: string;
    tint?: Point;
    roughness?: number;
    metallic?: number;
    relief?: number;
    matte?: boolean;
    shine?: number;
    sunShine?: number;
    sheenLimit?: number;
}

export type Lay = (point: Point, normal: Point) => [u: number, v: number];

export type Move = (point: Point) => Point;

export interface SurfacePaint {
    box: LightBox;
    lay?: Lay | undefined;
    colour?: Point | undefined;
    shade?: ((normal: Point) => number) | undefined;
    move?: Move | undefined;
}

export interface Triangles {
    points: Float32Array;
    normals: Float32Array;
}

export type SceneControls = ReturnType<BitByBitBase["sceneControls"]["create"]>;

export interface ShelfControls {
    highlight: (key?: string) => void;
    showDividersOf: (columns: number) => void;
    followHour: (hour: HourId) => void;
}
