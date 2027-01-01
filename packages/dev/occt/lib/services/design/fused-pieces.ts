import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../../api/inputs";
import { boxesApart } from "../analysis/clash-candidates";
import { release, releasedOnError } from "../base/release";
import { faceCount, notedBoolean } from "./helpers";
import { checkedUnion } from "./join-checks";
import type { FaceNames, NamedSource } from "./names";
import { carryNames } from "./names";
import type { DesignRun } from "./state";
import type { FusedPieces } from "./steps-types";

function someMeet(pieces: readonly TopoDS_Shape[], run: DesignRun): boolean {
    const boxes = pieces.map(shape => run.occt.operations.boundingBoxOfShape({ shape }));
    return boxes.some((box, index) => boxes.slice(index + 1).some(other => !boxesApart(box, other, 0)));
}

export function fusedPieces(tool: TopoDS_Shape, names: FaceNames, path: string, run: DesignRun): FusedPieces {
    const pieces = run.occt.shapes.solid.getSolids({ shape: tool });
    try {
        if (!someMeet(pieces, run)) {
            return { shape: tool, names, shared: 0 };
        }
        const { made, shared } = checkedUnion(pieces, keepEdges => run.occt.booleans.unionWithHistory({ shapes: pieces, keepEdges, strategy: Inputs.OCCT.booleanStrategyEnum.inGroups }), path, run);
        const fused = notedBoolean(made, run);
        let from = 0;
        const sources = pieces.map((piece, index): NamedSource => {
            const start = from;
            from += faceCount(piece, run);
            return { names: names.slice(start, from), history: fused.histories[index]! };
        });
        const kept = releasedOnError([fused.shape], () => carryNames(faceCount(fused.shape, run), sources, new Map()));
        release(tool);
        return { shape: fused.shape, names: kept, shared };
    } finally {
        pieces.forEach(release);
    }
}
