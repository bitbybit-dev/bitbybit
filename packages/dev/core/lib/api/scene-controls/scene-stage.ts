import type { Base } from "@bitbybit-dev/base";
import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { CameraFlight } from "./camera-flight";
import { SceneBackdrop } from "./scene-backdrop";
import type {
    SceneControlEvent, SceneControlRest, SceneControlsOptions, SceneControlsProgress, SceneControlStyle, SceneControlWords, ScenePartOptions,
} from "./scene-controls-types";
import type { PageBand } from "./scene-element-types";
import { SceneCursor } from "./scene-cursor";
import { SceneEntry } from "./scene-entry";
import { SceneCelebration } from "./scene-celebration";
import { followFonts } from "./scene-fonts";
import { SceneGuard } from "./scene-guard";
import type { SceneControlsHost, SceneImage, SceneStrokeMesh } from "./scene-host-types";
import { SceneInput } from "./scene-input";
import type { SceneInputTarget } from "./scene-input-types";
import { SceneLabel } from "./scene-label";
import { SceneLabelRoom } from "./scene-label-room";
import { SceneLightMixing } from "./scene-light-mixing";
import { SceneLimits } from "./scene-limits";
import type { LabelKind } from "./scene-label-types";
import { SceneNumbers } from "./scene-numbers";
import { SceneOpenRoom } from "./scene-open-room";
import { placeOnPage } from "./scene-element";
import { liftOverPage } from "./scene-page-cover";
import { SceneParts } from "./scene-parts";
import { SceneSets } from "./scene-sets";
import { SceneShowing } from "./scene-showing";
import { SceneSound } from "./scene-sound";
import type { StageControl, StageTools } from "./scene-stage-types";
import { SceneSpring } from "./scene-spring";
import { isCalled, StageControls } from "./scene-stage-controls";
import { OPENING } from "./scene-spring.constants";
import { BESIDE, ENGLISH_WORDS, LONGEST_FRAME, LOYALTY, REACH, REACH_COARSE } from "./scene-stage.constants";
import { SceneStrokes } from "./scene-strokes";
import { knownRgb, sceneThemeOf } from "./scene-style";
import type { SceneRgb, SceneTheme } from "./scene-style-types";
import type { SceneValueInfo, SceneValuesPort } from "./scene-values-types";
import { SceneView } from "./scene-view";

const newAudio = (): BaseAudioContext | undefined => (typeof AudioContext === "undefined" ? undefined : new AudioContext());

