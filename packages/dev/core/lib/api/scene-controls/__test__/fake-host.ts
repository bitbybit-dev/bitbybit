import type { Base } from "@bitbybit-dev/base";
import { vi } from "vitest";
import type { SceneCameraPlace, SceneNode } from "../scene-controls-types";
import type { SceneCameraPose, SceneControlsHost, SceneHighlight, SceneHit, SceneImage, SceneImagePlace, SceneRay, SceneStrokeBuffers, SceneStrokeLayer, SceneStrokeMesh } from "../scene-host-types";

type Vec3 = Base.Vector3;

const LETTER = 8;
const ONE_FRAME = 1 / 60;

export class FakeCanvas {
    texts: string[] = [];
    fills: string[] = [];
    readonly context: CanvasRenderingContext2D;

    constructor() {
        const known: Record<string, unknown> = {
            measureText: (text: string) => ({ width: text.length * LETTER }),
            createLinearGradient: () => ({ addColorStop: () => undefined }),
            fill: () => { this.fills.push(String(known["fillStyle"])); },
            fillText: (text: string) => { this.texts.push(text); },
        };
        this.context = new Proxy(Object.create(null) as CanvasRenderingContext2D, {
            get: (_, name) => (typeof name === "string" && name in known ? known[name] : () => undefined),
            set: (_, name, value) => {
                known[String(name)] = value;
                return true;
            },
        });
    }
}

export const stubCanvas = (): void => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => new FakeCanvas().context);
};

export class FakeImage implements SceneImage {
    readonly canvas = new FakeCanvas();
    shown: SceneImagePlace | undefined;
    disposed = false;
    paints = 0;
    width = 0;
    height = 0;

    paint(width: number, height: number, draw: (canvas: CanvasRenderingContext2D) => void): void {
        this.inUse();
        this.paints++;
        this.width = width;
        this.height = height;
        this.canvas.texts = [];
        draw(this.canvas.context);
    }

    place(place: SceneImagePlace): void {
        this.inUse();
        this.shown = place;
    }

    hide(): void {
        this.inUse();
        this.shown = undefined;
    }

    dispose(): void {
        this.disposed = true;
        this.shown = undefined;
    }

    private inUse(): void {
        if (this.disposed) {
            throw new Error("An image is used after it was disposed.");
        }
    }
}

export class FakeStrokes implements SceneStrokeMesh {
    vertices = 0;
    finite = true;
    points: Float32Array = new Float32Array();
    alphas: number[] = [];
    colors: string[] = [];
    disposed = false;

    constructor(readonly layer: SceneStrokeLayer) { }

    show({ positions, colors, vertexCount, indices, indexCount }: SceneStrokeBuffers): void {
        if (this.disposed) {
            throw new Error("Strokes are shown after they were disposed.");
        }
        this.vertices = vertexCount;
        this.points = positions.slice(0, vertexCount * 3);
        this.alphas = Array.from({ length: vertexCount }, (_, index) => colors[index * 4 + 3]!);
        this.colors = Array.from({ length: vertexCount }, (_, index) => [...colors.subarray(index * 4, index * 4 + 4)].map((share) => share.toFixed(3)).join(" "));
        this.finite = positions.subarray(0, vertexCount * 3).every(Number.isFinite) && colors.subarray(0, vertexCount * 4).every(Number.isFinite) && indices.subarray(0, indexCount).every((index) => index < vertexCount);
    }

    dispose(): void { this.disposed = true; }
}

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crossed = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
    const size = Math.hypot(...a);
    return [a[0] / size, a[1] / size, a[2] / size];
};

export const poseLooking = (eye: Vec3, target: Vec3, change: Partial<SceneCameraPose> = {}): SceneCameraPose => {
    const forward = unit(minus(target, eye));
    const right = unit(crossed(forward, [0, 1, 0]));
    const { width = 800, height = 600 } = change;
    return { eye, target, forward, right, up: crossed(right, forward), parallel: false, span: 2 * Math.tan(Math.PI / 8), width, height, middle: [width / 2, height / 2], near: 0.1, ...change };
};

export interface FakeMesh extends SceneNode {
    box: Base.BoundingBox;
    seeThrough?: boolean;
}

