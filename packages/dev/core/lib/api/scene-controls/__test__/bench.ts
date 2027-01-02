import { vi } from "vitest";
import { SceneControls } from "../scene-controls";
import type { SceneControlEvent, SceneControlsOptions } from "../scene-controls-types";
import { SceneValues } from "../scene-values";
import type { SceneValueChanges, SceneValueInfos } from "../scene-values-types";
import { FakeHost, Hand, stubCanvas } from "./fake-host";

export class Bench {
    readonly host: FakeHost;
    readonly hand: Hand;
    readonly values: SceneValues;
    readonly controls: SceneControls;
    readonly made: [changes: SceneValueChanges, final: boolean][] = [];
    readonly events: SceneControlEvent[] = [];

    constructor(infos: SceneValueInfos, options: Partial<SceneControlsOptions> = {}, type: "mouse" | "touch" = "mouse", element?: HTMLElement) {
        this.host = new FakeHost(element);
        this.hand = new Hand(this.host, type);
        this.values = new SceneValues(infos, ({ changes, final }) => { this.made.push([changes, final]); });
        this.controls = new SceneControls(this.host, { values: this.values, language: "en", reducedMotion: false, ...options });
        this.controls.listen((event) => { this.events.push(event); });
    }

    get finals(): SceneValueChanges[] {
        return this.made.filter(([, final]) => final).map(([changes]) => changes);
    }

    click(place: readonly [number, number]): void {
        this.hand.now += 2000;
        vi.advanceTimersByTime(2000);
        this.hand.move(place);
        this.host.run(0.5);
        this.hand.tap(place);
        this.host.run(0.05);
    }

    sweep(from: readonly [number, number], to: readonly [number, number], steps: number = 4): void {
        for (let step = 1; step <= steps; step++) {
            const share = step / steps;
            this.hand.drag([from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share]);
            this.host.run(0.02);
        }
    }
}

export const readyPage = (): void => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    stubCanvas();
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
};

export const leavePage = (bench: Pick<Bench, "controls"> | undefined): void => {
    try {
        vi.advanceTimersByTime(0);
    } finally {
        bench?.controls.dispose();
        document.body.innerHTML = "";
        vi.restoreAllMocks();
        vi.useRealTimers();
    }
};
