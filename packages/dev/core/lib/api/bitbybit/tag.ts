import * as Inputs from "../inputs";
import type { ContextBase } from "../context";
import { resolveDto } from "@bitbybit-dev/base";
import type * as Resolved from "../resolved-inputs";
import type { PointSeer } from "./tag-types";
import { TAG_FARTHEST, TAG_HIDDEN_STYLE, TAG_LEAST_SIZE, TAG_PLATE_STYLE, TAG_STYLE } from "./tag.constants";

/**
 * Text labels pinned to 3D positions: a tag is an HTML text element placed over the canvas at the
 * screen position of a point in the scene, and it follows that point as the camera moves. Tags are
 * for showing names, measurements or other data next to geometry. `drawTag` and `drawTags` create
 * the elements and register them for updating; `create` only builds the description.
 */

export class Tag {
    private madeCount = 0;

    constructor(private readonly context: ContextBase) { }

    /**
     * Builds a tag description from its text, position, colors, size and depth behavior, without
     * drawing it; `drawTag` or `drawTags` put it on screen.
     * @param inputs - The text, the position, the colors, the size and the depth behavior
     * @returns The tag description, a new object
     * @example
     * ```typescript
     * const tag = bitbybit.tag.create({ text: "Lid", position: [0, 10, 0], colour: "#ffffff", size: 14, adaptDepth: true });
     * ```
     */
    create(inputs: Inputs.Tag.TagDto): Inputs.Tag.TagDto {
        const resolved = resolveDto(Inputs.Tag.TagDto, inputs) as Resolved.Tag.TagDto;
        const tag = new Inputs.Tag.TagDto();
        tag.text = resolved.text;
        tag.position = resolved.position;
        tag.colour = resolved.colour;
        tag.size = resolved.size;
        tag.adaptDepth = resolved.adaptDepth;
        if (resolved.background !== undefined) {
            tag.background = resolved.background;
        }
        return tag;
    }

    /**
     * Puts one tag on screen as a text element pinned to its 3D position, and keeps it following
     * that position.
     *
     * With `updatable` true and a `tagVariable` from an earlier draw, that tag is changed in place
     * instead of a new one being added.
     * @param inputs - The tag, whether it may be updated later and the earlier tag to update
     * @returns The drawn tag, carrying the id that identifies it
     * @ignore true
     * @example
     * ```typescript
     * const tag = bitbybit.tag.create({ text: "Lid", position: [0, 10, 0], colour: "#ffffff", size: 14, adaptDepth: false });
     * const drawn = bitbybit.tag.drawTag({ tag, updatable: false });
     * ```
     */
    drawTag(inputs: Inputs.Tag.DrawTagDto): Inputs.Tag.TagDto {
        const resolved = resolveDto(Inputs.Tag.DrawTagDto, inputs, { tag: Inputs.Tag.TagDto }) as Resolved.Tag.DrawTagDto;
        return this.changed(resolved.updatable ? resolved.tagVariable : undefined, resolved.tag) ?? this.put(resolved.tag);
    }

    /**
     * Puts several tags on screen, each a text element pinned to its 3D position.
     *
     * With `updatable` true and a `tagsVariable` from an earlier draw, the earlier tags are changed
     * in place: extra tags are added, and tags no longer in the list are removed.
     * @param inputs - The tags, whether they may be updated later and the earlier tags to update
     * @returns The drawn tags, each carrying the id that identifies it
     * @ignore true
     * @example
     * ```typescript
     * const tags = points.map((position, i) => bitbybit.tag.create({ text: "P" + i, position, colour: "#ffffff", size: 12, adaptDepth: false }));
     * const drawn = bitbybit.tag.drawTags({ tags, updatable: false });
     * ```
     */
    drawTags(inputs: Inputs.Tag.DrawTagsDto): Inputs.Tag.TagDto[] {
        const resolved = resolveDto(Inputs.Tag.DrawTagsDto, inputs) as Resolved.Tag.DrawTagsDto;
        const tags = resolved.tags.map(tag => resolveDto(Inputs.Tag.TagDto, tag));
        const drawn = (resolved.updatable ? resolved.tagsVariable : undefined) ?? [];
        drawn.splice(tags.length).forEach(tag => { this.takeAway(tag); });
        tags.forEach((tag, at) => { drawn[at] = this.changed(drawn[at], tag) ?? this.put(tag); });
        return drawn;
    }

