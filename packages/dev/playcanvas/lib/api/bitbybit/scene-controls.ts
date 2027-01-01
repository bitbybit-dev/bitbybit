import { SceneControls, SceneValues } from "@bitbybit-dev/core";
import type { Context } from "../context";
import type * as Inputs from "../inputs";
import { PlayCanvasSceneControlsHost } from "../scene-controls/scene-controls-host";

/**
 * Controls that live in the scene, on the model they change: rails along its edges, dials for its
 * angles, lines that divide it, arrows for forces, pads and handles that move a part, planes that
 * cut it, choices, picture cards, and parts that open when they are clicked. `create` puts a set of them into the
 * scene, and `createValues` keeps the values they change for an application that has no store of its own.
 * @beta More methods may be added.
 */
export class PlayCanvasSceneControls {

    constructor(private readonly context: Context) { }

    /**
     * Makes a set of controls in the scene; add controls and parts to it afterwards.
     *
     * They draw themselves whenever the application renders the scene through the given camera. When
     * `autoRender` is off, they ask for the next picture themselves; switch it off before you make
     * them. Keep inputs on the page for the same values, so that everybody can reach them with a
     * keyboard. They end when you call `dispose` on them, or with the application.
     * @param inputs - Where the values live, the camera, and how the controls look
     * @returns The controls, still empty
     * @ignore true
     * @beta Settings may still change, and more kinds of controls will follow
     * @example
     * ```typescript
     * const values = bitbybit.sceneControls.createValues({ values: { width: { value: 160, min: 100, max: 240, unit: "cm" } }, onChange: rebuild });
     * const controls = bitbybit.sceneControls.create({ values, camera: orbit.cameraEntity, orbit });
     * controls.add({ kind: "rail", value: "width", place: { from: [0, 0, 0.5], direction: [1, 0, 0], scale: 0.01 } });
     * ```
     */
    create(inputs: Inputs.PlayCanvasSceneControlsOptions): SceneControls {
        const { app, scene } = this.context as Partial<Context>;
        if (!app || !scene) {
            throw new Error("There is no scene yet. Call `init` with the application and the scene before making controls in it.");
        }
        const host = new PlayCanvasSceneControlsHost(app, scene, inputs);
        const { requestRender } = inputs;
        const askBoth = (): void => {
            host.requestRender();
            requestRender?.();
        };
        const controls = new SceneControls(host, { ...inputs, requestRender: app.autoRender ? requestRender : askBoth });
        host.whenAppEnds(() => { controls.dispose(); });
        return controls;
    }

    /**
     * Keeps values and their limits, and tells the controls and your own code about every change.
     *
     * Inputs of the page can read and set the same values, so a slider and a rail never disagree.
     * @param inputs - The values to start with, and what to call when one changes
     * @returns The store of the values
     * @ignore true
     * @beta Settings may still change
     * @example
     * ```typescript
     * const values = bitbybit.sceneControls.createValues({ values: { height: { value: 74, min: 60, max: 120, unit: "cm" } }, onChange: rebuild });
     * ```
     */
    createValues(inputs: Inputs.PlayCanvasSceneValuesOptions): SceneValues {
        return new SceneValues(inputs.values, inputs.onChange);
    }
}
