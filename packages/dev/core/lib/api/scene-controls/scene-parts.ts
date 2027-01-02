import type { Base } from "@bitbybit-dev/base";
import { distance2, distance3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { clamped, interpolated } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import type { CameraFlight } from "./camera-flight";
import type { SceneCameraPlace, SceneControlsProgress, SceneNode, ScenePartOptions } from "./scene-controls-types";
import type { SceneControlsHost, SceneHit } from "./scene-host-types";
import { drawCloseSign, drawPartMarker } from "./scene-part-markers";
import { joinedPieces, ownerOf, partMatcher, piecesOf } from "./scene-part-meshes";
import { cornerOf, markSpotsOf, middleOf, placeThatFits } from "./scene-part-view";
import type { NearMark, PartOwner, PartPiece, PartRecord, PartTarget } from "./scene-parts-types";
import { MILLISECONDS, PARTS } from "./scene-parts.constants";
import { SceneSpring } from "./scene-spring";
import { GLOWING, OPENING } from "./scene-spring.constants";
import type { StageTools } from "./scene-stage-types";

export class SceneParts {
    private readonly records: PartRecord[] = [];
    private readonly back = new SceneSpring(0, OPENING);
    private owners = new WeakMap<SceneNode, PartOwner | undefined>();
    private opened: PartRecord | undefined;
    private openedRoot: SceneNode | undefined;
    private box: Base.BoundingBox | undefined;
    private home: SceneCameraPlace | undefined;
    private hot: PartRecord | undefined;
    private surveyAt = 0;
    private locating = 0;
    private isDue = true;
    private pickAt = 0;
    private pickedPlace: Base.Vector2 | undefined;
    private touchedAt: Base.Point3 | undefined;
    private cross: Base.Vector2 | undefined;

    constructor(private readonly tools: StageTools, private readonly host: SceneControlsHost, private readonly flight: CameraFlight) { }

    get openPart(): string | undefined { return this.opened?.options.id; }

    get progress(): Omit<SceneControlsProgress, "sets"> {
        return { parts: this.records.map(({ options }) => options.id), found: this.records.filter(({ found }) => found).map(({ options }) => options.id) };
    }

    add(options: ScenePartOptions): void {
        if (this.has(options.id)) {
            throw new Error(`There is already a part called "${options.id}".`);
        }
        this.records.push({
            options, matches: this.matcherOf(options), glow: new SceneSpring(0, GLOWING), shown: new SceneSpring(0, OPENING), label: this.tools.label("plate"),
            pieces: [], marker: undefined, hidden: true, found: false, glowing: false,
        });
        this.surveyAt = 0;
        this.tools.stir();
    }

    has(id: string): boolean {
        return this.records.some(({ options }) => options.id === id);
    }

    remove(id: string): void {
        const record = this.records.find(({ options }) => options.id === id);
        if (record) {
            this.records.splice(this.records.indexOf(record), 1);
            this.dim(record);
            if (record === this.hot) {
                this.hover(undefined);
            }
            record.label.dispose();
            this.surveyAt = 0;
            if (record === this.opened) {
                this.close();
            }
            this.tools.stir();
        }
    }

    shows(control: string): boolean {
        const holders = this.records.filter(({ options }) => options.opens?.includes(control));
        return holders.length === 0 || holders.some((record) => record === this.opened);
    }

    opensWith(control: string): boolean {
        return this.opened?.options.opens?.includes(control) === true;
    }

    touched(control: string): Base.Point3 | undefined {
        return this.opensWith(control) ? this.touchedAt ?? this.opened?.marker ?? (this.box && middleOf(this.box)) : undefined;
    }

    open(id: string): boolean {
        const record = this.records.find(({ options }) => options.id === id);
        if (record && record !== this.opened) {
            this.survey();
            this.enter({ record, root: undefined });
        }
        return record !== undefined;
    }

    bounds(): Base.BoundingBox | undefined {
        this.survey();
        return this.host.bounds(this.records.flatMap(({ pieces }) => pieces.flatMap(({ meshes }) => meshes)));
    }

    close(): boolean {
        const { opened, home } = this;
        if (!opened) {
            return false;
        }
        this.opened = undefined;
        if (home) {
            this.fly(home, PARTS.flightHome);
        }
        this.tools.sound.play("open");
        this.tools.tell({ type: "close", part: opened.options.id });
        this.tools.stir();
        return true;
    }

    hover(place: Base.Vector2 | undefined): boolean {
        if (!place || this.records.length === 0) {
            this.hot = undefined;
            this.pickedPlace = undefined;
            return false;
        }
        if (this.opened) {
            this.hot = undefined;
            return this.overCross(place);
        }
        const now = performance.now();
        const still = this.pickedPlace && distance2(this.pickedPlace, place) === 0;
        if (now >= this.pickAt && (!still || now >= this.pickAt + PARTS.pickEvery * MILLISECONDS)) {
            const before = this.hot;
            this.hot = this.under(place)?.record;
            this.pickedPlace = place;
            this.pickAt = now + (performance.now() - now) * PARTS.pickCost;
            if (this.hot && this.hot !== before) {
                this.tools.sound.play("hover");
            }
        } else if (!still) {
            this.tools.stir();
        }
        return this.hot !== undefined;
    }

    marked(x: number, y: number): number {
        return (this.mark([x, y])?.pixels ?? Infinity) - PARTS.markerRoom;
    }

    reached(x: number, y: number): number {
        const marked = this.marked(x, y);
        const hit = marked === Infinity ? this.pick(x, y) : undefined;
        const record = hit && this.owner(hit.mesh)?.record;
        return record && record !== this.opened ? PARTS.bodyRoom : marked;
    }

    turned(): void {
        if (!this.opened) {
            this.home = undefined;
        }
    }

    tap(x: number, y: number, besideControl: boolean): boolean {
        if (this.opened && this.overCross([x, y])) {
            return this.close();
        }
        this.survey();
        const owner = this.under([x, y]);
        if (!owner) {
            return !besideControl && this.close();
        }
        if (owner.record !== this.opened) {
            this.enter(owner);
        }
        return true;
    }

    refresh(): void {
        if (!this.flight.flying) {
            this.turned();
        }
        if (this.records.length === 0) {
            return;
        }
        this.isDue ||= this.tools.unasked;
        if (this.tools.time >= this.surveyAt) {
            const start = performance.now();
            this.survey();
            this.surveyAt = this.tools.time + Math.max(PARTS.surveyEvery, (performance.now() - start) / MILLISECONDS * PARTS.surveyCost);
            this.locating = this.records.length;
            this.isDue = false;
        }
        const start = performance.now();
        while (this.locating > 0 && performance.now() - start < PARTS.locateBudget) {
            this.locating--;
            this.locate(this.records[this.locating]);
        }
        if (this.isDue || this.locating > 0) {
            this.tools.stir();
        }
        if (this.opened) {
            this.measure(this.opened);
        }
        for (const record of this.records) {
            const anchor = this.anchorOf(record);
            if (anchor) {
                record.marker = anchor;
                record.hidden = false;
            }
        }
    }

    draw(seconds: number): void {
        const { theme, lively, busy } = this.tools;
        const aside = interpolated(1, PARTS.hushed, busy);
        this.back.target = this.opened ? 1 : 0;
        const springs = [this.back];
        const closed = 1 - clamped(this.back.step(seconds, 0), 0, 1);
        this.records.forEach((record, order) => {
            record.glow.target = record === this.hot ? 1 : 0;
            record.shown.target = record.hidden ? 0 : 1;
            springs.push(record.glow, record.shown);
            this.light(record, Math.max(0, record.glow.step(seconds, theme.playfulness)));
            drawPartMarker(this.tools, record, closed * aside * clamped(record.shown.step(seconds, 0), 0, 1), order);
        });
        if (this.opened) {
            this.cross = this.tools.closeSpot() ?? (this.box && cornerOf(this.box, this.tools.view));
        }
        if (this.cross && closed < 1) {
            drawCloseSign(this.tools, this.cross, (1 - closed) * aside);
        }
        if (springs.some((spring) => !spring.resting) || (lively && this.records.length > 0)) {
            this.tools.stir();
        }
    }

    hide(): void {
        for (const record of this.records) {
            record.label.hide();
            this.dim(record);
        }
    }

    dispose(): void {
        for (const record of this.records) {
            this.dim(record);
            record.label.dispose();
        }
        this.records.length = 0;
        this.opened = undefined;
    }

    private anchorOf({ options: { anchor } }: PartRecord): Base.Point3 | undefined {
        return typeof anchor === "function" ? this.tools.ask(anchor) : anchor;
    }

    private viewOf({ view }: ScenePartOptions): SceneCameraPlace | undefined {
        return typeof view === "function" ? this.tools.ask(view) : view;
    }

    private matcherOf({ meshes }: ScenePartOptions): (node: SceneNode) => boolean {
        const matches = partMatcher(meshes);
        return (node) => this.tools.ask(() => matches(node), matches) ?? false;
    }

    private enter({ record, root, point }: PartTarget): void {
        const { tools, opened } = this;
        const { options } = record;
        const pose = tools.view.pose;
        if (opened) {
            this.opened = undefined;
            tools.tell({ type: "close", part: opened.options.id });
            if (this.openPart !== undefined || !this.has(options.id)) {
                return;
            }
        }
        this.openedRoot = root;
        this.touchedAt = point;
        this.cross = undefined;
        this.opened = record;
        this.box = undefined;
        this.measure(record);
        this.hot = undefined;
        record.found = true;
        if (options.focus) {
            this.home ??= { eye: pose.eye, target: pose.target };
            const place = this.viewOf(options) ?? (this.box && placeThatFits(this.box, pose, tools.roomBelow()));
            if (place) {
                this.fly(place, PARTS.flight);
            }
        }
        tools.sound.play("open");
        tools.buzz(PARTS.tapBuzz);
        tools.tell({ type: "open", part: options.id });
        tools.stir();
    }

    private measure(record: PartRecord): void {
        const piece = record.pieces.find(({ roots }) => roots.some((root) => root === this.openedRoot)) ?? this.nearestPiece(record);
        this.box = (piece && this.host.bounds(piece.meshes)) ?? this.box;
    }

    private fly(place: SceneCameraPlace, seconds: number): void {
        const { eye, target } = this.tools.view.pose;
        this.flight.start({ eye, target }, place, this.tools.calm ? 0 : seconds);
    }

    private survey(): void {
        this.owners = new WeakMap();
        const meshes = this.host.meshes();
        for (const record of this.records) {
            record.pieces = joinedPieces(piecesOf(meshes, record, (mesh) => this.owner(mesh)), (piece) => this.host.bounds(piece.meshes));
        }
    }

    private owner(mesh: SceneNode): PartOwner | undefined {
        if (!this.owners.has(mesh)) {
            this.owners.set(mesh, ownerOf(mesh, this.records));
        }
        return this.owners.get(mesh);
    }

    private pick(x: number, y: number): SceneHit | undefined {
        return this.host.pick(this.tools.view.ray(x, y), (mesh) => this.owner(mesh) !== undefined);
    }

    private mark(place: Base.Vector2): NearMark | undefined {
        const { view, coarse } = this.tools;
        const reach = coarse ? PARTS.markerReachCoarse : PARTS.markerReach;
        const near = this.opened ? [] : this.records.flatMap((record): NearMark[] => {
            const point = record.marker && !record.hidden && record.options.marker !== false ? view.project(record.marker) : undefined;
            const pixels = point?.ahead ? distance2([point.x, point.y], place) : Infinity;
            return pixels < reach ? [{ record, pixels }] : [];
        });
        return near.sort((first, second) => first.pixels - second.pixels)[0];
    }

    private under(place: Base.Vector2): PartTarget | undefined {
        const marked = this.mark(place)?.record;
        if (marked) {
            return { record: marked, root: this.nearestPiece(marked)?.roots[0] };
        }
        const hit = this.pick(place[0], place[1]);
        const owner = hit && this.owner(hit.mesh);
        return owner && { ...owner, point: hit.point };
    }

    private nearestPiece({ marker, pieces }: PartRecord): PartPiece | undefined {
        const from = marker ?? this.tools.view.pose.eye;
        const ranked = pieces.map((piece) => {
            const box = pieces.length > 1 ? this.host.bounds(piece.meshes) : undefined;
            return { piece, away: box ? distance3(middleOf(box), from) : Infinity };
        });
        return ranked.reduce<typeof ranked[number] | undefined>((best, each) => (best && best.away <= each.away ? best : each), undefined)?.piece;
    }

    private locate(record: PartRecord | undefined): void {
        if (!record || this.anchorOf(record)) {
            return;
        }
        const { eye } = this.tools.view.pose;
        const spots = record.pieces.flatMap((piece) => this.spots(piece));
        const before = record.marker;
        const rank = (point: Base.Point3): number => (before && distance3(point, before) === 0 ? 0 : distance3(point, eye));
        const found = spots.sort((first, second) => rank(first) - rank(second)).slice(0, PARTS.candidates).find((point) => this.inSight(point, record));
        record.hidden = found === undefined;
        if (found) {
            if (before && distance3(found, before) > 0 && spots.length > 1) {
                record.shown.jump(0);
            }
            record.marker = found;
        }
    }

    private spots({ meshes }: PartPiece): Base.Point3[] {
        const box = this.host.bounds(meshes);
        return box ? markSpotsOf(box, meshes.flatMap((mesh) => this.host.bounds([mesh]) ?? [])) : [];
    }

    private inSight(point: Base.Point3, record: PartRecord): boolean {
        const { view } = this.tools;
        const screen = view.project(point);
        if (!screen.ahead) {
            return false;
        }
        const hit = this.pick(screen.x, screen.y);
        return !hit || this.owner(hit.mesh)?.record === record || view.depthOf(hit.point) > view.depthOf(point);
    }

    private overCross(place: Base.Vector2): boolean {
        return this.opened !== undefined && this.cross !== undefined && distance2(this.cross, place) < PARTS.closeReach;
    }

    private light(record: PartRecord, heat: number): void {
        const { theme, view } = this.tools;
        const strength = heat * (theme.quiet ? PARTS.rimStrength : PARTS.fillStrength);
        if (strength <= PARTS.glowGone) {
            this.dim(record);
            return;
        }
        record.glowing = true;
        const width = PARTS.rimPixels * view.unitsPerPixel(record.marker ?? view.pose.target);
        this.host.highlight(record.options.id, record.pieces.flatMap(({ meshes }) => meshes), { rim: theme.quiet, color: theme.css.accent, strength, width });
    }

    private dim(record: PartRecord): void {
        if (record.glowing) {
            record.glowing = false;
            this.host.highlight(record.options.id, [], { rim: false, color: this.tools.theme.css.accent, strength: 0, width: 0 });
        }
    }
}
