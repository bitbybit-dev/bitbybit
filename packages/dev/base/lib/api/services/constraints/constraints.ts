import { ConstraintsSketch } from "./sketch";

/**
 * Geometry held by constraints: say how parts lie to each other and how large they are, and their
 * places are worked out, with no CAD kernel needed. `sketch` does it for flat sketches.
 * Experimental: the methods and the shape of the data may still change.
 * @beta
 */
export class Constraints {
    public readonly sketch: ConstraintsSketch;

    constructor() {
        this.sketch = new ConstraintsSketch();
    }
}
