import { Changes } from "./changes";
import { LiveValue } from "./live-value";

/**
 * A live value that is set from outside, such as by a slider of the page or a reading that arrives.
 * @beta Members may be added.
 */
export class LiveVariable<T> extends LiveValue<T> {
    private readonly changes = new Changes();

    constructor(private now: T) {
        super();
    }

    /**
     * What it is now. Setting it to what it already is changes nothing.
     */
    override get value(): T {
        this.changes.read();
        return this.now;
    }

    override set value(value: T) {
        if (!Object.is(this.now, value)) {
            this.now = value;
            this.changes.tell();
        }
    }

    override subscribe(changed: () => void): () => void {
        return this.changes.subscribe(changed);
    }
}
