import type { SceneSetProgress } from "./scene-controls-types";
import type { SceneValueInfo } from "./scene-values-types";

const offersOf = ({ options = [] }: SceneValueInfo): string[] => [...new Set(options.flatMap(({ set }) => (set === undefined ? [] : [set])))];

const chosenSet = ({ options = [], value }: SceneValueInfo): string | undefined => options.find((option) => option.value === value)?.set;

const isComplete = ({ have, of }: SceneSetProgress): boolean => of > 1 && have === of;

export class SceneSets {
    private readonly chosen = new Map<string, string | undefined>();

    constructor(private readonly describe: (key: string) => SceneValueInfo | undefined) { }

    progress(keys: readonly string[]): SceneSetProgress[] {
        const found = new Map<string, SceneSetProgress>();
        for (const key of keys) {
            const info = this.describe(key);
            for (const name of info ? offersOf(info) : []) {
                const { have, of } = found.get(name) ?? { have: 0, of: 0 };
                found.set(name, { name, have: have + (chosenSet(info!) === name ? 1 : 0), of: of + 1 });
            }
        }
        return [...found.values()];
    }

    completed(keys: readonly string[]): string[] {
        const joined = keys.map((key) => this.joined(key));
        return this.progress(keys).filter((set) => isComplete(set) && joined.includes(set.name)).map(({ name }) => name);
    }

    startedBeside(set: string, key: string, keys: readonly string[]): boolean {
        return keys.some((other) => {
            const info = other === key ? undefined : this.describe(other);
            return info !== undefined && chosenSet(info) === set;
        });
    }

    private joined(key: string): string | undefined {
        const { chosen } = this;
        const info = this.describe(key);
        if (!info) {
            return undefined;
        }
        const now = chosenSet(info);
        const isNew = chosen.has(key) && chosen.get(key) !== now;
        chosen.set(key, now);
        return isNew ? now : undefined;
    }
}