export const cube = (name: string, center: Vec3, half: number, parent: SceneNode | null = null, seeThrough: boolean = false): FakeMesh => ({
    name, parent, seeThrough, box: { min: [center[0] - half, center[1] - half, center[2] - half], max: [center[0] + half, center[1] + half, center[2] + half] },
});

const meets = ({ origin, direction }: SceneRay, { min, max }: Base.BoundingBox): number | undefined => {
    let near = 0;
    let far = Infinity;
    for (const axis of [0, 1, 2] as const) {
        const first = (min[axis] - origin[axis]) / direction[axis];
        const second = (max[axis] - origin[axis]) / direction[axis];
        near = Math.max(near, Math.min(first, second));
        far = Math.min(far, Math.max(first, second));
    }
    return near <= far ? near : undefined;
};

export class FakeHost implements SceneControlsHost {
    colorSpace: "linear" | "srgb" = "linear";
    pose: SceneCameraPose | undefined = poseLooking([0, 0, 5], [0, 0, 0]);
    scene: FakeMesh[] = [];
    background: string | undefined = "#101418";
    toned = false;
    readonly strokes: FakeStrokes[] = [];
    readonly images: FakeImage[] = [];
    readonly lit = new Map<string, SceneHighlight>();
    readonly moves: SceneCameraPlace[] = [];
    frames: ((seconds: number) => void) | undefined;
    disposed = false;

    constructor(readonly element: HTMLElement = document.createElement("canvas")) {
        document.body.append(this.element);
        this.element.getBoundingClientRect = () => new DOMRect(10, 20, this.pose?.width ?? 0, this.pose?.height ?? 0);
        this.element.setPointerCapture = () => undefined;
    }

    camera(): SceneCameraPose | undefined { return this.pose; }

    moveCamera(place: SceneCameraPlace): void {
        this.moves.push(place);
        if (this.pose) {
            const { parallel, span, width, height, middle, near } = this.pose;
            this.pose = poseLooking(place.eye, place.target, { parallel, span, width, height, middle, near });
        }
    }

    createStrokes(layer: SceneStrokeLayer): SceneStrokeMesh {
        const mesh = new FakeStrokes(layer);
        this.strokes.push(mesh);
        return mesh;
    }

    createImage(): SceneImage {
        const image = new FakeImage();
        this.images.push(image);
        return image;
    }

    meshes(): readonly SceneNode[] { return this.scene; }

    bounds(meshes: readonly SceneNode[]): Base.BoundingBox | undefined {
        const boxes = this.scene.filter((mesh) => meshes.includes(mesh)).map(({ box }) => box);
        const [first] = boxes;
        return first && boxes.reduce((all, { min, max }) => ({
            min: [Math.min(all.min[0], min[0]), Math.min(all.min[1], min[1]), Math.min(all.min[2], min[2])],
            max: [Math.max(all.max[0], max[0]), Math.max(all.max[1], max[1]), Math.max(all.max[2], max[2])],
        }), first);
    }

    pick(ray: SceneRay, wanted: (mesh: SceneNode) => boolean): SceneHit | undefined {
        const hits = this.scene.filter((mesh) => !mesh.seeThrough || wanted(mesh)).flatMap((mesh) => {
            const away = meets(ray, mesh.box);
            return away === undefined ? [] : [{ mesh, away }];
        }).sort((a, b) => a.away - b.away);
        const [first] = hits;
        return first && { mesh: first.mesh, point: [ray.origin[0] + ray.direction[0] * first.away, ray.origin[1] + ray.direction[1] * first.away, ray.origin[2] + ray.direction[2] * first.away] };
    }

    highlight(part: string, _meshes: readonly SceneNode[], highlight: SceneHighlight): void {
        if (highlight.strength > 0) {
            this.lit.set(part, highlight);
        } else {
            this.lit.delete(part);
        }
    }

    backdrop(): string | undefined { return this.background; }

    mixesLight(): boolean { return this.toned; }

    onFrame(draw: (seconds: number) => void): () => void {
        this.frames = draw;
        return () => { this.frames = undefined; };
    }

    dispose(): void { this.disposed = true; }

    run(seconds: number = 1): void {
        for (let passed = 0; passed < seconds; passed += ONE_FRAME) {
            this.frames?.(ONE_FRAME);
        }
    }