    /**
     * Whether the page has a place for tags: the element around the canvas that they are put into.
     * @returns True when tags can be shown
     * @ignore true
     * @example
     * ```typescript
     * const canShowNames = bitbybit.tag.hasPlace();
     * ```
     */
    hasPlace(): boolean {
        return typeof document !== "undefined" && document.querySelector("." + this.context.canvasZoneClass) !== null;
    }

    /**
     * Moves every drawn tag to where its point is seen now, and hides those out of sight.
     *
     * An app that shows tags calls it before each frame.
     * @param seen - Works out where a point is seen, in pixels from the corner of the canvas, or gives nothing
     * @ignore true
     * @beta
     * @example
     * ```typescript
     * bitbybit.time.registerRenderFunction(() => bitbybit.tag.placeTags(([x, y, z]) => {
     *     const point = new THREE.Vector3(x, y, z);
     *     const distance = camera.position.distanceTo(point);
     *     point.project(camera);
     *     return Math.abs(point.z) < 1 ? { x: (1 + point.x) / 2 * canvas.clientWidth, y: (1 - point.y) / 2 * canvas.clientHeight, distance } : undefined;
     * }));
     * ```
     */
    placeTags(seen: PointSeer): void {
        this.context.tagBag.forEach(tag => {
            const element = tag.id === undefined ? null : document.getElementById(tag.id);
            if (element !== null) {
                element.textContent = tag.text;
                const resolved = resolveDto(Inputs.Tag.TagDto, tag) as Resolved.Tag.TagDto;
                element.style.cssText = this.styleNow(resolved, seen);
                element.style.color = resolved.colour;
                element.style.backgroundColor = resolved.background ?? "";
            }
        });
    }

    private styleNow({ position, size, adaptDepth, background }: Resolved.Tag.TagDto, seen: PointSeer): string {
        const at = seen(position);
        const sizeNow = at !== undefined && adaptDepth ? Math.ceil(this.context.remap(at.distance, 0, TAG_FARTHEST, size, TAG_LEAST_SIZE)) : size;
        if (at === undefined || sizeNow <= TAG_LEAST_SIZE) {
            return TAG_HIDDEN_STYLE;
        }
        const plate = background === undefined ? "" : ` ${TAG_PLATE_STYLE}`;
        return `${TAG_STYLE} font-size: ${sizeNow}px; left: ${at.x}px; top: ${at.y}px; display: inline;${plate}`;
    }

    private recorded(drawn: Inputs.Tag.TagDto): Inputs.Tag.TagDto | undefined {
        return this.context.tagBag.find(({ id }) => id === drawn.id);
    }

    private put(tag: Inputs.Tag.TagDto): Inputs.Tag.TagDto {
        const textNode = document.createElement("span");
        tag.id = `_tag${Date.now()}_${this.madeCount++}`;
        textNode.id = tag.id;
        textNode.textContent = tag.text;
        document.querySelector("." + this.context.canvasZoneClass)!.appendChild(textNode);
        tag.needsUpdate = true;
        this.context.tagBag.push(tag);
        return tag;
    }

    private changed(drawn: Inputs.Tag.TagDto | undefined, tag: Inputs.Tag.TagDto): Inputs.Tag.TagDto | undefined {
        const recorded = drawn === undefined ? undefined : this.recorded(drawn);
        return recorded === undefined ? undefined : Object.assign(recorded, { background: undefined }, tag, { id: recorded.id, needsUpdate: true });
    }

    private takeAway(drawn: Inputs.Tag.TagDto): void {
        const recorded = this.recorded(drawn);
        this.context.tagBag = this.context.tagBag.filter(tag => tag !== recorded);
        if (recorded?.id !== undefined) {
            document.getElementById(recorded.id)?.remove();
        }
    }
}
