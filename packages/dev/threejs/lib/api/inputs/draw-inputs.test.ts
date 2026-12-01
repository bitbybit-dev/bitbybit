import { describe, it, expect } from "vitest";
import { Draw } from "./draw-inputs";
import * as Inputs from "./index";
import { Base } from "./base-inputs";

describe("Draw DTO unit tests", () => {
    describe("DrawAny", () => {
        it("should set properties from constructor parameters", () => {
            // Arrange
            const entity = [0, 0, 0] as Base.Point3;
            const options = new Draw.DrawOcctShapeOptions();

            // Act
            const result = new Draw.DrawAny(entity, options);

            // Assert
            expect(result.entity).toBe(entity);
            expect(result.options).toBe(options);
        });

        it("should have correct default values when no parameters are provided", () => {
            // Arrange & Act
            const result = new Draw.DrawAny();

            // Assert
            expect(result.entity).toBeUndefined();
            expect(result.options).toBeUndefined();
            expect(result.group).toBeUndefined();
        });
    });

    describe("DrawFrameOptions", () => {
        it("should set properties from constructor parameters", () => {
            // Act
            const result = new Draw.DrawFrameOptions(3, "#111111", "#222222", "#333333", false, "#444444", 5, true);

            // Assert
            expect(result.size).toBe(3);
            expect(result.colorX).toBe("#111111");
            expect(result.colorY).toBe("#222222");
            expect(result.colorZ).toBe("#333333");
            expect(result.drawPlane).toBe(false);
            expect(result.colorPlane).toBe("#444444");
            expect(result.lineWidth).toBe(5);
            expect(result.updatable).toBe(true);
        });

        it("should have correct default values when no parameters are provided", () => {
            // Act
            const result = new Draw.DrawFrameOptions();

            // Assert
            expect(result).toEqual({ size: 1, colorX: "#ff0000", colorY: "#00ff00", colorZ: "#0000ff", drawPlane: true, colorPlane: "#808080", lineWidth: 2, updatable: false });
        });
    });

    describe("DrawManifoldOrCrossSectionOptions", () => {
        it("should set properties from constructor parameters", () => {
            // Arrange
            const faceOpacity = 0.5;
            const faceMaterial = { name: "testMaterial" } as Base.Material;
            const faceColour = "#00ff00";
            const crossSectionColour = "#00ffff";
            const crossSectionWidth = 5;
            const crossSectionOpacity = 0.8;
            const computeNormals = true;
            const drawTwoSided = false;
            const backFaceColour = "#ffff00";
            const backFaceOpacity = 0.6;

            // Act
            const result = new Draw.DrawManifoldOrCrossSectionOptions(
                faceOpacity,
                faceMaterial,
                faceColour,
                crossSectionColour,
                crossSectionWidth,
                crossSectionOpacity,
                computeNormals,
                drawTwoSided,
                backFaceColour,
                backFaceOpacity
            );

            // Assert
            expect(result.faceOpacity).toBe(0.5);
            expect(result.faceMaterial).toBe(faceMaterial);
            expect(result.faceColour).toBe("#00ff00");
            expect(result.crossSectionColour).toBe("#00ffff");
            expect(result.crossSectionWidth).toBe(5);
            expect(result.crossSectionOpacity).toBe(0.8);
            expect(result.computeNormals).toBe(true);
            expect(result.drawTwoSided).toBe(false);
            expect(result.backFaceColour).toBe("#ffff00");
            expect(result.backFaceOpacity).toBe(0.6);
        });

        it("should have correct default values when no parameters are provided", () => {
            // Arrange & Act
            const result = new Draw.DrawManifoldOrCrossSectionOptions();

            // Assert
            expect(result.faceOpacity).toBe(1);
            expect(result.faceColour).toBe("#ff0000");
            expect(result.faceMaterial).toBeUndefined();
            expect(result.crossSectionColour).toBe("#ff00ff");
            expect(result.crossSectionWidth).toBe(2);
            expect(result.crossSectionOpacity).toBe(1);
            expect(result.computeNormals).toBe(true);
            expect(result.minSharpAngle).toBe(40);
            expect(result.drawTwoSided).toBe(true);
            expect(result.backFaceColour).toBe("#0000ff");
            expect(result.backFaceOpacity).toBe(1);
        });
    });

    describe("DrawOcctShapeOptions", () => {
        it("should set properties from constructor parameters", () => {
            // Arrange
            const faceOpacity = 0.7;
            const edgeOpacity = 0.8;
            const edgeColour = "#00ff00";
            const faceMaterial = { name: "testMaterial" } as Base.Material;
            const faceColour = "#0000ff";
            const edgeWidth = 3;
            const drawEdges = false;
            const drawFaces = false;
            const drawVertices = true;
            const vertexColour = "#ff0000";
            const vertexSize = 0.05;
            const precision = 0.02;
            const drawEdgeIndexes = true;
            const edgeIndexHeight = 0.08;
            const edgeIndexColour = "#00ffff";
            const drawFaceIndexes = true;
            const faceIndexHeight = 0.09;
            const faceIndexColour = "#ffff00";
            const drawTwoSided = false;
            const backFaceColour = "#ff00ff";
            const backFaceOpacity = 0.5;
            const edgeArrowSize = 0.1;
            const edgeArrowAngle = 45;

            // Act
            const result = new Draw.DrawOcctShapeOptions(
                faceOpacity,
                edgeOpacity,
                edgeColour,
                faceMaterial,
                faceColour,
                edgeWidth,
                drawEdges,
                drawFaces,
                drawVertices,
                vertexColour,
                vertexSize,
                precision,
                drawEdgeIndexes,
                edgeIndexHeight,
                edgeIndexColour,
                drawFaceIndexes,
                faceIndexHeight,
                faceIndexColour,
                drawTwoSided,
                backFaceColour,
                backFaceOpacity,
                edgeArrowSize,
                edgeArrowAngle
            );

            // Assert
            expect(result.faceOpacity).toBe(0.7);
            expect(result.edgeOpacity).toBe(0.8);
            expect(result.edgeColour).toBe("#00ff00");
            expect(result.faceMaterial).toBe(faceMaterial);
            expect(result.faceColour).toBe("#0000ff");
            expect(result.edgeWidth).toBe(3);
            expect(result.drawEdges).toBe(false);
            expect(result.drawFaces).toBe(false);
            expect(result.drawVertices).toBe(true);
            expect(result.vertexColour).toBe("#ff0000");
            expect(result.vertexSize).toBe(0.05);
            expect(result.precision).toBe(0.02);
            expect(result.drawEdgeIndexes).toBe(true);
            expect(result.edgeIndexHeight).toBe(0.08);
            expect(result.edgeIndexColour).toBe("#00ffff");
            expect(result.drawFaceIndexes).toBe(true);
            expect(result.faceIndexHeight).toBe(0.09);
            expect(result.faceIndexColour).toBe("#ffff00");
            expect(result.drawTwoSided).toBe(false);
            expect(result.backFaceColour).toBe("#ff00ff");
            expect(result.backFaceOpacity).toBe(0.5);
            expect(result.edgeArrowSize).toBe(0.1);
            expect(result.edgeArrowAngle).toBe(45);
        });

        it("should have correct default values when no parameters are provided", () => {
            // Arrange & Act
            const result = new Draw.DrawOcctShapeOptions();

            // Assert
            expect(result.faceOpacity).toBe(1);
            expect(result.edgeOpacity).toBe(1);
            expect(result.edgeColour).toBe("#ffffff");
            expect(result.faceColour).toBe("#ff0000");
            expect(result.vertexColour).toBe("#ff00ff");
            expect(result.faceMaterial).toBeUndefined();
            expect(result.edgeWidth).toBe(2);
            expect(result.vertexSize).toBe(0.03);
            expect(result.drawEdges).toBe(true);
            expect(result.drawFaces).toBe(true);
            expect(result.drawVertices).toBe(false);
            expect(result.precision).toBe(0.01);
            expect(result.drawEdgeIndexes).toBe(false);
            expect(result.edgeIndexHeight).toBe(0.06);
            expect(result.edgeIndexColour).toBe("#ff00ff");
            expect(result.drawFaceIndexes).toBe(false);
            expect(result.faceIndexHeight).toBe(0.06);
            expect(result.faceIndexColour).toBe("#0000ff");
            expect(result.drawTwoSided).toBe(true);
            expect(result.backFaceColour).toBe("#0000ff");
            expect(result.backFaceOpacity).toBe(1);
            expect(result.edgeArrowSize).toBe(0);
            expect(result.edgeArrowAngle).toBe(15);
        });

        it("should take the iso curve and surface analysis options as its last constructor parameters", () => {
            // Arrange
            const draftDirection: Base.Vector3 = [0, 0, 1];

            // Act
            const result = new Draw.DrawOcctShapeOptions(
                undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
                undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
                true, 3, 4, "#123456", Inputs.OCCT.surfaceAnalysisEnum.draftAngle, draftDirection, -10, 10
            );

            // Assert
            expect([result.drawIsoCurves, result.isoCurvesU, result.isoCurvesV, result.isoCurvesColour]).toEqual([true, 3, 4, "#123456"]);
            expect([result.surfaceAnalysis, result.draftDirection, result.analysisMin, result.analysisMax]).toEqual([Inputs.OCCT.surfaceAnalysisEnum.draftAngle, draftDirection, -10, 10]);
            expect(result.faceOpacity).toBe(1);
        });

        it("should draw no iso curves and no analysis by default, and leave the analysis range to the values found", () => {
            // Act
            const result = new Draw.DrawOcctShapeOptions();

            // Assert
            expect([result.drawIsoCurves, result.isoCurvesU, result.isoCurvesV, result.isoCurvesColour]).toEqual([false, 5, 5, "#808080"]);
            expect([result.surfaceAnalysis, result.draftDirection]).toEqual([Inputs.OCCT.surfaceAnalysisEnum.none, [0, 1, 0]]);
            expect("analysisMin" in result).toBe(false);
            expect("analysisMax" in result).toBe(false);
        });

        it("should take the edge contrast as its last constructor parameter and leave it out by default", () => {
            // Act
            const given = new Draw.DrawOcctShapeOptions(
                undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
                undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
                undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, 0.4
            );
            const left = new Draw.DrawOcctShapeOptions();

            // Assert
            expect(given.edgeContrast).toBe(0.4);
            expect(given.edgeColour).toBe("#ffffff");
            expect("edgeContrast" in left).toBe(false);
        });

        it("should take the angular and the relative deflection after the edge contrast, 0.5 and false by default", () => {
            // Act
            const given = new Draw.DrawOcctShapeOptions(
                undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
                undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
                undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, 0.2, true
            );
            const left = new Draw.DrawOcctShapeOptions();

            // Assert
            expect(given.angularDeflection).toBe(0.2);
            expect(given.relativeDeflection).toBe(true);
            expect("edgeContrast" in given).toBe(false);
            expect(left.angularDeflection).toBe(0.5);
            expect(left.relativeDeflection).toBe(false);
        });

        it("should take the precision share after the relative deflection, 0 by default", () => {
            // Act
            const given = new Draw.DrawOcctShapeOptions(
                undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
                undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
                undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, 0.2, true, 0.00005
            );
            const left = new Draw.DrawOcctShapeOptions();

            // Assert
            expect(given.relativeDeflection).toBe(true);
            expect(given.precisionShare).toBe(0.00005);
            expect(left.precisionShare).toBe(0);
        });
    });

    describe("DrawOcctSheetOptions", () => {
        it("should take every color, the edges and the bend lines in its constructor, the sides' colors after the walls'", () => {
            // Act
            const options = new Draw.DrawOcctSheetOptions("#101010", "#202020", "#303030", "#404040", "#505050", "#00aa00", "#aa0000", "#606060", 3, "#707070", true, Inputs.OCCT.sheetMetalBendLineEnum.outsideCenter, "#808080", 4);

            // Assert
            expect(options).toStrictEqual(Object.assign(new Draw.DrawOcctSheetOptions(), {
                regionColour: "#101010", bendColour: "#202020", formedColour: "#303030", formColour: "#404040", wallColour: "#505050",
                insideColour: "#00aa00", outsideColour: "#aa0000", edgeColour: "#606060", edgeWidth: 3, tangentEdgeColour: "#707070",
                drawBendLines: true, bendLineKind: Inputs.OCCT.sheetMetalBendLineEnum.outsideCenter, bendLineColour: "#808080", bendLineWidth: 4,
            }));
        });

        it("should leave the walls and both sides of the material without a color of their own by default", () => {
            // Act
            const options = new Draw.DrawOcctSheetOptions();

            // Assert
            expect([options.wallColour, options.insideColour, options.outsideColour]).toEqual([undefined, undefined, undefined]);
            expect([options.regionColour, options.bendColour, options.drawBendLines]).toEqual(["#ffffff", "#9fb8d6", false]);
        });
    });

    describe("DrawOcctDocumentOptions and DrawHatchedSectionOptions", () => {
        const DOCUMENT_ONLY = ["upAxis", "meshing", "edges", "drawAnnotations", "annotations"];
        const SECTION_ONLY = ["hatchColour", "hatchWidth"];

        it("should leave a plain shape's options without any document or section setting", () => {
            // Act
            const shape = new Draw.DrawOcctShapeOptions();

            // Assert
            expect([...DOCUMENT_ONLY, ...SECTION_ONLY].filter(name => name in shape)).toEqual([]);
        });

        it("should hold only the document's own settings, turned Y-up, edges on and annotations off, its pieces left out", () => {
            // Act
            const document = new Draw.DrawOcctDocumentOptions();

            // Assert
            expect(document).not.toBeInstanceOf(Draw.DrawOcctShapeOptions);
            expect(Object.keys(document)).toEqual(["upAxis", "drawEdges", "drawAnnotations"]);
            expect(document.upAxis).toBe(Base.upAxisConversionEnum.zUpToYUp);
            expect(document.drawEdges).toBe(true);
            expect(document.drawAnnotations).toBe(false);
        });

        it("should take the document's settings and pieces in its constructor", () => {
            // Arrange
            const meshing = new Draw.DrawMeshingOptions(0.2);
            const edges = new Draw.DrawEdgesOptions("#333333");
            const annotations = new Draw.DrawAnnotationsOptions("FRONT");

            // Act
            const document = new Draw.DrawOcctDocumentOptions(Base.upAxisConversionEnum.keep, meshing, false, edges, true, annotations);

            // Assert
            expect(document).toEqual({ upAxis: Base.upAxisConversionEnum.keep, meshing, drawEdges: false, edges, drawAnnotations: true, annotations });
        });

        it("should give each piece its defaults, and take what is given in its constructor", () => {
            // Act
            const meshing = new Draw.DrawMeshingOptions();
            const edges = new Draw.DrawEdgesOptions();
            const annotations = new Draw.DrawAnnotationsOptions();
            const given = [new Draw.DrawMeshingOptions(0.2, 0.1, true, true, false), new Draw.DrawEdgesOptions("#333333", 4, 0.5), new Draw.DrawAnnotationsOptions("FRONT", "#ff0000", 3, false)];

            // Assert
            expect(meshing).toEqual({ precision: 0.01, angularDeflection: 0.5, relativeDeflection: false, forceFaceDeflection: false, allowQualityDecrease: true });
            expect(edges).toEqual({ edgeColour: "#000000", edgeWidth: 2, edgeOpacity: 1 });
            expect(annotations).toEqual({ annotationColour: "#0047ab", annotationWidth: 2, annotationsFilled: true });
            expect(given).toEqual([
                { precision: 0.2, angularDeflection: 0.1, relativeDeflection: true, forceFaceDeflection: true, allowQualityDecrease: false },
                { edgeColour: "#333333", edgeWidth: 4, edgeOpacity: 0.5 },
                { annotationsView: "FRONT", annotationColour: "#ff0000", annotationWidth: 3, annotationsFilled: false },
            ]);
        });

        it("should hold only the section's own settings, white faces, edges on and a black hatch one wide", () => {
            // Act
            const section = new Draw.DrawHatchedSectionOptions();
            const edges = new Draw.DrawEdgesOptions("#333333");
            const given = new Draw.DrawHatchedSectionOptions(0.5, "#eeeeee", false, edges, "#00ff00", 3);

            // Assert
            expect(section).not.toBeInstanceOf(Draw.DrawOcctShapeOptions);
            expect(section).toEqual({ precision: 0.01, faceColour: "#ffffff", drawEdges: true, hatchColour: "#000000", hatchWidth: 1 });
            expect(given).toEqual({ precision: 0.5, faceColour: "#eeeeee", drawEdges: false, edges, hatchColour: "#00ff00", hatchWidth: 3 });
            expect(DOCUMENT_ONLY.filter(name => name in section && name !== "edges")).toEqual([]);
        });
    });

    describe("DrawBasicGeometryOptions", () => {
        it("should set properties from constructor parameters", () => {
            // Arrange
            const colours = ["#ff0000", "#00ff00", "#0000ff"];
            const size = 0.5;
            const opacity = 0.8;
            const updatable = true;
            const hidden = true;
            const drawTwoSided = false;
            const backFaceColour = "#ffff00";
            const backFaceOpacity = 0.6;
            const colorMapStrategy = Base.colorMapStrategyEnum.repeatColors;
            const arrowSize = 0.2;
            const arrowAngle = 45;

            // Act
            const result = new Draw.DrawBasicGeometryOptions(
                colours,
                size,
                opacity,
                updatable,
                hidden,
                drawTwoSided,
                backFaceColour,
                backFaceOpacity,
                colorMapStrategy,
                arrowSize,
                arrowAngle
            );

            // Assert
            expect(result.colours).toBe(colours);
            expect(result.size).toBe(0.5);
            expect(result.opacity).toBe(0.8);
            expect(result.updatable).toBe(true);
            expect(result.hidden).toBe(true);
            expect(result.drawTwoSided).toBe(false);
            expect(result.backFaceColour).toBe("#ffff00");
            expect(result.backFaceOpacity).toBe(0.6);
            expect(result.colorMapStrategy).toBe(Base.colorMapStrategyEnum.repeatColors);
            expect(result.arrowSize).toBe(0.2);
            expect(result.arrowAngle).toBe(45);
        });

        it("should have correct default values when no parameters are provided", () => {
            // Arrange & Act
            const result = new Draw.DrawBasicGeometryOptions();

            // Assert
            expect(result.colours).toBe("#ff0000");
            expect(result.colorMapStrategy).toBe(Base.colorMapStrategyEnum.lastColorRemainder);
            expect(result.size).toBe(0.1);
            expect(result.opacity).toBe(1);
            expect(result.updatable).toBe(false);
            expect(result.hidden).toBe(false);
            expect(result.drawTwoSided).toBe(true);
            expect(result.backFaceColour).toBe("#0000ff");
            expect(result.backFaceOpacity).toBe(1);
            expect(result.arrowSize).toBe(0);
            expect(result.arrowAngle).toBe(15);
        });
    });

    describe("GenericTextureDto", () => {
        it("should set properties from constructor parameters", () => {
            // Arrange
            const url = "https://example.com/texture.png";
            const name = "TestTexture";
            const uScale = 2;
            const vScale = 3;
            const uOffset = 0.5;
            const vOffset = 0.7;
            const wAng = 1.57;
            const invertY = true;
            const invertZ = true;
            const samplingMode = Draw.samplingModeEnum.trilinear;

            // Act
            const result = new Draw.GenericTextureDto(
                url,
                name,
                uScale,
                vScale,
                uOffset,
                vOffset,
                wAng,
                invertY,
                invertZ,
                samplingMode
            );

            // Assert
            expect(result.url).toBe("https://example.com/texture.png");
            expect(result.name).toBe("TestTexture");
            expect(result.uScale).toBe(2);
            expect(result.vScale).toBe(3);
            expect(result.uOffset).toBe(0.5);
            expect(result.vOffset).toBe(0.7);
            expect(result.wAng).toBe(1.57);
            expect(result.invertY).toBe(true);
            expect(result.invertZ).toBe(true);
            expect(result.samplingMode).toBe(Draw.samplingModeEnum.trilinear);
        });

        it("should have correct default values when no parameters are provided", () => {
            // Arrange & Act
            const result = new Draw.GenericTextureDto();

            // Assert
            expect(result.url).toBeUndefined();
            expect(result.name).toBe("Texture");
            expect(result.uScale).toBe(1);
            expect(result.vScale).toBe(1);
            expect(result.uOffset).toBe(0);
            expect(result.vOffset).toBe(0);
            expect(result.wAng).toBe(0);
            expect(result.invertY).toBe(false);
            expect(result.invertZ).toBe(false);
            expect(result.samplingMode).toBe(Draw.samplingModeEnum.nearest);
        });
    });

    describe("GenericPBRMaterialDto", () => {
        it("should set properties from constructor parameters", () => {
            // Arrange
            const name = "TestMaterial";
            const baseColor = "#ff00ff";
            const metallic = 0.8;
            const roughness = 0.3;
            const alpha = 0.9;
            const emissiveColor = "#ffff00";
            const emissiveIntensity = 2.5;
            const zOffset = 0.5;
            const zOffsetUnits = 2;
            const baseColorTexture = { url: "base.png" } as Base.Texture;
            const metallicRoughnessTexture = { url: "metal.png" } as Base.Texture;
            const normalTexture = { url: "normal.png" } as Base.Texture;
            const emissiveTexture = { url: "emissive.png" } as Base.Texture;
            const occlusionTexture = { url: "occlusion.png" } as Base.Texture;
            const alphaMode = Draw.alphaModeEnum.blend;
            const alphaCutoff = 0.7;
            const doubleSided = false;
            const wireframe = true;
            const unlit = true;

            // Act
            const result = new Draw.GenericPBRMaterialDto(
                name,
                baseColor,
                metallic,
                roughness,
                alpha,
                emissiveColor,
                emissiveIntensity,
                zOffset,
                zOffsetUnits,
                baseColorTexture,
                metallicRoughnessTexture,
                normalTexture,
                emissiveTexture,
                occlusionTexture,
                alphaMode,
                alphaCutoff,
                doubleSided,
                wireframe,
                unlit
            );

            // Assert
            expect(result.name).toBe("TestMaterial");
            expect(result.baseColor).toBe("#ff00ff");
            expect(result.metallic).toBe(0.8);
            expect(result.roughness).toBe(0.3);
            expect(result.alpha).toBe(0.9);
            expect(result.emissiveColor).toBe("#ffff00");
            expect(result.emissiveIntensity).toBe(2.5);
            expect(result.zOffset).toBe(0.5);
            expect(result.zOffsetUnits).toBe(2);
            expect(result.baseColorTexture).toBe(baseColorTexture);
            expect(result.metallicRoughnessTexture).toBe(metallicRoughnessTexture);
            expect(result.normalTexture).toBe(normalTexture);
            expect(result.emissiveTexture).toBe(emissiveTexture);
            expect(result.occlusionTexture).toBe(occlusionTexture);
            expect(result.alphaMode).toBe(Draw.alphaModeEnum.blend);
            expect(result.alphaCutoff).toBe(0.7);
            expect(result.doubleSided).toBe(false);
            expect(result.wireframe).toBe(true);
            expect(result.unlit).toBe(true);
        });

        it("should have correct default values when no parameters are provided", () => {
            // Arrange & Act
            const result = new Draw.GenericPBRMaterialDto();

            // Assert
            expect(result.name).toBe("PBRMaterial");
            expect(result.baseColor).toBe("#0000ff");
            expect(result.metallic).toBe(0.5);
            expect(result.roughness).toBe(0.5);
            expect(result.alpha).toBe(1);
            expect(result.emissiveColor).toBe("#000000");
            expect(result.emissiveIntensity).toBe(1);
            expect(result.zOffset).toBe(0);
            expect(result.zOffsetUnits).toBe(0);
            expect(result.baseColorTexture).toBeUndefined();
            expect(result.metallicRoughnessTexture).toBeUndefined();
            expect(result.normalTexture).toBeUndefined();
            expect(result.emissiveTexture).toBeUndefined();
            expect(result.occlusionTexture).toBeUndefined();
            expect(result.alphaMode).toBe(Draw.alphaModeEnum.opaque);
            expect(result.alphaCutoff).toBe(0.5);
            expect(result.doubleSided).toBe(false);
            expect(result.wireframe).toBe(false);
            expect(result.unlit).toBe(false);
        });
    });

    describe("the recipe meshes options and element DTOs", () => {
        it("should set every property from its constructor parameter", () => {
            // Arrange
            const drawn = { name: "drawn" };
            const mesh = { name: "mesh" };

            // Act
            const options = new Draw.DrawRecipeMeshesOptions("name", false, 5, 1000, "#123456", 0.5, 0.3, 0.2);
            const visibility = new Draw.RecipeElementsVisibilityDto(drawn, ["a"], false);
            const colour = new Draw.RecipeElementsColourDto(drawn, ["a"], "#ffaa00", 0.4);
            const pick = new Draw.RecipeElementPickDto(drawn, mesh, 7, 3);

            // Assert
            expect({ ...options }).toEqual({ elementKey: "name", instancing: false, minInstances: 5, maxBatchVertices: 1000, defaultColour: "#123456", defaultOpacity: 0.5, metallic: 0.3, roughness: 0.2 });
            expect({ ...visibility }).toEqual({ drawn, keys: ["a"], visible: false });
            expect({ ...colour }).toEqual({ drawn, keys: ["a"], colour: "#ffaa00", opacity: 0.4 });
            expect({ ...pick }).toEqual({ drawn, mesh, triangle: 7, instance: 3 });
        });

        it("should take the defaults when no parameters are given", () => {
            // Arrange & Act
            const options = new Draw.DrawRecipeMeshesOptions();
            const visibility = new Draw.RecipeElementsVisibilityDto();
            const colour = new Draw.RecipeElementsColourDto();
            const pick = new Draw.RecipeElementPickDto();

            // Assert
            expect({ ...options }).toEqual({ elementKey: "globalId", instancing: true, minInstances: 2, maxBatchVertices: 1000000, defaultColour: "#cccccc", defaultOpacity: 1, metallic: 0, roughness: 0.8 });
            expect({ ...visibility }).toEqual({ visible: true });
            expect({ ...colour }).toEqual({ opacity: 1 });
            expect({ ...pick }).toEqual({});
        });
    });
});
