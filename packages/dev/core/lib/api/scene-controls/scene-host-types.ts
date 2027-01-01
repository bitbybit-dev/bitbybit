import type { Base } from "@bitbybit-dev/base";
import type { SceneCameraPlace, SceneNode } from "./scene-controls-types";

/**
 * How the camera sees the scene in this frame, in world coordinates and CSS pixels.
 * @beta Fields may be added.
 */
export interface SceneCameraPose {
    /** Where the camera stands. */
    eye: Base.Point3;
    /** The direction of the right side of the picture, of length 1. */
    right: Base.Vector3;
    /** The direction of the top of the picture, of length 1. */
    up: Base.Vector3;
    /** The direction the camera looks in, of length 1. */
    forward: Base.Vector3;
    /** Whether the picture has no perspective. */
    parallel: boolean;
    /** How much of the scene the height of the picture shows: at a distance of 1 in perspective, everywhere without it. */
    span: number;
    /** The width of the picture. */
    width: number;
    /** The height of the picture. */
    height: number;
    /** The pixel straight ahead of the camera: the middle of the picture, unless its view is shifted to make room for a panel. */
    middle: Base.Point2;
    /** The distance in front of the camera where the picture starts. */
    near: number;
    /** The point the camera turns around. */
    target: Base.Point3;
}

/**
 * A half line that starts at a point.
 * @beta Fields may be added.
 */
export interface SceneRay {
    /** Where it starts. */
    origin: Base.Point3;
    /** The way it runs, of length 1. */
    direction: Base.Vector3;
}

/**
 * Where strokes are drawn: in the scene with a faint rest behind objects, in front of the scene, or
 * in front of everything the controls draw.
 * @beta More may be added.
 */
export type SceneStrokeLayer = "surface" | "front" | "overlay";

/**
 * The triangles of all strokes in a layer. The arrays are longer than what is in use and are replaced
 * when they run out of room.
 * @beta Fields may be added.
 */
export interface SceneStrokeBuffers {
    /** Three numbers per vertex, in world coordinates. */
    readonly positions: Float32Array<ArrayBuffer>;
    /** Red, green, blue and alpha per vertex, in the color space the host asks for. */
    readonly colors: Float32Array<ArrayBuffer>;
    /** Three vertices per triangle. */
    readonly indices: Uint32Array<ArrayBuffer>;
    /** How many vertices are in use. */
    readonly vertexCount: number;
    /** How many indices are in use. */
    readonly indexCount: number;
}

/**
 * The mesh that shows the strokes of one layer.
 * @beta Fields may be added.
 */
export interface SceneStrokeMesh {
    /**
     * Shows new strokes in place of the ones before.
     * @param strokes - The triangles to show
     */
    show(strokes: SceneStrokeBuffers): void;
    /** Removes the mesh and frees its buffers. */
    dispose(): void;
}

/**
 * Where an image stands in the scene.
 * @beta Fields may be added.
 */
export interface SceneImagePlace {
    /** The middle of the image. */
    center: Base.Point3;
    /** From the left edge to the right one. */
    across: Base.Vector3;
    /** From the bottom edge to the top one. */
    up: Base.Vector3;
    /** How visible it is, from 0 to 1. */
    alpha: number;
    /** Images and layers of strokes with a higher number are drawn over lower ones; the `front` strokes are at 0. */
    order: number;
}

/**
 * A flat picture in the scene, such as a label.
 * @beta Fields may be added.
 */
export interface SceneImage {
    /**
     * Draws the picture anew.
     * @param width - The width in CSS pixels
     * @param height - The height in CSS pixels
     * @param draw - Draws into a cleared canvas of that size
     */
    paint(width: number, height: number, draw: (canvas: CanvasRenderingContext2D) => void): void;
    /**
     * Shows the picture at a place, in front of the scene.
     * @param place - Where it stands and how visible it is
     */
    place(place: SceneImagePlace): void;
    /** Hides the picture and keeps it for later. */
    hide(): void;
    /** Removes the picture and frees its texture. */
    dispose(): void;
}

/**
 * How a part is made to stand out.
 * @beta Fields may be added.
 */
export interface SceneHighlight {
    /** Whether only the rim of the part lights up, or all of it. */
    rim: boolean;
    /** The color, as a hex text. */
    color: string;
    /** How visible it is, from 0 to 1. */
    strength: number;
    /** The width of the rim in scene units. */
    width: number;
}

/**
 * The place where a ray meets a mesh.
 * @beta Fields may be added.
 */
export interface SceneHit {
    /** The mesh, as the engine holds it. */
    mesh: SceneNode;
    /** The point on it, in world coordinates. */
    point: Base.Point3;
}

/**
 * Everything the controls need from an engine. The renderer packages each bring one; an application
 * with a scene of its own kind can write another.
 * @beta More may be asked of an engine as more kinds of controls follow.
 */
export interface SceneControlsHost {
    /** The element whose pointer events belong to the scene, usually its canvas. */
    readonly element: HTMLElement;
    /** The color space vertex colors are read in. */
    readonly colorSpace: "linear" | "srgb";
    /**
     * Reads the camera.
     * @returns How it sees the scene, or undefined while there is none
     */
    camera(): SceneCameraPose | undefined;
    /**
     * Puts the camera at a place at once.
     * @param place - Where it stands and what it turns around
     */
    moveCamera(place: SceneCameraPlace): void;
    /**
     * Makes the mesh of a layer of strokes.
     * @param layer - Where the strokes are drawn
     * @returns The mesh, still without strokes
     */
    createStrokes(layer: SceneStrokeLayer): SceneStrokeMesh;
    /**
     * Makes a picture that stands in the scene.
     * @returns The picture, still hidden
     */
    createImage(): SceneImage;
    /**
     * Lists the visible meshes of the scene without the ones the controls draw.
     * @returns The meshes, as the engine holds them
     */
    meshes(): readonly SceneNode[];
    /**
     * Measures meshes in world coordinates.
     * @param meshes - Meshes from `meshes`
     * @returns The box around all of them, or undefined for none
     */
    bounds(meshes: readonly SceneNode[]): Base.BoundingBox | undefined;
    /**
     * Finds the first visible mesh a ray meets, whether or not the application lets it be picked. A
     * mesh that lets light through is passed over unless it is asked for.
     * @param ray - The ray, in world coordinates
     * @param wanted - Tells whether a mesh counts even when it lets light through
     * @returns The mesh and the point, or undefined when the ray meets nothing
     */
    pick(ray: SceneRay, wanted: (mesh: SceneNode) => boolean): SceneHit | undefined;
    /**
     * Makes a part stand out, or stops it with a strength of 0.
     * @param part - The part
     * @param meshes - Its meshes
     * @param highlight - How it stands out
     */
    highlight(part: string, meshes: readonly SceneNode[], highlight: SceneHighlight): void;
    /**
     * Tells the color behind the scene.
     * @returns A hex color, `transparent` where the page shows through, or undefined when it cannot be told, as with a picture
     */
    backdrop(): string | undefined;
    /**
     * Tells whether see-through colors are mixed as amounts of light, as in a scene that is drawn into an
     * image first and toned afterwards, and not as the colors of the screen. The controls then change how
     * see-through they are, so that they look alike either way.
     * @returns True while colors are mixed as light
     */
    mixesLight(): boolean;
    /**
     * Asks to be called before every frame.
     * @param draw - Called with the seconds since the frame before
     * @returns A function that ends the calls
     */
    onFrame(draw: (seconds: number) => void): () => void;
    /** Removes whatever the host itself added to the scene. */
    dispose(): void;
}
