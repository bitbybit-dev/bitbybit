import type { MeshFileLook, MeshFilePart } from "@bitbybit-dev/base/lib/api/services/helpers/files/mesh-file-types";
import { axesToMatrix, squareFrame } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { composed } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/matrices";
import { movedMesh } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-moved";
import { partsOfBodies } from "./draw-bodies";
import { BODY_LOOK } from "./draw-bodies.constants";
import { nearLines, warnedShapes } from "./draw-collisions";
import { mechanismLines } from "./draw-markers";
import type { BodiesDrawing, CollisionDrawing, DrawnMechanism, DrawnShape, LinkMeshOptions, MechanismDrawing, MechanismScene, ShapeMade, ShapeSource, ShapeToDraw } from "./draw-mechanism-types";
import type * as Inputs from "./inputs";
import type { MeshFiles } from "./mesh-files";
import type { MeshFile } from "./mesh-files-types";

type LinkShape = Inputs.Simulation.LinkShape;
type Matrix = Inputs.Base.TransformMatrix;

const TURNED_OVER: Matrix = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

const placeOf = ({ frame: { origin, normal, direction }, scale = 1 }: LinkShape, link: Matrix): Matrix | undefined => {
    const axes = squareFrame(origin, normal, direction);
    const scaled: Matrix = [scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, 1];
    return typeof axes === "string" ? undefined : composed([scaled, axesToMatrix(axes), link]);
};

const lookOf = (look: MeshFileLook | undefined, { color, tint }: ShapeSource): MeshFileLook | undefined => {
    if (tint !== undefined) {
        return { ...BODY_LOOK, ...tint };
    }
    return look ?? (color === undefined ? undefined : { ...BODY_LOOK, color });
};

const optionsOf = (look: MeshFileLook | undefined, colorLinks: string): LinkMeshOptions => {
    const color = look?.color ?? colorLinks;
    const plain = { faceColour: color, backFaceColour: color, backFaceOpacity: look?.opacity ?? 1, drawTwoSided: look?.isTwoSided ?? true };
    return look === undefined ? plain : { ...plain, look: { color, metallic: look.metallic, roughness: look.roughness, opacity: look.opacity, faces: [] } };
};

const shapesIn = ({ pose: { links }, style: { drawShapes, colorLinks } }: Pick<MechanismDrawing<unknown>, "pose" | "style">): ShapeToDraw[] => (drawShapes ? links.flatMap(({ link, matrix, shape, addOns = [] }) => [
    ...(shape === undefined ? [] : [{ key: JSON.stringify([link]), link, matrix, shape, colorLinks }]),
    ...addOns.map(addOn => ({ key: JSON.stringify([link, addOn.name]), link: undefined, matrix, shape: addOn, colorLinks })),
]) : []);

const filesIn = (shapes: readonly ShapeToDraw[]): string[] => shapes.flatMap(({ shape: { file } }) => file ?? []);

const isSameSource = (first: ShapeSource, second: ShapeSource): boolean =>
    first.file === second.file && first.part === second.part && first.isMirrored === second.isMirrored && first.colorLinks === second.colorLinks
    && first.color === second.color && first.tint?.color === second.tint?.color && first.tint?.opacity === second.tint?.opacity
    && (first.bodies === second.bodies || JSON.stringify(first.bodies) === JSON.stringify(second.bodies));

/**
 * Draws a mechanism's pose as one object of the scene and moves it in place. A link is drawn as
 * lines until the file of its shape is loaded, and for good when it has none; a shape made of bodies
 * is there at once. Its shape and what is fastened to it are drawn once and then only placed. Whatever
 * else is fastened to the object stays. What a collision check found is drawn the same way: the bodies
 * again in the color of a warning, laid over themselves.
 * @beta
 */
export class MechanismDrawings<TNode extends object, TRoot extends TNode> {
    private readonly drawn = new WeakMap<object, DrawnMechanism<TNode, TRoot>>();

    constructor(private readonly scene: MechanismScene<TNode, TRoot>, private readonly filesHere: () => MeshFiles) { }

    /**
     * Draws the pose, for an updatable drawing in place of the earlier one it is handed.
     *
     * @returns The object that holds the drawing, or nothing when there is nothing to draw
     */
    draw(drawing: MechanismDrawing<TRoot>): TRoot | undefined {
        const { pose, style, widths, earlier, finish } = drawing;
        return this.drawBodies({ shapes: shapesIn(drawing), linesBeside: shaped => mechanismLines(pose, style, widths, shaped), updatable: style.updatable, earlier, finish });
    }

    /**
     * Draws what a collision check found, in place of the earlier drawing it is handed: the bodies in the
     * color of a warning, the outlines along which they cross, and a line between those that are only near.
     *
     * @returns The object that holds the drawing, or nothing when nothing is near anything
     */
    drawCollisions({ report, style, widths, earlier, finish }: CollisionDrawing<TRoot>): TRoot | undefined {
        return this.drawBodies({ shapes: warnedShapes(report, style), linesBeside: () => nearLines(report, style, widths), updatable: true, earlier, finish });
    }

    private drawBodies(drawing: BodiesDrawing<TRoot>): TRoot | undefined {
        const previous = drawing.updatable ? drawing.earlier : undefined;
        filesIn(drawing.shapes).forEach(file => { this.files.ask(file, previous === undefined); });
        const made = this.shapesMade(drawing, previous === undefined ? undefined : this.drawn.get(previous)?.shapes);
        const root = previous ?? this.scene.newRoot();
        const known = this.drawn.get(root) ?? this.begun(root, drawing);
        known.drawing = drawing;
        this.fill(root, known, made);
        if (known.lines.size === 0 && known.shapes.size === 0 && known.waiting.size === 0) {
            this.drawn.delete(root);
            this.scene.remove(root);
            return undefined;
        }
        drawing.finish(root);
        return root;
    }

