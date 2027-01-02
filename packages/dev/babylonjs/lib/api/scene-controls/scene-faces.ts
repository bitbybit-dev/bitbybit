import * as BABYLON from "@babylonjs/core";
import type { FacePredicate } from "./scene-controls-types";
import { geometryMeshOf } from "./scene-objects";

export function drawnFacesOf(mesh: BABYLON.AbstractMesh): FacePredicate {
    const { ClockWiseSideOrientation, CounterClockWiseSideOrientation } = BABYLON.Material;
    const usual = mesh.getScene().useRightHandedSystem ? ClockWiseSideOrientation : CounterClockWiseSideOrientation;
    const { material } = mesh;
    const materials = material instanceof BABYLON.MultiMaterial ? material.subMaterials : [material];
    const sides = materials.map((each) => {
        const isUsual = (each?.sideOrientation ?? geometryMeshOf(mesh)?.sideOrientation ?? usual) === usual;
        return { both: each?.backFaceCulling === false, alongNormal: isUsual === (each?.cullBackFaces ?? true) };
    });
    if (sides.some(({ both }) => both)) {
        return () => true;
    }
    const along = new BABYLON.Vector3();
    const across = new BABYLON.Vector3();
    const normal = new BABYLON.Vector3();
    return (p0, p1, p2, { direction }) => {
        p1.subtractToRef(p0, along);
        p2.subtractToRef(p0, across);
        BABYLON.Vector3.CrossToRef(along, across, normal);
        const isAlong = BABYLON.Vector3.Dot(direction, normal) > 0;
        return sides.some(({ alongNormal }) => alongNormal === isAlong);
    };
}
