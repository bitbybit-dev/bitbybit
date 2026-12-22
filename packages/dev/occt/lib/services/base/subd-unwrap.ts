import { checkedWithin } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import { checkedCage, copiedCage } from "@bitbybit-dev/base/lib/api/services/helpers/subd/cage";
import { writtenUvs } from "@bitbybit-dev/base/lib/api/services/helpers/subd/carried-uvs";
import { checkedEdgeList } from "@bitbybit-dev/base/lib/api/services/helpers/subd/guards";
import type { BitbybitOcctModule } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { Base } from "../../api/inputs";
import type * as Resolved from "../../api/resolved-inputs";
import { bindingNamed, refusalNaming, withKernelRefusals } from "./kernel-refusals";
import { stanceOf } from "./unwrap-stance";

const UV_SIZE = 2;

function imageSpanOf(imageSize: number | undefined, width: number, height: number): number {
    if (imageSize !== undefined) {
        return imageSize;
    }
    const longest = Math.max(width, height);
    return longest > 0 ? longest : 1;
}

export function unwrappedCage(occ: BitbybitOcctModule, inputs: Resolved.OCCT.UnwrapSubdDto, path: string): Base.SubdCage {
    const checked = checkedCage(inputs.cage, "cage.");
    const seams = checkedEdgeList(inputs.seams, checked, "seams").flatMap(({ a, b }) => [a, b]);
    const imageSize = inputs.imageSize === undefined ? undefined : checkedWithin(inputs.imageSize, "imageSize", { above: 0 });
    const stance = stanceOf(inputs.frame, "frame");
    const { faces } = inputs.cage;
    const flat = withKernelRefusals(occ, () => occ.UnwrapPolygons(checked.positions, faces.map(face => face.length), checked.level.topology.faceCorners, seams, stance), refusalNaming(bindingNamed("UnwrapPolygons"), path));
    const span = imageSpanOf(imageSize, flat.width, flat.height);
    let corner = 0;
    const corners = faces.map(face => face.map(() => {
        const index = flat.indices[corner++]!;
        const uv: Base.Point2 = [flat.coordinates[index * UV_SIZE]! / span, flat.coordinates[index * UV_SIZE + 1]! / span];
        return { key: String(index), uv };
    }));
    return { ...copiedCage(inputs.cage, checked), uvs: writtenUvs(faces, checked.pointIds.length, corners) };
}
