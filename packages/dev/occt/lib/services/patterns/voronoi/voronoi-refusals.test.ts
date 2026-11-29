import { describe, it, expect } from "vitest";
import { wasReadFromKernel } from "../../../kernel-exception-reads";
import { inVoronoiWords, voronoiRefusalNaming } from "./voronoi-refusals";

describe("voronoi refusals in the API's words", () => {

    it("should name the API method in place of the exception type and the kernel function a refusal starts with, keeping the rest", () => {
        // Act
        const renamed = inVoronoiWords("Standard_DomainError: VoronoiCells2d: seed 3 lies outside the face", "cells2d");

        // Assert
        expect(renamed).toBe("patterns.voronoi.cells2d: seed 3 lies outside the face");
    });

    it("should name the twin that was called, though the kernel speaks for the function both call", () => {
        // Act
        const renamed = inVoronoiWords("Standard_DomainError: VoronoiPerforate: factor 2 is not a scale from 0 to 1", "perforateWithReport");

        // Assert
        expect(renamed).toBe("patterns.voronoi.perforateWithReport: factor 2 is not a scale from 0 to 1");
    });

    it("should name the method in a refusal that carries no exception type", () => {
        // Act
        const renamed = inVoronoiWords("VoronoiCells3d: the shape is null", "cells3d");

        // Assert
        expect(renamed).toBe("patterns.voronoi.cells3d: the shape is null");
    });

    it("should leave a message that does not start with a kernel voronoi function as it is", () => {
        // Act
        const results = ["StdFail_NotDone: BRep_API: command not done", "Standard_DomainError: the VoronoiCells2d: inside", "SheetHem: an open hem needs a gap greater than 0", "Voronoid: nothing"].map(message => inVoronoiWords(message, "cells2d"));

        // Assert
        expect(results).toEqual([undefined, undefined, undefined, undefined]);
    });

    it("should give a renamed refusal as an error read from the kernel, and none for a message it leaves", () => {
        // Arrange
        const naming = voronoiRefusalNaming("delaunay2d", {});

        // Act
        const renamed = naming("Standard_NullObject: VoronoiDelaunay2d: the face is null");
        const left = naming("gp_Dir: the vector has no length");

        // Assert
        expect(renamed?.message).toBe("patterns.voronoi.delaunay2d: the face is null");
        expect(wasReadFromKernel(renamed)).toBe(true);
        expect(left).toBeUndefined();
    });

    it("should name the range of a setting the kernel refuses as out of range, read from the DTO of the method called", () => {
        // Arrange
        const naming = voronoiRefusalNaming("perforateWithReport", { scale: 1 });

        // Act
        const renamed = naming("Standard_DomainError: VoronoiPerforate: scale is not a number in its allowed range");

        // Assert
        expect(renamed?.message).toBe("patterns.voronoi.perforateWithReport: scale must be from 0.001 to 0.999");
        expect(wasReadFromKernel(renamed)).toBe(true);
    });
});
