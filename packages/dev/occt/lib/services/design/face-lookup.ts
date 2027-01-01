import type { BitbybitOcctModule, TopoDS_Face, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { release } from "../base/release";
import type { ImportContext } from "./import-types";

const HASH_BOUND = 2147483647;

export class FaceLookup {
    private readonly byHash = new Map<number, number[]>();

    constructor(
        private readonly faces: readonly TopoDS_Face[],
        private readonly occ: BitbybitOcctModule,
    ) {
        faces.forEach((face, position) => {
            const hash = this.hashOf(face);
            const sharing = this.byHash.get(hash);
            if (sharing === undefined) {
                this.byHash.set(hash, [position]);
            } else {
                sharing.push(position);
            }
        });
    }

    positionsOf(face: TopoDS_Face): number[] {
        return (this.byHash.get(this.hashOf(face)) ?? []).filter(position => this.faces[position]!.IsSame(face));
    }

    private hashOf(face: TopoDS_Face): number {
        return this.occ.TopoDS_Shape_HashCode(face, HASH_BOUND);
    }
}

export function facePositions(shape: TopoDS_Shape, { occt, occ }: ImportContext): number[][] {
    const faces = occt.shapes.face.getFaces({ shape });
    const lookup = new FaceLookup(faces, occ);
    const positions = faces.map(face => lookup.positionsOf(face)).filter(([first], position) => first === position);
    faces.forEach(release);
    return positions;
}
