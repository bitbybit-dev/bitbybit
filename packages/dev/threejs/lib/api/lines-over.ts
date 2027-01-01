import type * as THREEJS from "three";
import type { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";

const OVER_ORDER = 800;

export class LinesOver {
    private readonly twins = new Map<LineMaterial, LineMaterial>();

    show(lines: THREEJS.Object3D): void {
        lines.children.filter(child => child instanceof LineSegments2).forEach(line => {
            line.renderOrder = OVER_ORDER;
            line.material = this.twinOf(line.material);
        });
    }

    dispose(): void {
        this.twins.forEach(twin => { twin.dispose(); });
        this.twins.clear();
    }

    private twinOf(material: LineMaterial): LineMaterial {
        if (!material.depthTest) {
            return material;
        }
        const twin = this.twins.get(material) ?? material.clone();
        twin.depthTest = false;
        twin.depthWrite = false;
        twin.transparent = true;
        this.twins.set(material, twin);
        return twin;
    }
}
