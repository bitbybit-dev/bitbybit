import { callApp } from "./scene-app-call";
import { mistakeOf, newControls, standsNow } from "./scene-control-makers";
import type {
    SceneControlEvent, SceneControlLook, SceneControlsOptions, SceneControlsProgress, SceneControlStyle, ScenePartOptions,
} from "./scene-controls-types";
import { SceneGuard } from "./scene-guard";
import type { SceneControlsHost } from "./scene-host-types";
import type { SceneControlOptions } from "./scene-kinds-types";
import { SceneStage } from "./scene-stage";
import { sceneStyleOf } from "./scene-style";

/**
 * Controls that live in a 3D scene, on the model they change: rails along its edges and curves, dials
 * for its angles, lines that divide it, rows of modules, pads for two numbers at once, arrows for forces
 * and other vectors, points that bend its shape, handles that move a part, gizmos that move and turn it every way, planes that
 * cut it, choices of colors or names, picture cards, and parts that open when they are clicked. They read their values from the application
 * and send every change back to it, so inputs on the page and controls in the scene always agree.
 *
 * Each renderer makes one with `bitbybit.sceneControls.create`.
 * @beta Names and settings may still change, and more kinds of controls will follow.
 */
export class SceneControls {
    private readonly stage: SceneStage;
    private readonly listeners = new Set<(event: SceneControlEvent) => void>();
    private readonly added = new Map<string, SceneControlOptions>();
    private readonly asking = new SceneGuard();

    /**
     * Makes the controls of a scene.
     * @param host - The scene, as an engine's own adapter gives it
     * @param options - Where the values live, and how the controls look and behave
     */
    constructor(host: SceneControlsHost, options: SceneControlsOptions) {
        try {
            this.stage = new SceneStage(host, options, sceneStyleOf(options.style));
        } catch (mistake) {
            host.dispose();
            throw mistake;
        }
        this.stage.onEvent = (event) => {
            for (const listener of [...this.listeners]) {
                callApp(() => { listener(event); });
            }
        };
    }

    /** How the controls look, move and sound now. */
    get style(): Readonly<SceneControlStyle> {
        return this.stage.currentStyle;
    }

    /** The name of the open part, or undefined when none is open. */
    get openPart(): string | undefined {
        return this.stage.openPart;
    }

    /** Whether Escape would end something here: a drag, a number being typed or an open part. A page with its own use for Escape asks this first. */
    get takesEscape(): boolean {
        return this.stage.takesEscape;
    }

    /**
     * Whether a key pressed now would go to a control: a digit, a sign or a decimal mark over a control that takes a typed number, or Escape while it would end something. A page with shortcuts on the same keys asks this first.
     * @param event - The key press, as the page heard it
     * @returns True when the page should leave the key alone
     */
    takesKey(event: KeyboardEvent): boolean {
        return this.stage.takesKey(event);
    }

    /** Whether a control has the mouse: it is being dragged, or a press where the mouse was at the last frame would go to it. An app that lights up what lies behind the controls asks this first. A control that is only awake, as beside the outline of a plane, leaves the press to the app. */
    get takesPointer(): boolean {
        return this.stage.takesPointer;
    }

    /** What the visitor has opened and matched so far, for a page that shows it. */
    get progress(): SceneControlsProgress {
        return this.stage.progress;
    }

    /** Whether the controls are shown. They are hidden for a picture of the bare model, and while `shownWhile` gives false. */
    get visible(): boolean {
        return this.stage.visible;
    }

    /** Whether sounds play. */
    get sound(): boolean {
        return this.stage.sound.enabled;
    }

    /**
     * Adds a control to the scene.
     *
     * It throws when a value does not fit the kind of control, when one of its limits is not a finite number,
     * when the place has no direction, length or scale, and after `dispose`. A place given as a function is read for
     * every frame instead, and the control hides while that is wrong. It hides as well while a limit that changed later is
     * not a finite number, and the console says why.
     * @param control - What it changes and where it lies
     * @returns The same controls, so that calls can follow one another
     */
    add(control: SceneControlOptions): this {
        const mistake = mistakeOf(control, this.inUse.port);
        if (mistake !== undefined) {
            throw new Error(mistake);
        }
        const made = newControls(this.stage, control);
        this.stage.add(made);
        made.forEach(({ group }) => { this.added.set(group, control); });
        return this;
    }

