import type { Base } from "@bitbybit-dev/base";
import { ControlMood } from "./control-mood";
import type { SceneControlUpdate } from "./scene-controls-types";
import type { TypedNumber } from "./scene-entry-types";
import { LOST } from "./scene-number-info";
import type { SceneCursor, StageControl, StageTools } from "./scene-stage-types";
import { SceneUpdateGate } from "./scene-update-gate";
import type { SceneValueChanges } from "./scene-values-types";

export abstract class ControlBase implements StageControl {
    present = true;
    wanted = false;
    protected readonly mood: ControlMood;
    protected readonly gate: SceneUpdateGate;

    constructor(protected readonly tools: StageTools, readonly id: string, readonly keys: readonly string[], update: SceneControlUpdate = "auto", readonly group: string = id) {
        this.mood = new ControlMood(tools);
        this.gate = new SceneUpdateGate(tools.port, update, () => { tools.stir(); });
    }

    get typable(): boolean { return false; }

    get roomBelow(): number { return 0; }

    get closeSpot(): Base.Vector2 | undefined { return undefined; }

    abstract get usable(): boolean;

    abstract live(): boolean;

    abstract refresh(): void;

    abstract near(x: number, y: number): number;

    abstract hover(x: number, y: number): SceneCursor;

    abstract leave(): void;

    abstract press(x: number, y: number): boolean;

    abstract drag(x: number, y: number): void;

    abstract release(): void;

    abstract cancel(): void;

    abstract draw(seconds: number, order: number): void;

    abstract hide(): void;

    tap(_x: number, _y: number): boolean {
        return false;
    }

    type(_first?: string): boolean {
        return false;
    }

    enter(_backwards: boolean): boolean {
        return this.type();
    }

    typeNext(_backwards: boolean): boolean {
        return false;
    }

    portChanged(): void {
        this.gate.portChanged();
    }

    dispose(): void {
        this.gate.dispose();
    }

    protected get typing(): boolean { return this.tools.entry.belongsTo(this); }

    protected tell(changes: SceneValueChanges): void {
        this.tools.tell({ type: "move", id: this.id, changes });
    }

    protected settle(changes: SceneValueChanges): void {
        this.gate.commit(changes);
        this.tell(changes);
        this.tools.stir();
    }

    protected isRefused(): boolean {
        const lost = this.keys.map((key) => this.tools.describe(key) ?? LOST).find(({ disabled }) => disabled);
        if (lost) {
            this.mood.refuse(lost.hint ?? "");
        }
        return lost !== undefined;
    }

    protected openEntry(number: TypedNumber, first: string | undefined): boolean {
        if (this.isRefused()) {
            return false;
        }
        this.tools.entry.start({
            name: number.name, value: number.value, owner: this,
            scale: () => number.scale(),
            apply: (value) => {
                if (!this.isRefused()) {
                    number.apply(value);
                }
            },
            refuse: (note) => { this.mood.refuse(note); },
        }, first);
        return true;
    }
}
