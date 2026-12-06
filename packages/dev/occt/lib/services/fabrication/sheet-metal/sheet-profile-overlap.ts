import type { TopoDS_Face, TopoDS_Shape, TopoDS_Wire } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { OccHelper } from "../../../occ-helper";
import * as Inputs from "../../../api/inputs";
import { InputError } from "@bitbybit-dev/base";
import { flatProfileOf, profilePointsOf } from "../../base/flat-profile";
import { coordinatesOf, massesAndCentres } from "../../base/kernel-arrays";
import { released } from "../../base/release";

const STATE_IN = 0;
const CLASSIFY_PRECISION = 1e-7;

export function refuseProfilesOffFace(och: OccHelper, face: TopoDS_Face, profiles: readonly TopoDS_Shape[], tolerance: number, property: string, label: (index: number) => string): void {
    const index = profiles.findIndex(profile => !overlapsFace(och, face, profile, tolerance));
    if (index >= 0) {
        throw new InputError(`${label(index)} lies on the face's plane but nowhere on the face, so it would cut nothing: draw it where it overlaps the face.`, property);
    }
}

function overlapsFace(och: OccHelper, face: TopoDS_Face, profile: TopoDS_Shape, tolerance: number): boolean {
    const points = profilePointsOf(profile, och.edgesService, och.shapeGettersService);
    if (och.occ.ClassifyPointsOnFace(face, coordinatesOf(points), CLASSIFY_PRECISION).includes(STATE_IN)) {
        return true;
    }
    if (!isClosedWire(och, profile) || flatProfileOf(points, och.base) === undefined) {
        return true;
    }
    const profileFace = och.facesService.createFaceFromWire({ shape: profile, planar: true });
    return released([profileFace], () => {
        const common = och.booleansService.intersection({ shapes: [profileFace, face], keepEdges: false });
        return released(common, () => massesAndCentres(och.occ.SurfacePropertiesOfEach(common)).some(each => each.mass > tolerance ** 2));
    });
}

function isClosedWire(och: OccHelper, profile: TopoDS_Shape): profile is TopoDS_Wire {
    return och.enumService.getShapeTypeEnum(profile) === Inputs.OCCT.shapeTypeEnum.wire && och.wiresService.isWireClosed({ shape: profile });
}