const prefersCalm = (view: Window | null): boolean => view?.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export class SceneStage implements StageTools, SceneInputTarget {
    readonly port: SceneValuesPort;
    ended = false;
    readonly view = new SceneView();
    readonly surface = new SceneStrokes(this.view);
    readonly front = new SceneStrokes(this.view);
    readonly overlay = new SceneStrokes(this.view);
    readonly labelRoom = new SceneLabelRoom();
    readonly openRoom = new SceneOpenRoom();
    readonly sound = new SceneSound(newAudio);
    readonly numbers: SceneNumbers;
    readonly limits = new SceneLimits((key) => this.describe(key));
    readonly words: SceneControlWords;
    readonly entry: SceneEntry;
    readonly parts: SceneParts;
    readonly calm: boolean;
    readonly lively: boolean;
    unasked = true;
    theme: SceneTheme;
    print = "";
    time = 0;
    held: StageControl | undefined;
    onEvent: (event: SceneControlEvent) => void = () => undefined;
    backdrop: "auto" | "dark" | "light";
    private style: SceneControlStyle;
    private dark: SceneTheme;
    private light: SceneTheme;
    private lit: string | undefined;
    private opensNext: string | undefined;
    private active: StageControl | undefined;
    private drawing = false;
    private stirring = false;
    private fonts = 0;
    private readonly asking = new SceneGuard();
    private readonly controls = new StageControls([this.surface, this.front, this.overlay], (group) => this.parts.shows(group));
    private readonly infos = new Map<string, SceneValueInfo | undefined>();
    private readonly numbersNow = new Map<string, number>();
    private readonly flight = new CameraFlight();
    private readonly celebration = new SceneCelebration();
    private readonly sets = new SceneSets((key) => this.describe(key));
    private readonly using = new SceneSpring(0, OPENING);
    private readonly mixing: SceneLightMixing;
    private readonly behind: SceneBackdrop;
    private readonly cursor: SceneCursor;
    private readonly input: SceneInput;
    private readonly meshes: [mesh: SceneStrokeMesh, strokes: SceneStrokes][];
    private readonly endings: (() => void)[];
    private readonly requestRender: (() => void) | undefined;
    private readonly showing: SceneShowing;

    constructor(private readonly host: SceneControlsHost, options: SceneControlsOptions, style: SceneControlStyle) {
        const { ownerDocument } = host.element;
        const { requestRender, shownWhile } = options;
        this.behind = new SceneBackdrop(host.element);
        this.cursor = new SceneCursor(host.element);
        this.mixing = new SceneLightMixing(host.colorSpace);
        this.port = options.values;
        this.requestRender = requestRender && ((): void => { this.ask(requestRender); });
        this.showing = new SceneShowing(shownWhile && ((): boolean => this.ask(shownWhile) !== false));
        this.backdrop = options.backdrop ?? "auto";
        this.calm = options.reducedMotion ?? prefersCalm(ownerDocument.defaultView);
        this.lively = !this.calm && !requestRender;
        this.numbers = new SceneNumbers(options.language);
        this.words = { ...ENGLISH_WORDS, ...options.words };
        this.style = style;
        this.dark = sceneThemeOf(style, true, host.colorSpace);
        this.light = sceneThemeOf(style, false, host.colorSpace);
        this.theme = this.dark;
        this.restyle(style);
        this.sound.enable(options.sound ?? false);
        this.entry = new SceneEntry(host.element, this.numbers, this.words);
        this.entry.onNext = (backwards) => { this.typeNext(backwards); };
        this.entry.onChange = () => { this.stir(); };
        this.parts = new SceneParts(this, host, this.flight);
        this.endings = [
            this.port.subscribe(() => { this.valuesChanged(); }),
            host.onFrame((seconds) => { this.ask(() => { this.frame(Math.min(LONGEST_FRAME, seconds)); }, this); }),
            followFonts(ownerDocument, () => { this.fontsLoaded(); }),
        ];
        this.meshes = [[host.createStrokes("surface"), this.surface], [host.createStrokes("front"), this.front], [host.createStrokes("overlay"), this.overlay]];
        this.input = new SceneInput(host.element, this);
    }

    get resting(): SceneControlRest { return this.style.resting; }

    get coarse(): boolean { return this.input.pointer.coarse; }

    get busy(): number { return clamped(this.using.value, 0, 1); }

    get currentStyle(): SceneControlStyle { return this.style; }

    get visible(): boolean { return this.showing.now; }

    get openPart(): string | undefined { return this.opensNext ?? this.parts.openPart; }

    get takesEscape(): boolean { return this.entry.open || this.held !== undefined || (this.visible && this.openPart !== undefined); }

    get takesNumbers(): boolean { return this.numbersGoTo() !== undefined; }

    get takesPointer(): boolean { return this.held !== undefined || this.cursor.isOverControl; }

    get progress(): SceneControlsProgress {
        return { ...this.parts.progress, sets: this.sets.progress(this.controls.keys) };
    }

    takesKey(event: KeyboardEvent): boolean { return this.input.takes(event); }

    ask<T>(call: () => T, owner: unknown = call): T | undefined {
        return this.asking.ask(call, owner);
    }

    describe(key: string): SceneValueInfo | undefined {
        if (!this.infos.has(key)) {
            const info = this.ask(() => this.port.describe(key), key);
            if (this.asking.isFailing(key)) {
                return undefined;
            }
            this.infos.set(key, info);
        }
        return this.infos.get(key);
    }

    numberNow(key: string): number | undefined {
        const value = this.numbersNow.get(key) ?? this.describe(key)?.value;
        return typeof value === "number" ? value : undefined;
    }

    showNumber(key: string, value: number): void {
        this.numbersNow.set(key, value);
    }

    opened(group: string): boolean {
        return this.parts.opensWith(group);
    }

    touched(group: string): Base.Point3 | undefined {
        return this.parts.touched(group);
    }

    roomBelow(): number {
        return Math.max(0, ...this.openedControls().map(({ roomBelow }) => roomBelow));
    }

    liftOverPage(band: PageBand): number {
        return liftOverPage(this.host.element, band);
    }

    pageSpot(): Base.Vector2 {
        return placeOnPage(this.host.element, [0, 0]);
    }

    closeSpot(): Base.Vector2 | undefined {
        return this.openedControls().find(({ closeSpot }) => closeSpot !== undefined)?.closeSpot;
    }

    matches(set: string, key: string): boolean {
        return this.sets.startedBeside(set, key, this.controls.keys);
    }

    label(kind: LabelKind): SceneLabel {
        return new SceneLabel(this.image(), this.view, kind);
    }

    image(): SceneImage {
        return this.host.createImage();
    }

    color(hex: string): SceneRgb {
        return knownRgb(hex, this.host.colorSpace);
    }

    celebrate(): void {
        const box = this.parts.bounds() ?? this.host.bounds(this.host.meshes());
        if (box && this.visible) {
            this.celebration.start(box, this.calm);
            this.sound.play("set");
            this.stir();
        }
    }

    stir(): void {
        if (this.drawing) {
            this.stirring = true;
        } else if (!this.ended) {
            this.requestRender?.();
        }
    }

    buzz(milliseconds: number): void {
        if (this.coarse && !this.calm && typeof navigator !== "undefined" && "vibrate" in navigator) {
            navigator.vibrate(milliseconds);
        }
    }

    tell(event: SceneControlEvent): void {
        if (event.type === "open" && this.coarse) {
            this.activate(this.openedControls()[0]);
        }
        this.onEvent(event);
    }

    restyle(style: SceneControlStyle): void {
        const { colorSpace } = this.host;
        const [dark, light] = [sceneThemeOf(style, true, colorSpace), sceneThemeOf(style, false, colorSpace)];
        this.sound.use(style);
        this.dark = dark;
        this.light = light;
        this.style = style;
        this.stir();
    }

    add(added: readonly StageControl[]): void {
        this.controls.add(added);
        this.stir();
    }

    remove(name: string): void {
        for (const control of this.controls.take(name)) {
            if (control === this.held) {
                this.takeBack();
            }
            if (this.entry.belongsTo(control)) {
                this.entry.finish(false);
            }
            if (control === this.active) {
                this.wake(undefined);
            }
            control.keys.forEach((key) => { this.numbersNow.delete(key); });
            control.dispose();
            this.stir();
        }
    }

    changedBy(name: string): string[] {
        return this.controls.called(name).flatMap(({ keys }) => keys);
    }

    addPart(options: ScenePartOptions): void {
        this.parts.add(options);
    }

    removePart(id: string): void {
        if (this.opensNext === id) {
            this.opensNext = undefined;
        }
        this.parts.remove(id);
    }

    open(id: string): boolean {
        if (!this.parts.has(id)) {
            return false;
        }
        if (this.look()) {
            this.parts.open(id);
        } else {
            this.opensNext = id;
            this.stir();
        }
        return true;
    }

    close(): boolean {
        this.opensNext = undefined;
        return this.parts.close();
    }

    highlight(id: string | undefined): void {
        this.lit = id;
        this.stir();
    }

    typeInto(name: string): boolean {
        const control = this.controls.called(name).find((each) => each.typable && this.controls.isLive(each));
        if (!this.visible || !control) {
            return false;
        }
        this.wake(control);
        return this.controls.ask(control, (each) => each.type()) ?? false;
    }

    show(visible?: boolean): void {
        if (!this.showing.turns(visible)) {
            return;
        }
        if (!this.visible) {
            this.takeBack();
            this.entry.finish(false);
            this.wake(undefined);
            this.cursor.show("");
            this.controls.all.forEach((control) => { control.hide(); });
            this.parts.hide();
            this.present(true);
        }
        this.stir();
    }

    arrived(): void {
        this.sound.resume();
        this.entry.finish(true);
    }

    pressed(x: number, y: number): boolean {
        if (!this.visible || !this.look()) {
            return false;
        }
        this.controls.refresh();
        this.sound.place(x / Math.max(1, this.view.pose.width));
        const control = this.ranked(x, y).find((each) => !this.markFirst(each, x, y) && this.controls.ask(each, () => each.press(x, y)));
        if (control && !this.visible) {
            this.controls.ask(control, (each) => { each.cancel(); });
        } else if (control && this.controls.all.includes(control)) {
            this.held = control;
            this.activate(control);
            this.turning();
        }
        return control !== undefined;
    }

    dragged(x: number, y: number): void {
        this.sound.place(x / Math.max(1, this.view.pose.width));
        this.controls.ask(this.held, (held) => { held.drag(x, y); });
    }

    released(): void {
        const { held } = this;
        this.held = undefined;
        this.sound.resume();
        this.sound.still();
        this.controls.ask(held, (each) => { each.release(); });
    }

    cancelled(): void {
        const { held } = this;
        this.held = undefined;
        this.sound.still();
        this.controls.ask(held, (each) => { each.cancel(); });
    }

    tapped(x: number, y: number): void {
        this.sound.resume();
        if (!this.visible || !this.look()) {
            return;
        }
        const near = this.ranked(x, y)[0];
        const pixels = this.pixelsTo(near, x, y);
        if (near && !this.markFirst(near, x, y) && this.controls.ask(near, (each) => each.tap(x, y))) {
            return;
        }
        if (this.coarse && near && pixels <= this.parts.reached(x, y)) {
            this.wake(near);
            return;
        }
        if (this.coarse) {
            this.wake(undefined);
        }
        this.parts.tap(x, y, !this.coarse && pixels <= BESIDE);
    }

    strayed(): void {
        this.active?.leave();
    }

    turning(): void {
        this.flight.stop();
        this.parts.turned();
    }

    typed(key: string): boolean {
        this.sound.resume();
        const control = this.numbersGoTo();
        if (!control) {
            return false;
        }
        this.wake(control);
        return this.controls.ask(control, (each) => each.type(key)) ?? false;
    }

    escaped(): boolean {
        if (this.held) {
            this.takeBack();
            return true;
        }
        return this.visible && this.close();
    }

    stirred(): void {
        this.stir();
    }

    dispose(): void {
        this.cancelled();
        this.ended = true;
        this.endings.forEach((end) => { end(); });
        this.input.dispose();
        this.entry.dispose();
        this.cursor.show("");
        this.controls.dispose();
        this.parts.dispose();
        this.sound.dispose();
        this.meshes.forEach(([mesh]) => { mesh.dispose(); });
        this.host.dispose();
    }

    private numbersGoTo(): StageControl | undefined {
        const control = this.controls.all.find((each) => isCalled(each, this.lit) && each.typable) ?? this.active;
        return this.visible && !this.held && !this.entry.open && control?.typable && this.controls.isLive(control) ? control : undefined;
    }

    private frame(seconds: number): void {
        if (!this.look()) {
            return;
        }
        this.show();
        if (this.opensNext !== undefined) {
            this.open(this.opensNext);
            this.opensNext = undefined;
        }
        this.fly(seconds);
        if (!this.visible) {
            if (this.flight.flying) {
                this.requestRender?.();
            }
            return;
        }
        this.drawing = true;
        this.stirring = false;
        this.time += seconds;
        try {
            this.chooseTheme();
            this.parts.refresh();
            this.controls.refresh();
            this.completeSets();
            this.dropUnusable();
            this.followPointer();
            this.draw(seconds);
        } finally {
            this.drawing = false;
        }
        this.unasked = !this.stirring && !this.flight.flying;
        if (!this.unasked) {
            this.requestRender?.();
        }
    }

    private takeBack(): void {
        this.cancelled();
        this.input.letGo();
    }

    private dropUnusable(): void {
        if (this.held && !this.controls.isUsable(this.held)) {
            this.takeBack();
        }
        if (this.controls.all.some((control) => !this.controls.isUsable(control) && this.entry.belongsTo(control))) {
            this.entry.finish(false);
        }
    }

    private look(): boolean {
        const pose = this.host.camera();
        if (!pose || !(pose.width > 0 && pose.height > 0)) {
            return false;
        }
        this.view.pose = pose;
        return true;
    }

    private fly(seconds: number): void {
        const place = this.flight.step(seconds);
        if (place) {
            this.host.moveCamera(place);
            this.look();
        }
    }

    private chooseTheme(): void {
        const light = this.backdrop === "auto" ? this.behind.isLight(this.host.backdrop(), this.time) : this.backdrop === "light";
        const theme = light ? this.light : this.dark;
        const mixesLight = this.host.mixesLight();
        this.theme = mixesLight ? { ...theme, mixesLight } : theme;
        const { dark, look, css, corners, font } = theme;
        this.print = [dark, mixesLight, look, css.accent, corners, font, this.fonts].join("|");
    }

    private draw(seconds: number): void {
        const { theme } = this;
        for (const [, strokes] of this.meshes) {
            strokes.clear();
            strokes.thickness = theme.thickness;
            strokes.glowing = theme.glow;
            strokes.mixing = theme.mixesLight ? this.mixing : undefined;
        }
        this.labelRoom.turn();
        this.using.target = this.held || this.entry.open ? 1 : 0;
        this.using.step(seconds, 0);
        if (!this.using.resting) {
            this.stir();
        }
        this.controls.each((control, order) => {
            control.wanted = control.group === this.active?.group || isCalled(control, this.lit);
            this.controls.draw(control, seconds, order);
        });
        if (this.ended) {
            return;
        }
        this.parts.draw(seconds);
        if (this.celebration.draw(this, seconds)) {
            this.stir();
        }
        this.present(false);
    }

    private present(empty: boolean): void {
        for (const [mesh, strokes] of this.meshes) {
            if (empty) {
                strokes.clear();
            }
            mesh.show(strokes);
        }
    }

    private followPointer(): void {
        const { x, y, inside, coarse } = this.input.pointer;
        if (this.held) {
            this.cursor.show("grabbing");
            return;
        }
        if (coarse) {
            this.parts.hover(undefined);
        }
        if (this.entry.open || coarse || this.input.turning) {
            this.cursor.show("");
            return;
        }
        if (!inside) {
            this.wake(undefined);
            this.parts.hover(undefined);
            this.cursor.show("");
            return;
        }
        const near = this.ranked(x, y)[0];
        this.wake(near);
        const onMark = near !== undefined && this.markFirst(near, x, y);
        if (onMark) {
            near.leave();
        }
        const own = this.controls.ask(onMark ? undefined : near, (each) => each.hover(x, y)) ?? "";
        const overPart = this.parts.hover(own === "" ? [x, y] : undefined);
        this.cursor.show(own === "" && overPart ? "pointer" : own);
    }

    private markFirst(control: StageControl, x: number, y: number): boolean {
        return this.parts.marked(x, y) < this.pixelsTo(control, x, y);
    }

    private pixelsTo(control: StageControl | undefined, x: number, y: number): number {
        return this.controls.ask(control, (each) => each.near(x, y)) ?? Infinity;
    }

    private ranked(x: number, y: number): StageControl[] {
        const reach = this.coarse ? REACH_COARSE : REACH;
        const near: [control: StageControl, pixels: number][] = this.controls.all
            .filter((control) => this.controls.isLive(control))
            .map((control) => [control, this.pixelsTo(control, x, y) - (control === this.active ? LOYALTY : 0)]);
        return near.filter(([, pixels]) => pixels < reach).sort((first, second) => first[1] - second[1]).map(([control]) => control);
    }

    private openedControls(): StageControl[] {
        return this.controls.all.filter(({ group }) => this.parts.opensWith(group));
    }

    private completeSets(): void {
        for (const name of this.sets.completed(this.controls.keys)) {
            this.celebrate();
            this.tell({ type: "set", name });
        }
    }

    private wake(control: StageControl | undefined): void {
        const before = this.active?.group;
        this.activate(control);
        if (control && control.group !== before && !this.parts.opensWith(control.group)) {
            this.sound.play("wake");
        }
    }

    private activate(control: StageControl | undefined): void {
        const before = this.active;
        if (control !== before) {
            before?.leave();
            this.active = control;
            if (control?.group !== before?.group) {
                this.tell({ type: "wake", id: control?.group });
            }
        }
    }

    private typeNext(backwards: boolean): void {
        const { controls: { all }, active } = this;
        if (this.controls.ask(active, (each) => each.typeNext(backwards))) {
            return;
        }
        const step = backwards ? -1 : 1;
        const from = active ? all.indexOf(active) : Math.min(0, -step);
        const order = all.map((_, index) => all[(from + step * (index + 1) + 2 * all.length) % all.length]!);
        const next = order.find((control) => control.typable && this.controls.isUsable(control) && this.controls.isLive(control));
        if (next) {
            this.wake(next);
            this.controls.ask(next, (each) => each.enter(backwards));
        }
    }

    private valuesChanged(): void {
        this.infos.clear();
        this.controls.all.forEach((control) => { control.portChanged(); });
        this.stir();
    }

    private fontsLoaded(): void {
        this.fonts++;
        this.stir();
    }
}