    /**
     * Removes a control. Does nothing when there is none of that name. A drag that is still going on is taken back; a card that was chosen still counts.
     * @param id - The `id` of the control
     */
    remove(id: string): void {
        this.added.delete(id);
        this.stage.remove(id);
    }

    /**
     * Tells whether everything a control changes can be changed in the scene now. It cannot while the
     * function that gives its place gives no direction, length or scale, such as a radius of 0; while one
     * of the values of a pad, an arrow or a gizmo is hidden; while a limit is not a finite number; or while a
     * choice has no options. An arrow with `readOnly` changes nothing, so it never can. Neither can a mover or
     * a plane that lost one of its handles to `remove`. A page that leaves out an
     * input because the scene has a control for it shows that input again meanwhile.
     * @param id - The `id` of the control
     * @returns Whether it can; false when there is no control of that name, and after `dispose`
     */
    stands(id: string): boolean {
        const control = this.added.get(id);
        return control !== undefined && this.asking.ask(() => standsNow(control, this.stage.port, this.stage.changedBy(id)), control) === true;
    }

    /**
     * Makes meshes of the scene act as one part that opens when it is clicked.
     * @param part - The meshes, and what happens when they are clicked
     * @returns The same controls, so that calls can follow one another
     */
    addPart(part: ScenePartOptions): this {
        this.inUse.addPart(part);
        return this;
    }

    /**
     * Makes a part ordinary meshes again. Does nothing when there is none of that name.
     * @param id - The `id` of the part
     */
    removePart(id: string): void {
        this.stage.removePart(id);
    }

    /**
     * Opens a part, as clicking it does. Before the scene has drawn its first picture, the part opens with that picture.
     * @param id - The `id` of the part
     * @returns Whether there is such a part
     */
    open(id: string): boolean {
        return this.stage.open(id);
    }

    /**
     * Closes the open part and moves the camera back to where it was.
     * @returns Whether a part was open
     */
    close(): boolean {
        return this.stage.close();
    }

    /**
     * Unfolds a control as if the pointer were near it, for an input of the page that has the focus.
     * @param id - The `id` of the control, or undefined to let it rest again
     */
    highlight(id: string | undefined): void {
        this.stage.highlight(id);
    }

    /**
     * Opens the number of a control for typing.
     * @param id - The `id` of the control
     * @returns Whether it was opened. It is not when the control is locked or out of sight, or when the controls are hidden
     */
    type(id: string): boolean {
        return this.stage.typeInto(id);
    }

    /**
     * Changes how the controls look, move and sound.
     * @param style - The name of a look, which brings all its own settings, or only the settings to change. A `look` among them brings its own settings first
     */
    setStyle(style: SceneControlLook | Partial<SceneControlStyle>): void {
        this.stage.restyle(sceneStyleOf(style, this.stage.currentStyle));
    }

    /**
     * Says whether the scene behind the controls is dark or light.
     * @param backdrop - Dark, light, or `auto` to ask the scene
     */
    setBackdrop(backdrop: "auto" | "dark" | "light"): void {
        this.stage.backdrop = backdrop;
        this.stage.stir();
    }

    /**
     * Switches the sounds on or off. Browsers play the first sound only after the visitor has clicked or typed.
     * @param on - Whether sounds play
     */
    setSound(on: boolean): void {
        this.stage.sound.enable(on);
    }

    /**
     * Shows or hides everything the controls draw, such as for a picture of the bare model.
     * @param visible - Whether the controls are shown
     */
    setVisible(visible: boolean): void {
        this.stage.show(visible);
    }

    /**
     * Lets a band of light pass over the model, as it does by itself when a matching set is complete.
     * It passes over all parts together, or over the whole scene when there are no parts.
     */
    celebrate(): void {
        this.stage.celebrate();
    }

    /**
     * Asks to be told what happens in the scene.
     * @param listener - Called with every event
     * @returns A function that ends the telling
     */
    listen(listener: (event: SceneControlEvent) => void): () => void {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    }

    /**
     * Removes every control and everything they added to the scene and the page. A drag that is still going on is taken back; a card that was chosen still counts.
     */
    dispose(): void {
        if (!this.stage.ended) {
            this.stage.dispose();
            this.listeners.clear();
        }
    }

    private get inUse(): SceneStage {
        if (this.stage.ended) {
            throw new Error("These controls were disposed of.");
        }
        return this.stage;
    }
}