    screen(point: Vec3): [number, number] {
        const { eye, right, up, forward, parallel, span, height, middle } = this.pose!;
        const away = minus(point, eye);
        const along = (axis: Vec3): number => away[0] * axis[0] + away[1] * axis[1] + away[2] * axis[2];
        const units = (parallel ? span : along(forward) * span) / height;
        return [middle[0] + along(right) / units, middle[1] - along(up) / units];
    }

    seenNear(place: readonly [number, number], pixels: number): number {
        return Math.max(0, ...this.strokes.flatMap((strokes) => this.nearOf(strokes, place, pixels).map((index) => strokes.alphas[index]!)));
    }

    inksNear(place: readonly [number, number], pixels: number): string[] {
        return [...new Set(this.strokes.flatMap((strokes) => this.nearOf(strokes, place, pixels).filter((index) => strokes.alphas[index]! > 0).map((index) => strokes.colors[index]!)))].sort();
    }

    label(text: string): SceneImagePlace | undefined {
        return this.images.find(({ canvas, shown }) => (shown?.alpha ?? 0) > 0.5 && canvas.texts.includes(text))?.shown;
    }

    texts(): string[] {
        return this.images.filter(({ shown }) => shown && shown.alpha > 0.5).flatMap(({ canvas }) => canvas.texts);
    }

    private nearOf({ points, vertices }: FakeStrokes, [x, y]: readonly [number, number], pixels: number): number[] {
        return Array.from({ length: vertices }, (_, index) => index).filter((index) => {
            const [left, top] = this.screen([points[index * 3]!, points[index * 3 + 1]!, points[index * 3 + 2]!]);
            return Math.hypot(left - x, top - y) < pixels;
        });
    }
}

export interface PointerInit {
    id?: number;
    type?: "mouse" | "touch";
    buttons?: number;
    button?: number;
    time?: number;
}

export const layOut = (element: HTMLElement, own: { width: number; height: number; border?: number }, seen: { left: number; top: number; scale: number }): void => {
    const { width, height, border = 0 } = own;
    const across = width + 2 * border;
    const down = height + 2 * border;
    Object.defineProperties(element, { offsetWidth: { value: across }, offsetHeight: { value: down }, clientLeft: { value: border }, clientTop: { value: border } });
    element.getBoundingClientRect = () => new DOMRect(seen.left, seen.top, across * seen.scale, down * seen.scale);
};

export class Hand {
    now = 1000;

    constructor(private readonly host: FakeHost, private readonly type: "mouse" | "touch" = "mouse", private readonly id: number = 1) { }

    send(name: string, [x, y]: readonly [number, number], buttons: number): Event {
        const event = new MouseEvent(name, { bubbles: true, cancelable: true, composed: true, clientX: x + 10, clientY: y + 20, buttons, button: name === "pointermove" ? -1 : 0 });
        Object.defineProperties(event, { pointerId: { value: this.id }, pointerType: { value: this.type }, isPrimary: { value: this.id === 1 }, timeStamp: { value: this.now } });
        const failures: unknown[] = [];
        const note = ({ error }: ErrorEvent): void => { failures.push(error); };
        window.addEventListener("error", note);
        this.host.element.dispatchEvent(event);
        window.removeEventListener("error", note);
        if (failures.length > 0) {
            throw failures[0];
        }
        return event;
    }

    move(place: readonly [number, number]): Event { return this.send("pointermove", place, 0); }

    down(place: readonly [number, number]): Event { return this.send("pointerdown", place, 1); }

    drag(place: readonly [number, number]): Event { return this.send("pointermove", place, 1); }

    up(place: readonly [number, number]): Event { return this.send("pointerup", place, 0); }

    tap(place: readonly [number, number]): void {
        this.down(place);
        this.host.run(ONE_FRAME);
        this.now += 80;
        this.up(place);
    }
}

export const press = (key: string, target: EventTarget = document.body, more: KeyboardEventInit = {}): KeyboardEvent => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, composed: true, ...more });
    target.dispatchEvent(event);
    return event;
};

export const typeIn = (text: string, start: EventTarget = document.body): void => {
    press(text[0]!, start);
    const field = document.querySelector("input")!;
    field.value = text;
    field.dispatchEvent(new Event("input"));
    press("Enter", field);
};