    /**
     * Waits until every shape a drawing still waits for is drawn or cannot be, though for no file longer
     * than a while after it was first asked for, so a drawing that is redrawn and awaited at every frame
     * does not stand still again and again. Anything that is no mechanism's drawing waits for nothing.
     */
    async shapesArrived(drawn: object | undefined): Promise<void> {
        const now = Date.now();
        const files = drawn === undefined ? [] : [...this.drawn.get(drawn)?.waiting ?? []].filter(({ awaitedUntil }) => awaitedUntil > now);
        if (files.length === 0) {
            return;
        }
        let timer: ReturnType<typeof setTimeout> | undefined;
        const enough = new Promise<void>(resolve => { timer = setTimeout(resolve, Math.max(...files.map(({ awaitedUntil }) => awaitedUntil)) - now); });
        await Promise.race([Promise.all(files.map(({ settled }) => settled)), enough]);
        clearTimeout(timer);
    }

    private get files(): MeshFiles {
        return this.filesHere();
    }

    private begun(root: TRoot, drawing: BodiesDrawing<TRoot>): DrawnMechanism<TNode, TRoot> {
        [...this.scene.childrenOf(root)].forEach(child => { this.scene.remove(child); });
        const begun: DrawnMechanism<TNode, TRoot> = { drawing, lines: new Map(), shapes: new Map(), waiting: new Set() };
        this.drawn.set(root, begun);
        return begun;
    }

    private fill(root: TRoot, known: DrawnMechanism<TNode, TRoot>, made: readonly ShapeMade<TRoot>[]): void {
        const { linesBeside, updatable, shapes: asked } = known.drawing;
        const shapes = new Map(made.map(shape => [shape.key, this.shapeOf(root, shape)]));
        known.shapes.forEach(({ body }, key) => {
            if (shapes.get(key)?.body !== body) {
                this.scene.remove(body);
            }
        });
        known.shapes = shapes;
        const groups = linesBeside(new Set([...shapes.values()].flatMap(({ link }) => link ?? [])));
        known.lines.forEach((line, name) => {
            if (!updatable || !groups.some(group => group.name === name)) {
                this.scene.remove(line);
            }
        });
        known.lines = new Map(groups.map(group => {
            const kept = updatable ? known.lines.get(group.name) : undefined;
            const line = this.scene.drawLines(group, updatable, kept);
            if (line !== kept) {
                this.scene.attach(line, root);
            }
            return [group.name, line];
        }));
        this.waitFor(new Set(filesIn(asked).map(file => this.files.ask(file, false))), root, known);
    }

    private shapesMade(drawing: BodiesDrawing<TRoot>, known: ReadonlyMap<string, DrawnShape<TRoot>> | undefined): ShapeMade<TRoot>[] {
        return drawing.shapes.flatMap(({ key, link, matrix, shape, colorLinks, tint }) => {
            const { file, part, bodies, mirrored: isMirrored = false, color } = shape;
            const from: ShapeSource = { file, part, bodies, isMirrored, color, colorLinks, tint };
            const place = placeOf(shape, matrix);
            const earlier = known?.get(key);
            const kept = earlier !== undefined && isSameSource(earlier.from, from) ? earlier.body : undefined;
            const parts = place === undefined || kept !== undefined ? [] : this.partsOf(from);
            return place === undefined || (kept === undefined && parts.length === 0) ? [] : [{ key, link, from, place, kept, parts }];
        });
    }

    private shapeOf(root: TRoot, { link, from, place, kept, parts }: ShapeMade<TRoot>): DrawnShape<TRoot> {
        const body = kept ?? this.bodyOf(parts, from, root);
        this.scene.place(body, place);
        return { from, link, body };
    }

    private partsOf({ file, part, bodies }: ShapeSource): readonly MeshFilePart[] {
        if (bodies !== undefined) {
            return partsOfBodies(bodies);
        }
        return file === undefined ? [] : this.files.partsOf(file, part);
    }

    private bodyOf(parts: readonly MeshFilePart[], from: ShapeSource, root: TRoot): TRoot {
        const { isMirrored, colorLinks, tint } = from;
        const body = this.scene.newRoot();
        this.scene.attach(body, root);
        parts.forEach(({ mesh, look }) => {
            const drawn = this.scene.drawMesh(isMirrored ? movedMesh(TURNED_OVER, mesh) : mesh, optionsOf(lookOf(look, from), colorLinks), tint !== undefined);
            if (drawn !== undefined) {
                this.scene.attach(drawn, body);
            }
        });
        return body;
    }

    private waitFor(wanted: ReadonlySet<MeshFile>, root: TRoot, known: DrawnMechanism<TNode, TRoot>): void {
        known.waiting.forEach(file => {
            if (!wanted.has(file)) {
                known.waiting.delete(file);
            }
        });
        wanted.forEach(file => {
            if (file.parts !== undefined || file.triedAgainFrom !== undefined || known.waiting.has(file)) {
                return;
            }
            known.waiting.add(file);
            void file.settled.then(() => {
                const isWaitedFor = known.waiting.delete(file);
                if (isWaitedFor && file.parts !== undefined && !this.scene.isGone(root)) {
                    this.fill(root, known, this.shapesMade(known.drawing, known.shapes));
                    known.drawing.finish(root);
                    this.scene.askForFrame();
                }
            });
        });
    }
}
