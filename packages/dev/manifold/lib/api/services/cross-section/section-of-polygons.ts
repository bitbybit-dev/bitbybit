import type * as Manifold3D from "manifold-3d";
import type * as Inputs from "../../inputs";

export function sectionOfPolygons(wasm: Manifold3D.ManifoldToplevel, polygons: Manifold3D.SimplePolygon[], fillRule: `${Inputs.Manifold.fillRuleEnum}`): Manifold3D.CrossSection {
    const { CrossSection } = wasm;
    switch (fillRule) {
        case "EvenOdd":
            return CrossSection.evenOdd(polygons);
        case "NonZero":
            return CrossSection.nonZero(polygons);
        case "Negative":
            return new CrossSection(polygons.map((polygon) => [...polygon].reverse()));
        case "Positive":
            return new CrossSection(polygons);
    }
}
