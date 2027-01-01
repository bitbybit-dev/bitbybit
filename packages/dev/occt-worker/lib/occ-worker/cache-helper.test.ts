import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import type { BitbybitOcctModule } from "@bitbybit-dev/occt/bitbybit-dev-occt/bitbybit-dev-occt";
import initOpenCascade from "@bitbybit-dev/occt/bitbybit-dev-occt/bitbybit-dev-occt";
import { isRecord } from "@bitbybit-dev/base";
import { CacheHelper } from "./cache-helper";

function javaStringHash(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = ((hash << 5) - hash) + str.charCodeAt(i);
        hash = hash & hash;
    }
    return hash;
}

describe("CacheHelper unit tests", () => {
    let occt: BitbybitOcctModule;
    let cacheHelper: CacheHelper;

    beforeAll(async () => {
        occt = await initOpenCascade();
    });

    beforeEach(() => {
        cacheHelper = new CacheHelper();
    });

    describe("isOCCTObject", () => {
        it("should return false for undefined", () => {
            expect(cacheHelper.isOCCTObject(undefined)).toBe(false);
        });

        it("should return false for null", () => {
            expect(cacheHelper.isOCCTObject(null)).toBe(false);
        });

        it("should return false for primitive values", () => {
            expect(cacheHelper.isOCCTObject(123)).toBe(false);
            expect(cacheHelper.isOCCTObject("string")).toBe(false);
            expect(cacheHelper.isOCCTObject(true)).toBe(false);
        });

        it("should return false for plain objects", () => {
            expect(cacheHelper.isOCCTObject({})).toBe(false);
            expect(cacheHelper.isOCCTObject({ prop: "value" })).toBe(false);
        });

        it("should return false for empty arrays", () => {
            expect(cacheHelper.isOCCTObject([])).toBe(false);
        });

        it("should return true for OCCT objects with $$ property", () => {
            const mockOCCTObject = { $$: { ptr: 123 }, ShapeType: () => 1 };
            expect(cacheHelper.isOCCTObject(mockOCCTObject)).toBe(true);
        });

        it("should return true for arrays with OCCT objects", () => {
            const mockOCCTObject = { $$: { ptr: 123 }, ShapeType: () => 1 };
            expect(cacheHelper.isOCCTObject([mockOCCTObject])).toBe(true);
        });

        it("should return false for arrays with non-OCCT objects", () => {
            expect(cacheHelper.isOCCTObject([{}])).toBe(false);
            expect(cacheHelper.isOCCTObject([{ prop: "value" }])).toBe(false);
        });

        it("should identify real OCCT shapes", () => {
            const point = new occt.gp_Pnt(0, 0, 0);
            const vertex = new occt.BRepBuilderAPI_MakeVertex(point);
            const shape = vertex.Vertex();
            
            expect(cacheHelper.isOCCTObject(shape)).toBe(true);
            
            shape.delete();
            vertex.delete();
            point.delete();
        });
    });

    describe("computeHash", () => {
        it("should compute consistent hash for same arguments", () => {
            const args1 = { functionName: "test", param1: 1, param2: "value" };
            const args2 = { functionName: "test", param1: 1, param2: "value" };
            
            const hash1 = cacheHelper.computeHash(args1);
            const hash2 = cacheHelper.computeHash(args2);
            
            expect(hash1).toBe(hash2);
        });

        it("should compute different hashes for different arguments", () => {
            const args1 = { functionName: "test", param1: 1 };
            const args2 = { functionName: "test", param1: 2 };
            
            const hash1 = cacheHelper.computeHash(args1);
            const hash2 = cacheHelper.computeHash(args2);
            
            expect(hash1).not.toBe(hash2);
        });

        it("should key a property named like a pointer as ordinary data", () => {
            const args1 = { functionName: "test", param1: 1, ptr: 12345 };
            const args2 = { functionName: "test", param1: 1, ptr: 67890 };

            const hash1 = cacheHelper.computeHash(args1);
            const hash2 = cacheHelper.computeHash(args2);

            expect(hash1).not.toBe(hash2);
        });

        it("should return raw string when raw parameter is true", () => {
            const args = { functionName: "test", param1: 1 };
            const result = cacheHelper.computeHash(args, true);
            
            expect(typeof result).toBe("string");
            expect(result).toContain("functionName");
            expect(result).toContain("test");
        });

        it("should return exactly the JSON of the arguments when raw is true", () => {
            const args = { functionName: "test", param1: 1 };
            expect(cacheHelper.computeHash(args, true)).toBe(JSON.stringify(args));
        });

        it("should be a pure function of the arguments", () => {
            expect(cacheHelper.computeHash({ functionName: "test", param1: 1 })).toBe(8436340963968630);
        });

        it("should produce non-negative safe integers", () => {
            const keys = [{}, { functionName: "test" }, { functionName: "test", nested: { deep: [1, 2, 3] } }]
                .map(args => cacheHelper.computeHash(args));
            keys.forEach(key => {
                expect(Number.isSafeInteger(key)).toBe(true);
                expect(key).toBeGreaterThanOrEqual(0);
            });
        });

        it("should separate arguments that collide under a 32-bit string hash", () => {
            const first = { functionName: "test", name: "Aa" };
            const second = { functionName: "test", name: "BB" };
            expect(javaStringHash(JSON.stringify(first))).toBe(javaStringHash(JSON.stringify(second)));
            expect(cacheHelper.computeHash(first)).not.toBe(cacheHelper.computeHash(second));
        });

        it("should separate two operations that share a 32-bit key", () => {
            const shape = { hash: -1322661805, type: "occ-shape" };
            const cylinder = { functionName: "shapes.solid.createCylinder", inputs: { radius: 12.4, height: 7, shape } };
            const sphere = { functionName: "shapes.solid.createSphere", inputs: { radius: 68.7, height: 1.25, shape } };
            expect(javaStringHash(JSON.stringify(cylinder))).toBe(javaStringHash(JSON.stringify(sphere)));
            expect(cacheHelper.computeHash(cylinder)).not.toBe(cacheHelper.computeHash(sphere));
        });

        it("should compute hash for empty object", () => {
            const hash = cacheHelper.computeHash({});
            expect(typeof hash).toBe("number");
        });

        it("should compute hash for nested objects", () => {
            const args = {
                functionName: "test",
                nested: {
                    level1: {
                        level2: "value"
                    }
                }
            };
            const hash = cacheHelper.computeHash(args);
            expect(typeof hash).toBe("number");
        });
    });

    describe("large / binary input hashing (digest)", () => {
        const LARGE = "x".repeat(CacheHelper.LARGE_STRING_THRESHOLD + 1);

        it("digestIfLargeOrBinary returns undefined for small strings and non-large values", () => {
            expect(cacheHelper.digestIfLargeOrBinary("short")).toBeUndefined();
            expect(cacheHelper.digestIfLargeOrBinary(42)).toBeUndefined();
            expect(cacheHelper.digestIfLargeOrBinary(null)).toBeUndefined();
            expect(cacheHelper.digestIfLargeOrBinary({ a: 1 })).toBeUndefined();
        });

        it("digestIfLargeOrBinary returns a compact content digest for large strings", () => {
            const digest = cacheHelper.digestIfLargeOrBinary(LARGE);
            expect(digest).toBeDefined();
            expect(digest.length).toBe(LARGE.length);
            expect(typeof digest.__largeStringDigest__).toBe("number");
            expect(cacheHelper.digestIfLargeOrBinary("x".repeat(LARGE.length))).toEqual(digest);
            const other = cacheHelper.digestIfLargeOrBinary("y".repeat(LARGE.length));
            expect(other.__largeStringDigest__).not.toBe(digest.__largeStringDigest__);
        });

        it("digestIfLargeOrBinary digests binary buffers by content", () => {
            const a = new Uint8Array([1, 2, 3, 4]);
            const b = new Uint8Array([1, 2, 3, 4]);
            const c = new Uint8Array([1, 2, 3, 5]);
            const da = cacheHelper.digestIfLargeOrBinary(a);
            expect(da.byteLength).toBe(4);
            expect(typeof da.__binaryDigest__).toBe("number");
            expect(cacheHelper.digestIfLargeOrBinary(b)).toEqual(da);
            expect(cacheHelper.digestIfLargeOrBinary(c).__binaryDigest__).not.toBe(da.__binaryDigest__);
            expect(cacheHelper.digestIfLargeOrBinary(a.buffer).__binaryDigest__).toBe(da.__binaryDigest__);
        });

        it("toHashableArgs leaves ordinary args unchanged (identity)", () => {
            const args = { functionName: "test", inputs: { x: 1, name: "short" } };
            expect(cacheHelper.toHashableArgs(args)).toBe(args);
        });

        it("toHashableArgs replaces large payloads inside inputs with a digest", () => {
            const args = { functionName: "loadStep", inputs: { stepData: LARGE, scale: 2 } };
            const hashable = cacheHelper.toHashableArgs(args);
            expect(hashable).not.toBe(args);
            expect(hashable.inputs.stepData.__largeStringDigest__).toBeDefined();
            expect(hashable.inputs.scale).toBe(2);
            expect(args.inputs.stepData).toBe(LARGE);
        });

        it("computeHash does not crash on large input and stays content-sensitive", () => {
            const a = { functionName: "loadStep", inputs: { stepData: LARGE } };
            const b = { functionName: "loadStep", inputs: { stepData: "x".repeat(LARGE.length) } };
            const c = { functionName: "loadStep", inputs: { stepData: "y".repeat(LARGE.length) } };
            const ha = cacheHelper.computeHash(a);
            expect(typeof ha).toBe("number");
            expect(cacheHelper.computeHash(b)).toBe(ha);
            expect(cacheHelper.computeHash(c)).not.toBe(ha);
        });

        it("cacheOp caches results of large-input ops and serves them on re-run", () => {
            const point = new occt.gp_Pnt(0, 0, 0);
            const vertex = new occt.BRepBuilderAPI_MakeVertex(point);
            const shape = vertex.Vertex();

            const args = { functionName: "loadStep", inputs: { stepData: LARGE } };
            let missCount = 0;
            const result = cacheHelper.cacheOp(args, () => { missCount++; return shape; });
            expect(missCount).toBe(1);
            expect(result.hash).toBeDefined();

            const result2 = cacheHelper.cacheOp(args, () => { missCount++; return shape; });
            expect(missCount).toBe(1);
            expect(result2.hash).toBe(result.hash);

            const argsOther = { functionName: "loadStep", inputs: { stepData: "z".repeat(LARGE.length) } };
            cacheHelper.cacheOp(argsOther, () => { missCount++; return shape; });
            expect(missCount).toBe(2);

            shape.delete();
            vertex.delete();
            point.delete();
        });
    });

    describe("nested shape hashing (e.g. SVG import results)", () => {
        it("hashes + caches shapes nested inside a custom result structure", () => {
            const point1 = new occt.gp_Pnt(0, 0, 0);
            const vertex1 = new occt.BRepBuilderAPI_MakeVertex(point1);
            const shapeA = vertex1.Vertex();
            const point2 = new occt.gp_Pnt(1, 0, 0);
            const vertex2 = new occt.BRepBuilderAPI_MakeVertex(point2);
            const shapeB = vertex2.Vertex();

            const args = { functionName: "svg.loadSVG", inputs: { svg: "<svg/>" } };
            const result = cacheHelper.cacheOp(args, () => ({
                shapes: [
                    { shape: shapeA, isFace: false, elementType: "path" },
                    { shape: shapeB, isFace: true, elementType: "rect" },
                ],
                viewBox: [0, 0, 10, 10],
                warnings: [],
            }));

            expect(result.shapes[0].shape.hash).toBeDefined();
            expect(result.shapes[1].shape.hash).toBeDefined();
            expect(result.shapes[0].shape.hash).not.toBe(result.shapes[1].shape.hash);

            expect(cacheHelper.checkCache(result.shapes[0].shape.hash)).toBeTruthy();
            expect(cacheHelper.checkCache(result.shapes[1].shape.hash)).toBeTruthy();

            shapeA.delete();
            shapeB.delete();
            vertex1.delete();
            vertex2.delete();
            point1.delete();
            point2.delete();
        });
    });

    describe("stringToHash", () => {
        it("should hash the empty string to a stable safe integer", () => {
            const hash = cacheHelper.stringToHash("");
            expect(hash).toBe(cacheHelper.stringToHash(""));
            expect(Number.isSafeInteger(hash)).toBe(true);
        });

        it("should convert string to consistent hash", () => {
            const hash1 = cacheHelper.stringToHash("test");
            const hash2 = cacheHelper.stringToHash("test");
            expect(hash1).toBe(hash2);
        });

        it("should produce different hashes for different strings", () => {
            const hash1 = cacheHelper.stringToHash("test1");
            const hash2 = cacheHelper.stringToHash("test2");
            expect(hash1).not.toBe(hash2);
        });

        it("should return a number", () => {
            const hash = cacheHelper.stringToHash("test");
            expect(typeof hash).toBe("number");
        });
    });

    describe("addToCache and checkCache", () => {
        it("should add and retrieve shape from cache", () => {
            const point = new occt.gp_Pnt(0, 0, 0);
            const vertex = new occt.BRepBuilderAPI_MakeVertex(point);
            const shape = vertex.Vertex();
            
            const hash = "test-hash-123";
            cacheHelper.addToCache(hash, shape);
            
            const cached = cacheHelper.checkCache(hash);
            expect(cached).toBeDefined();
            expect(cached.hash).toBe(hash);
            
            shape.delete();
            vertex.delete();
            point.delete();
        });

        it("should return null for non-existent cache entry", () => {
            const cached = cacheHelper.checkCache("non-existent-hash");
            expect(cached).toBeNull();
        });

        it("should cache non-OCCT values", () => {
            const hash = "value-hash";
            const value = { data: "test", number: 42 };
            
            cacheHelper.addToCache(hash, value);
            const cached = cacheHelper.checkCache(hash);
            
            expect(cached).toEqual(value);
        });

        it("should return null for deleted OCCT shape", () => {
            const point = new occt.gp_Pnt(0, 0, 0);
            const vertex = new occt.BRepBuilderAPI_MakeVertex(point);
            const shape = vertex.Vertex();
            
            const hash = "test-hash-deleted";
            cacheHelper.addToCache(hash, shape);
            
            shape.delete();
            
            const cached = cacheHelper.checkCache(hash);
            expect(cached).toBeNull();
            
            vertex.delete();
            point.delete();
        });

        it("should handle array of OCCT shapes in cache", () => {
            const point1 = new occt.gp_Pnt(0, 0, 0);
            const vertex1 = new occt.BRepBuilderAPI_MakeVertex(point1);
            const shape1 = vertex1.Vertex();
            
            const point2 = new occt.gp_Pnt(1, 1, 1);
            const vertex2 = new occt.BRepBuilderAPI_MakeVertex(point2);
            const shape2 = vertex2.Vertex();
            
            const shapes = [shape1, shape2];
            const hash = "array-hash";
            
            cacheHelper.addToCache(hash, shapes);
            const cached = cacheHelper.checkCache(hash);
            
            expect(cached).toBeDefined();
            expect(Array.isArray(cached)).toBe(true);
            expect(cached.length).toBe(2);
            
            shape1.delete();
            shape2.delete();
            vertex1.delete();
            vertex2.delete();
            point1.delete();
            point2.delete();
        });

        it("should return null if any shape in array is deleted", () => {
            const point1 = new occt.gp_Pnt(0, 0, 0);
            const vertex1 = new occt.BRepBuilderAPI_MakeVertex(point1);
            const shape1 = vertex1.Vertex();
            
            const point2 = new occt.gp_Pnt(1, 1, 1);
            const vertex2 = new occt.BRepBuilderAPI_MakeVertex(point2);
            const shape2 = vertex2.Vertex();
            
            const shapes = [shape1, shape2];
            const hash = "array-hash-deleted";
            
            cacheHelper.addToCache(hash, shapes);
            
            shape1.delete();
            
            const cached = cacheHelper.checkCache(hash);
            expect(cached).toBeNull();
            
            shape2.delete();
            vertex1.delete();
            vertex2.delete();
            point1.delete();
            point2.delete();
        });
    });

    describe("cacheOp", () => {
        it("should call cacheMiss function when cache is empty", () => {
            const args = { functionName: "test", param: 1 };
            const mockResult = { value: "result" };
            let cacheMissCalled = false;
            const cacheMiss = () => {
                cacheMissCalled = true;
                return mockResult;
            };
            
            const result = cacheHelper.cacheOp(args, cacheMiss);
            
            expect(cacheMissCalled).toBe(true);
            expect(result).toEqual(mockResult);
        });

        it("should serve the cached result again when the arguments mention pointers", () => {
            const args = { functionName: "test", inputs: { ptrCount: 3, label: "sculptress" } };
            let cacheMissCallCount = 0;
            const cacheMiss = () => {
                cacheMissCallCount++;
                return { value: "result" };
            };

            const first = cacheHelper.cacheOp(args, cacheMiss);
            const second = cacheHelper.cacheOp(args, cacheMiss);

            expect(cacheMissCallCount).toBe(1);
            expect(second).toEqual(first);
        });

        it("should return cached value without calling cacheMiss", () => {
            const args = { functionName: "test", param: 1 };
            const mockResult = { value: "result" };
            let cacheMissCallCount = 0;
            const cacheMiss = () => {
                cacheMissCallCount++;
                return mockResult;
            };
            
            cacheHelper.cacheOp(args, cacheMiss);
            expect(cacheMissCallCount).toBe(1);
            
            let cacheMiss2Called = false;
            const cacheMiss2 = () => {
                cacheMiss2Called = true;
                return mockResult;
            };
            const result2 = cacheHelper.cacheOp(args, cacheMiss2);
            expect(cacheMiss2Called).toBe(false);
            expect(result2).toEqual(mockResult);
        });

        it.each([0, ""])("should hand back a cached %j on the second call as itself, without running it again", (falsy) => {
            // Arrange
            const args = { functionName: "measure.something", inputs: { hash: 7 } };
            let calls = 0;
            cacheHelper.cacheOp(args, () => { calls += 1; return falsy; });

            // Act
            const second = cacheHelper.cacheOp(args, () => { calls += 1; return falsy; });

            // Assert
            expect(second).toBe(falsy);
            expect(calls).toBe(1);
        });

        it("should keep a cached falsy result wrapped, so it cannot be mistaken for a missing entry", () => {
            // Arrange
            const args = { functionName: "evaluate.isEmpty", inputs: { hash: 8 } };

            // Act
            cacheHelper.cacheOp(args, () => 0);

            // Assert
            expect(cacheHelper.checkCache(cacheHelper.computeHash(args))).toEqual({ value: 0, hash: cacheHelper.computeHash(args) });
        });

        it("should hand back a cached false result on the second call instead of null", () => {
            // Arrange
            const args = { functionName: "evaluate.isEmpty", inputs: { hash: 7 } };
            let calls = 0;
            cacheHelper.cacheOp(args, () => { calls += 1; return false; });

            // Act
            const second = cacheHelper.cacheOp(args, () => { calls += 1; return false; });

            // Assert
            expect(second).toBe(false);
            expect(calls).toBe(1);
        });

        it("should cache OCCT shapes and return hash reference", () => {
            const point = new occt.gp_Pnt(0, 0, 0);
            const vertex = new occt.BRepBuilderAPI_MakeVertex(point);
            const shape = vertex.Vertex();
            
            const args = { functionName: "createVertex" };
            let cacheMissCallCount = 0;
            const cacheMiss = () => {
                cacheMissCallCount++;
                return shape;
            };
            
            const result = cacheHelper.cacheOp(args, cacheMiss);
            
            expect(result).toBeDefined();
            expect(result.hash).toBeDefined();
            expect(cacheMissCallCount).toBe(1);
            
            let cacheMiss2Called = false;
            const cacheMiss2 = () => {
                cacheMiss2Called = true;
                return shape;
            };
            const result2 = cacheHelper.cacheOp(args, cacheMiss2);
            expect(cacheMiss2Called).toBe(false);
            expect(result2.hash).toBe(result.hash);
            
            shape.delete();
            vertex.delete();
            point.delete();
        });

        it("should handle array of OCCT shapes", () => {
            const point1 = new occt.gp_Pnt(0, 0, 0);
            const vertex1 = new occt.BRepBuilderAPI_MakeVertex(point1);
            const shape1 = vertex1.Vertex();
            
            const point2 = new occt.gp_Pnt(1, 1, 1);
            const vertex2 = new occt.BRepBuilderAPI_MakeVertex(point2);
            const shape2 = vertex2.Vertex();
            
            const shapes = [shape1, shape2];
            const args = { functionName: "createVertices" };
            const cacheMiss = () => shapes;
            
            const result = cacheHelper.cacheOp(args, cacheMiss);
            
            expect(Array.isArray(result)).toBe(true);
            expect(result.length).toBe(2);
            expect(result[0].hash).toBeDefined();
            expect(result[1].hash).toBeDefined();
            
            shape1.delete();
            shape2.delete();
            vertex1.delete();
            vertex2.delete();
            point1.delete();
            point2.delete();
        });

        it("should recalculate when cached shape is deleted", () => {
            const point1 = new occt.gp_Pnt(0, 0, 0);
            const vertex1 = new occt.BRepBuilderAPI_MakeVertex(point1);
            const shape1 = vertex1.Vertex();
            
            const args = { functionName: "createVertex" };
            let cacheMiss1CallCount = 0;
            const cacheMiss1 = () => {
                cacheMiss1CallCount++;
                return shape1;
            };
            
            cacheHelper.cacheOp(args, cacheMiss1);
            expect(cacheMiss1CallCount).toBe(1);
            
            shape1.delete();
            
            const point2 = new occt.gp_Pnt(0, 0, 0);
            const vertex2 = new occt.BRepBuilderAPI_MakeVertex(point2);
            const shape2 = vertex2.Vertex();
            let cacheMiss2CallCount = 0;
            const cacheMiss2 = () => {
                cacheMiss2CallCount++;
                return shape2;
            };
            
            const result2 = cacheHelper.cacheOp(args, cacheMiss2);
            expect(cacheMiss2CallCount).toBe(1);
            expect(result2).toBeDefined();
            
            shape2.delete();
            vertex1.delete();
            vertex2.delete();
            point1.delete();
            point2.delete();
        });
    });

    describe("cleanCacheForHash", () => {
        it("should remove specific hash from cache", () => {
            const hash = "test-hash";
            const value = { data: "test" };
            
            cacheHelper.addToCache(hash, value);
            expect(cacheHelper.checkCache(hash)).toBeDefined();
            
            cacheHelper.cleanCacheForHash(hash);
            expect(cacheHelper.checkCache(hash)).toBeNull();
        });

        it("should clean OCCT shape from cache", () => {
            const point = new occt.gp_Pnt(0, 0, 0);
            const vertex = new occt.BRepBuilderAPI_MakeVertex(point);
            const shape = vertex.Vertex();
            
            const hash = "shape-hash";
            cacheHelper.addToCache(hash, shape);
            
            cacheHelper.cleanCacheForHash(hash);
            expect(cacheHelper.checkCache(hash)).toBeNull();
            
            vertex.delete();
            point.delete();
        });

        it("should not throw error when cleaning non-existent hash", () => {
            expect(() => {
                cacheHelper.cleanCacheForHash("non-existent-hash");
            }).not.toThrow();
        });
    });

    describe("counting the answers that carry a shape", () => {
        it("should count each answer once per shape, keep counting a key after its shape is deleted, and forget every count with the whole cache", () => {
            // Arrange
            ["kept", "deleted"].forEach(hash => cacheHelper.addToCache(hash, { hash }));
            cacheHelper.answers.count(["kept", "deleted", "deleted"]);
            cacheHelper.answers.count(["kept"]);
            const counted = ["kept", "deleted", "never"].map(hash => cacheHelper.answers.of(hash));

            // Act
            cacheHelper.cleanCacheForHash("deleted");
            cacheHelper.addToCache("deleted", { hash: "deleted" });
            cacheHelper.answers.count(["deleted"]);
            const afterMakingAgain = ["kept", "deleted"].map(hash => cacheHelper.answers.of(hash));
            cacheHelper.cleanAllCache();

            // Assert
            expect([counted, afterMakingAgain, ["kept", "deleted"].map(hash => cacheHelper.answers.of(hash))]).toEqual([[2, 1, 0], [2, 2], [0, 0]]);
        });

        it("should begin a new epoch with every clean of the whole cache, and never one an earlier cache had", () => {
            // Arrange
            const other = new CacheHelper();
            const first = cacheHelper.answers.epoch;

            // Act
            cacheHelper.cleanAllCache();
            const afterCleaning = cacheHelper.answers.epoch;
            cacheHelper.cleanCacheForHash("any");
            const later = new CacheHelper();

            // Assert
            expect(new Set([first, other.answers.epoch, afterCleaning, later.answers.epoch]).size).toBe(4);
            expect(cacheHelper.answers.epoch).toBe(afterCleaning);
        });
    });

    describe("cleanAllCache", () => {
        it("should clear all cache entries", () => {
            const hash1 = "hash1";
            const hash2 = "hash2";
            
            cacheHelper.addToCache(hash1, { value: 1 });
            cacheHelper.addToCache(hash2, { value: 2 });
            
            expect(cacheHelper.checkCache(hash1)).toBeDefined();
            expect(cacheHelper.checkCache(hash2)).toBeDefined();
            
            cacheHelper.cleanAllCache();
            
            expect(cacheHelper.checkCache(hash1)).toBeNull();
            expect(cacheHelper.checkCache(hash2)).toBeNull();
        });

        it("should clean up OCCT shapes", () => {
            const point1 = new occt.gp_Pnt(0, 0, 0);
            const vertex1 = new occt.BRepBuilderAPI_MakeVertex(point1);
            const shape1 = vertex1.Vertex();
            
            const point2 = new occt.gp_Pnt(1, 1, 1);
            const vertex2 = new occt.BRepBuilderAPI_MakeVertex(point2);
            const shape2 = vertex2.Vertex();
            
            cacheHelper.addToCache("hash1", shape1);
            cacheHelper.addToCache("hash2", shape2);
            
            cacheHelper.cleanAllCache();
            
            expect(cacheHelper.checkCache("hash1")).toBeNull();
            expect(cacheHelper.checkCache("hash2")).toBeNull();
            
            vertex1.delete();
            vertex2.delete();
            point1.delete();
            point2.delete();
        });

        it("should handle mixed cache entries (OCCT and non-OCCT)", () => {
            const point1 = new occt.gp_Pnt(0, 0, 0);
            const vertex1 = new occt.BRepBuilderAPI_MakeVertex(point1);
            const shape1 = vertex1.Vertex();
            
            cacheHelper.addToCache("shape-hash", shape1);
            cacheHelper.addToCache("value-hash", { value: "test" });
            cacheHelper.addToCache("number-hash", 42);
            
            expect(cacheHelper.checkCache("shape-hash")).toBeDefined();
            expect(cacheHelper.checkCache("value-hash")).toBeDefined();
            expect(cacheHelper.checkCache("number-hash")).toBeDefined();
            
            expect(() => cacheHelper.cleanAllCache()).not.toThrow();
            
            expect(cacheHelper.checkCache("shape-hash")).toBeNull();
            expect(cacheHelper.checkCache("value-hash")).toBeNull();
            expect(cacheHelper.checkCache("number-hash")).toBeNull();
            
            vertex1.delete();
            point1.delete();
        });

        it("should handle arrays of OCCT shapes", () => {
            const point1 = new occt.gp_Pnt(0, 0, 0);
            const vertex1 = new occt.BRepBuilderAPI_MakeVertex(point1);
            const shape1 = vertex1.Vertex();
            
            const point2 = new occt.gp_Pnt(1, 1, 1);
            const vertex2 = new occt.BRepBuilderAPI_MakeVertex(point2);
            const shape2 = vertex2.Vertex();
            
            cacheHelper.addToCache("array-hash", [shape1, shape2]);
            
            expect(() => cacheHelper.cleanAllCache()).not.toThrow();
            expect(cacheHelper.checkCache("array-hash")).toBeNull();
            
            vertex1.delete();
            vertex2.delete();
            point1.delete();
            point2.delete();
        });

        it("should clean all entries from argCache not just usedHashes", () => {
            cacheHelper.argCache["manual-hash"] = { value: "manual" };
            cacheHelper.usedHashes["used-hash"] = "used-hash";
            cacheHelper.argCache["used-hash"] = { value: "used" };
            
            expect(cacheHelper.checkCache("manual-hash")).toBeDefined();
            expect(cacheHelper.checkCache("used-hash")).toBeDefined();
            
            cacheHelper.cleanAllCache();
            
            expect(cacheHelper.checkCache("manual-hash")).toBeNull();
            expect(cacheHelper.checkCache("used-hash")).toBeNull();
        });

        it("should reset used hashes", () => {
            const args = { functionName: "test" };
            const cacheMiss = () => {
                return { value: "test" };
            };
            
            cacheHelper.cacheOp(args, cacheMiss);
            cacheHelper.cleanAllCache();
            
            let cacheMiss2CallCount = 0;
            const cacheMiss2 = () => {
                cacheMiss2CallCount++;
                return { value: "test2" };
            };
            cacheHelper.cacheOp(args, cacheMiss2);
            expect(cacheMiss2CallCount).toBe(1);
        });
    });

    describe("integration tests", () => {
        it("should handle complex caching scenario with multiple shapes", () => {
            const point1 = new occt.gp_Pnt(0, 0, 0);
            const vertex1Builder = new occt.BRepBuilderAPI_MakeVertex(point1);
            const shape1 = vertex1Builder.Vertex();
            
            const point2 = new occt.gp_Pnt(1, 1, 1);
            const vertex2Builder = new occt.BRepBuilderAPI_MakeVertex(point2);
            const shape2 = vertex2Builder.Vertex();
            
            const args1 = { functionName: "createVertex", point: [0, 0, 0] };
            const args2 = { functionName: "createVertex", point: [1, 1, 1] };
            
            const result1 = cacheHelper.cacheOp(args1, () => shape1);
            const result2 = cacheHelper.cacheOp(args2, () => shape2);
            
            expect(result1.hash).toBeDefined();
            expect(result2.hash).toBeDefined();
            expect(result1.hash).not.toBe(result2.hash);
            
            const cached1 = cacheHelper.cacheOp(args1, () => { throw new Error("Should not be called"); });
            const cached2 = cacheHelper.cacheOp(args2, () => { throw new Error("Should not be called"); });
            
            expect(cached1.hash).toBe(result1.hash);
            expect(cached2.hash).toBe(result2.hash);
            
            shape1.delete();
            shape2.delete();
            vertex1Builder.delete();
            vertex2Builder.delete();
            point1.delete();
            point2.delete();
        });

        it("should record the key of every call in usedHashes and drop a key when its hash is cleaned", () => {
            // Arrange
            const keptArgs = { functionName: "shapes.face.getFaceArea", inputs: { shape: 1 } };
            cacheHelper.cacheOp(keptArgs, () => ({ result: "test" }));
            const cleaned = cacheHelper.cacheOp({ functionName: "point.create", inputs: { point: [0, 0, 0] } }, () => new occt.gp_Pnt(0, 0, 0));
            const keptHash = cacheHelper.computeHash(keptArgs);

            // Act
            cacheHelper.cleanCacheForHash(cleaned.hash);

            // Assert
            expect(cacheHelper.usedHashes).toEqual({ [keptHash]: keptHash });
        });
    });

    describe("cleaning an entry that holds a list", () => {
        const makeShape = () => {
            const point = new occt.gp_Pnt(0, 0, 0);
            const vertex = new occt.BRepBuilderAPI_MakeVertex(point);
            const shape = vertex.Vertex();
            vertex.delete();
            point.delete();
            return shape;
        };

        it("should free every shape of the list when the hash is cleaned", () => {
            // Arrange
            const shapes = [makeShape(), makeShape()];
            cacheHelper.addToCache("list-hash", shapes);

            // Act
            cacheHelper.cleanCacheForHash("list-hash");

            // Assert
            expect(cacheHelper.checkCache("list-hash")).toBeNull();
        });

        it("should free every shape of the list when the whole cache is dropped", () => {
            // Arrange
            cacheHelper.addToCache("list-hash", [makeShape(), makeShape()]);

            // Act
            cacheHelper.cleanAllCache();

            // Assert
            expect(cacheHelper.argCache).toEqual({});
        });

        it("should leave every shape of the list deleted, not only forgotten, when the hash is cleaned", () => {
            // Arrange
            const shapes = [makeShape(), makeShape()];
            cacheHelper.addToCache("list-hash", shapes);

            // Act
            cacheHelper.cleanCacheForHash("list-hash");

            // Assert
            expect(shapes.map((shape) => shape.isDeleted())).toEqual([true, true]);
        });

        it("should keep going when a member of the list has already gone", () => {
            // Arrange
            const gone = makeShape();
            const alive = makeShape();
            cacheHelper.addToCache("list-hash", [gone, alive]);
            gone.delete();

            // Act & Assert
            expect(() => cacheHelper.cleanCacheForHash("list-hash")).not.toThrow();
        });

        it("should skip an entry that holds nothing", () => {
            // Arrange
            cacheHelper.argCache["empty"] = null;

            // Act
            cacheHelper.cleanAllCache();

            // Assert
            expect(cacheHelper.argCache).toEqual({});
        });
    });

    describe("answers that carry kernel objects inside them", () => {
        const makeShape = () => {
            const point = new occt.gp_Pnt(0, 0, 0);
            const vertex = new occt.BRepBuilderAPI_MakeVertex(point);
            const shape = vertex.Vertex();
            vertex.delete();
            point.delete();
            return shape;
        };

        it("should hash the compound and every shape of an object definition", () => {
            // Arrange
            const compound = makeShape();
            const part = makeShape();
            const args = { functionName: "shapes.wire.textWiresWithData", inputs: { text: "AB" } };

            // Act
            const result = cacheHelper.cacheOp(args, () => ({
                compound,
                data: { type: "text", name: "AB" },
                shapes: [{ id: "letter-a", shape: part }],
            }));

            // Assert
            expect(result.compound.hash).toBeDefined();
            expect(result.shapes[0].shape.hash).toBeDefined();
        });

        it("should serve an object definition from the cache on the second call", () => {
            // Arrange
            const args = { functionName: "shapes.wire.textWiresWithData", inputs: { text: "AB" } };
            let calls = 0;
            const first = cacheHelper.cacheOp(args, () => {
                calls += 1;
                return { compound: makeShape(), data: { type: "text" }, shapes: [{ id: "a", shape: makeShape() }] };
            });

            // Act
            const second = cacheHelper.cacheOp(args, () => { calls += 1; return null; });

            // Assert
            expect(calls).toBe(1);
            expect(second.compound.hash).toBe(first.compound.hash);
        });

        it("should hash the handle an answer reports success with", () => {
            const document = new occt.gp_Pnt(0, 0, 0);
            const args = { functionName: "assembly.manager.loadStepToDoc", inputs: { stepData: "ISO-10303-21;" } };

            // Act
            const result = cacheHelper.cacheOp(args, () => ({ success: true, document }));

            // Assert
            expect(result.document.hash).toBeDefined();
            expect(cacheHelper.checkCache(result.document.hash)).toBeTruthy();
        });
    });

    describe("checking a cache entry that is no longer valid", () => {
        it("should drop a shape that reports itself null", () => {
            // Arrange
            const empty = new occt.TopoDS_Shape();
            cacheHelper.addToCache("null-shape", empty);

            // Act
            const result = cacheHelper.checkCache("null-shape");

            // Assert
            expect(result).toBeNull();
        });

        it("should drop a list holding a shape that reports itself null", () => {
            // Arrange
            const empty = new occt.TopoDS_Shape();
            cacheHelper.addToCache("null-list", [empty]);

            // Act
            const result = cacheHelper.checkCache("null-list");

            // Assert
            expect(result).toBeNull();
        });
    });

    describe("large and binary inputs", () => {
        const LARGE_TEXT = "x".repeat(CacheHelper.LARGE_STRING_THRESHOLD + 1);

        describe("hasLargeOrBinaryInput", () => {
            it("should see a large string among the inputs", () => {
                expect(cacheHelper.hasLargeOrBinaryInput({ inputs: { stepData: LARGE_TEXT } })).toBe(true);
            });

            it("should see bytes among the inputs", () => {
                expect(cacheHelper.hasLargeOrBinaryInput({ inputs: { stepData: new Uint8Array([1, 2]) } })).toBe(true);
            });

            it("should see a buffer among the inputs", () => {
                expect(cacheHelper.hasLargeOrBinaryInput({ inputs: { stepData: new ArrayBuffer(8) } })).toBe(true);
            });

            it("should see a blob among the inputs", () => {
                expect(cacheHelper.hasLargeOrBinaryInput({ inputs: { stepData: new Blob(["a"]) } })).toBe(true);
            });

            it("should read the arguments themselves when they carry no inputs wrapper", () => {
                expect(cacheHelper.hasLargeOrBinaryInput({ stepData: LARGE_TEXT })).toBe(true);
            });

            it("should say no for an ordinary short string", () => {
                expect(cacheHelper.hasLargeOrBinaryInput({ inputs: { fileName: "part.step" } })).toBe(false);
            });

            it("should say no for a number", () => {
                expect(cacheHelper.hasLargeOrBinaryInput({ inputs: { radius: 5 } })).toBe(false);
            });

            it("should say no for an input that is not set", () => {
                expect(cacheHelper.hasLargeOrBinaryInput({ inputs: { shape: null, other: undefined } })).toBe(false);
            });

            it("should say no for a plain object", () => {
                expect(cacheHelper.hasLargeOrBinaryInput({ inputs: { point: { x: 1 } } })).toBe(false);
            });

            it("should say no when there are no arguments at all", () => {
                expect(cacheHelper.hasLargeOrBinaryInput(null)).toBe(false);
            });

            it("should say no when the arguments are not an object", () => {
                expect(cacheHelper.hasLargeOrBinaryInput("shapes.solid.createSphere")).toBe(false);
            });
        });

        describe("toHashableArgs", () => {
            it("should replace a large string with a digest of it", () => {
                // Act
                const result = cacheHelper.toHashableArgs({ functionName: "loadStep", inputs: { stepData: LARGE_TEXT } });

                // Assert
                expect(result.inputs.stepData).toMatchObject({ length: LARGE_TEXT.length });
            });

            it("should leave ordinary arguments exactly as they are", () => {
                // Arrange
                const args = { functionName: "shapes.solid.createSphere", inputs: { radius: 5 } };

                // Act
                const result = cacheHelper.toHashableArgs(args);

                // Assert
                expect(result).toBe(args);
            });

            it("should replace a payload sitting directly in the arguments", () => {
                // Act
                const result = cacheHelper.toHashableArgs({ stepData: new Uint8Array([1, 2, 3]) });

                // Assert
                expect(result.stepData).toMatchObject({ byteLength: 3 });
            });

            it("should hand back a value that is not an object as it stands", () => {
                expect(cacheHelper.toHashableArgs("createSphere")).toBe("createSphere");
            });
        });

        describe("digestIfLargeOrBinary", () => {
            it("should digest a buffer by its content and length", () => {
                // Act
                const digest = cacheHelper.digestIfLargeOrBinary(new Uint8Array([1, 2, 3]).buffer);

                // Assert
                expect(digest).toMatchObject({ byteLength: 3 });
            });

            it("should digest bytes by their content and length", () => {
                // Act
                const digest = cacheHelper.digestIfLargeOrBinary(new Uint8Array([1, 2, 3]));

                // Assert
                expect(digest).toMatchObject({ byteLength: 3 });
            });

            it("should give two different payloads two different digests", () => {
                // Act
                const first = cacheHelper.digestIfLargeOrBinary(new Uint8Array([1, 2, 3]));
                const second = cacheHelper.digestIfLargeOrBinary(new Uint8Array([3, 2, 1]));

                // Assert
                expect(second.__binaryDigest__).not.toBe(first.__binaryDigest__);
            });

            it("should describe a blob by its size and type, which is all that can be read of it", () => {
                // Act
                const digest = cacheHelper.digestIfLargeOrBinary(new Blob(["abc"], { type: "text/plain" }));

                // Assert
                expect(digest).toEqual({ __blobDigest__: true, size: 3, type: "text/plain" });
            });

            it("should describe a file by its name as well", () => {
                // Act
                const digest = cacheHelper.digestIfLargeOrBinary(new File(["abc"], "part.step", { lastModified: 1000 }));

                // Assert
                expect(digest).toMatchObject({ __blobDigest__: true, name: "part.step", lastModified: 1000 });
            });

            it("should say nothing for a short string", () => {
                expect(cacheHelper.digestIfLargeOrBinary("part.step")).toBeUndefined();
            });

            it("should say nothing for a number", () => {
                expect(cacheHelper.digestIfLargeOrBinary(5)).toBeUndefined();
            });

            it("should say nothing for a value that is not set", () => {
                expect(cacheHelper.digestIfLargeOrBinary(null)).toBeUndefined();
            });

            it("should say nothing for a plain object", () => {
                expect(cacheHelper.digestIfLargeOrBinary({ radius: 5 })).toBeUndefined();
            });
        });

        describe("bytesToHash", () => {
            it("should hash the same bytes to the same number", () => {
                expect(cacheHelper.bytesToHash(new Uint8Array([1, 2, 3]))).toBe(cacheHelper.bytesToHash(new Uint8Array([1, 2, 3])));
            });

            it("should hash different bytes to different numbers", () => {
                expect(cacheHelper.bytesToHash(new Uint8Array([1, 2, 3]))).not.toBe(cacheHelper.bytesToHash(new Uint8Array([3, 2, 1])));
            });

            it("should hash bytes like stringToHash hashes the same ASCII text", () => {
                expect(cacheHelper.bytesToHash(new Uint8Array([]))).toBe(cacheHelper.stringToHash(""));
                expect(cacheHelper.bytesToHash(new TextEncoder().encode("abc"))).toBe(cacheHelper.stringToHash("abc"));
            });
        });
    });

    describe("arguments that mention pointers", () => {
        it("should key a property whose name starts with ptr like any other and report nothing", () => {
            // Arrange
            const reported: unknown[] = [];
            vi.spyOn(console, "error").mockImplementation((message: unknown) => { reported.push(message); });

            // Act
            const first = cacheHelper.computeHash({ functionName: "test", ptrCount: 3 });
            const second = cacheHelper.computeHash({ functionName: "test", ptrCount: 4 });

            // Assert
            expect(first).not.toBe(second);
            expect(reported).toEqual([]);
            vi.restoreAllMocks();
        });

        it("should keep text containing ptr intact in the raw form and report nothing", () => {
            // Arrange
            const reported: unknown[] = [];
            vi.spyOn(console, "error").mockImplementation((message: unknown) => { reported.push(message); });
            const args = { functionName: "test", name: "sculptress" };

            // Act
            const raw = cacheHelper.computeHash(args, true);

            // Assert
            expect(raw).toBe(JSON.stringify(args));
            expect(reported).toEqual([]);
            vi.restoreAllMocks();
        });

        it("should digest a payload sitting in a list of arguments", () => {
            // Arrange
            const large = "x".repeat(CacheHelper.LARGE_STRING_THRESHOLD + 1);

            // Act
            const result = cacheHelper.toHashableArgs([large]);

            // Assert
            expect(result[0]).toMatchObject({ length: large.length });
        });
    });

    describe("kernel shapes rehydrated into the arguments", () => {
        const isHandle = (value: unknown): value is { $$: { ptr: number } } =>
            typeof value === "object" && value !== null && "$$" in value;

        it("should key a shape by its cache hash and never by its pointer", () => {
            // Arrange
            const point = new occt.gp_Pnt(0, 0, 0);
            const first = new occt.BRepBuilderAPI_MakeVertex(point).Vertex();
            const second = new occt.BRepBuilderAPI_MakeVertex(point).Vertex();
            if (!isHandle(first) || !isHandle(second)) { throw new Error("the vertices are not embind handles"); }
            cacheHelper.addToCache(42, first);
            cacheHelper.addToCache(42, second);

            // Act
            const raw = cacheHelper.computeHash({ functionName: "test", inputs: { shape: first } }, true);

            // Assert
            expect(first.$$.ptr).not.toBe(second.$$.ptr);
            expect(raw).toBe(JSON.stringify({ functionName: "test", inputs: { shape: { hash: 42 } } }));
            expect(raw).not.toContain(String(first.$$.ptr));
            expect(cacheHelper.computeHash({ functionName: "test", inputs: { shape: second } }))
                .toBe(cacheHelper.computeHash({ functionName: "test", inputs: { shape: first } }));
        });
    });

    describe("telling an assembly document from the other kernel objects", () => {
        it("should take a document handle for a document, and for an entity that is not a shape", () => {
            // Arrange
            const document = new occt.Handle_TDocStd_Document();

            // Act
            const isDocument = cacheHelper.isDocumentHandle(document);
            const isEntity = cacheHelper.isEntityHandle(document);
            document.delete();

            // Assert
            expect(isDocument).toBe(true);
            expect(isEntity).toBe(true);
        });

        it("should not take another handle, a point, a shape or a plain object for a document", () => {
            // Arrange
            const curve = new occt.Handle_Geom_Curve();
            const attribute = new occt.Handle_TDF_Attribute();
            const point = new occt.gp_Pnt(0, 0, 0);
            const vertex = new occt.BRepBuilderAPI_MakeVertex(point);
            const shape = vertex.Vertex();
            const lookalike = { Main: (): unknown => ({}), IsNull: (): boolean => false };

            // Act
            const taken = [curve, attribute, point, shape, lookalike].map(candidate => cacheHelper.isDocumentHandle(candidate));
            [curve, attribute, point, vertex, shape].forEach(handle => handle.delete());

            // Assert
            expect(taken).toEqual([false, false, false, false, false]);
        });

        it("should find the document's label and the handle's null test together on no other class the kernel binds", () => {
            // Arrange
            const bound = Object.entries(occt as object) as [string, unknown][];
            const prototypeOf = (value: unknown): Record<string, unknown> | undefined => {
                const prototype: unknown = typeof value === "function" ? Reflect.get(value, "prototype") : undefined;
                return isRecord(prototype) ? prototype : undefined;
            };

            // Act
            const classes = bound
                .filter(([, value]) => typeof prototypeOf(value)?.["Main"] === "function" && typeof prototypeOf(value)?.["IsNull"] === "function")
                .map(([name]) => name);

            // Assert
            expect(classes).toEqual(["Handle_TDocStd_Document"]);
        });
    });

    describe("entries that are handles rather than shapes", () => {
        it("should delete a handle without trying to free a triangulation when the hash is cleaned", () => {
            // Arrange
            cacheHelper.addToCache("handle", new occt.gp_Pnt(0, 0, 0));

            // Act
            cacheHelper.cleanCacheForHash("handle");

            // Assert
            expect(cacheHelper.argCache["handle"]).toBeUndefined();
        });

        it("should delete a handle when the whole cache is dropped", () => {
            // Arrange
            cacheHelper.addToCache("handle", new occt.gp_Pnt(0, 0, 0));

            // Act
            cacheHelper.cleanAllCache();

            // Assert
            expect(cacheHelper.argCache).toEqual({});
        });

        it("should leave the handle deleted, not only forgotten, when the hash is cleaned", () => {
            // Arrange
            const handle = new occt.gp_Pnt(0, 0, 0);
            cacheHelper.addToCache("handle", handle);

            // Act
            cacheHelper.cleanCacheForHash("handle");

            // Assert
            expect(handle.isDeleted()).toBe(true);
        });

        it("should delete a list of handles when the hash is cleaned", () => {
            // Arrange
            cacheHelper.addToCache("handles", [new occt.gp_Pnt(0, 0, 0), new occt.gp_Pnt(1, 1, 1)]);

            // Act
            cacheHelper.cleanCacheForHash("handles");

            // Assert
            expect(cacheHelper.argCache["handles"]).toBeUndefined();
        });

        it("should delete a list of handles when the whole cache is dropped", () => {
            // Arrange
            cacheHelper.addToCache("handles", [new occt.gp_Pnt(0, 0, 0)]);

            // Act
            cacheHelper.cleanAllCache();

            // Assert
            expect(cacheHelper.argCache).toEqual({});
        });

        it("should leave every handle of a list deleted, not only forgotten, when the whole cache is dropped", () => {
            // Arrange
            const handles = [new occt.gp_Pnt(0, 0, 0), new occt.gp_Pnt(1, 1, 1)];
            cacheHelper.addToCache("handles", handles);

            // Act
            cacheHelper.cleanAllCache();

            // Assert
            expect(handles.map((handle) => handle.isDeleted())).toEqual([true, true]);
        });

        it("should hand back the same plain value on the second call rather than running it again", () => {
            // Arrange
            const args = { functionName: "shapes.face.getFaceArea", inputs: { shape: 1 } };
            let calls = 0;
            cacheHelper.cacheOp(args, () => { calls += 1; return 12.5; });

            // Act
            const second = cacheHelper.cacheOp(args, () => { calls += 1; return 0; });

            // Assert
            expect(second).toBe(12.5);
            expect(calls).toBe(1);
        });

        it("should leave a handle nested in an answer unhashed, having nothing to draw with it", () => {
            // Arrange
            const args = { functionName: "svg.loadSVG", inputs: { svg: "<svg/>" } };

            // Act
            const result = cacheHelper.cacheOp(args, () => ({ handles: [new occt.gp_Pnt(0, 0, 0)] }));

            // Assert
            expect(result.handles[0].hash).toBeUndefined();
        });

        it("should digest a payload nested anywhere in the inputs, so different bytes give different keys", () => {
            // Arrange
            const of = (bytes: number[]) => ({ functionName: "design.build", inputs: { document: { schemaVersion: 1 }, assets: { file: new Uint8Array(bytes).buffer } } });

            // Act
            const hashable = cacheHelper.toHashableArgs(of([1, 2, 3]));

            // Assert
            expect(hashable.inputs.assets.file).toMatchObject({ byteLength: 3 });
            expect(cacheHelper.computeHash(of([1, 2, 3]))).not.toBe(cacheHelper.computeHash(of([1, 2, 4])));
            expect(cacheHelper.computeHash(of([1, 2, 3]))).toBe(cacheHelper.computeHash(of([1, 2, 3])));
        });

        it("should digest a large typed array nested in the inputs rather than writing it out byte by byte", () => {
            // Arrange
            const bytes = new Uint8Array(8 * 1024 * 1024).fill(200);
            const args = { functionName: "design.build", inputs: { assets: { file: bytes } } };

            // Act
            const raw = cacheHelper.computeHash(args, true) as string;

            // Assert
            expect(raw.length).toBeLessThan(500);
            expect(raw).toContain(String(bytes.byteLength));
        });

        it("should leave a kernel handle nested in the inputs as it is", () => {
            // Arrange
            const handle = { $$: {}, hash: 7 };
            const args = { functionName: "test", inputs: { nested: { shape: handle } } };

            // Act
            const hashable = cacheHelper.toHashableArgs(args);

            // Assert
            expect(hashable).toBe(args);
        });

        it("should digest every payload the arguments carry, not only the first", () => {
            // Arrange
            const large = "x".repeat(CacheHelper.LARGE_STRING_THRESHOLD + 1);

            // Act
            const result = cacheHelper.toHashableArgs({ inputs: { first: large, second: new Uint8Array([1, 2]) } });

            // Assert
            expect(result.inputs.first).toMatchObject({ length: large.length });
            expect(result.inputs.second).toMatchObject({ byteLength: 2 });
        });
    });

    describe("an answer that is a list of kernel objects", () => {
        const handleOf = (): { $$: object; IsNull: () => boolean; delete: () => void } => ({ $$: {}, IsNull: (): boolean => false, delete: vi.fn() });
        const args = { functionName: "shapes.shape.splitIntoPieces", inputs: { shape: { type: "occ-shape", hash: 1 } } };

        it("should run the kernel once for two identical calls and answer both with the same objects under the same hashes", () => {
            // Arrange
            const pieces = [handleOf(), handleOf()];
            const split = vi.fn(() => pieces);
            const first = cacheHelper.cacheOp(args, split);

            // Act
            const second = cacheHelper.cacheOp(args, split);

            // Assert
            expect(split).toHaveBeenCalledTimes(1);
            expect(second[0]).toBe(pieces[0]);
            expect(second.map((piece: { hash: number }) => piece.hash)).toEqual(first.map((piece: { hash: number }) => piece.hash));
        });

        it("should compute the list again once one of its objects has been deleted, and free the ones it replaces", () => {
            // Arrange
            const old = [handleOf(), handleOf()];
            const first = cacheHelper.cacheOp(args, () => old);
            cacheHelper.cleanCacheForHash(String(first[0].hash));
            const fresh = [handleOf(), handleOf()];
            const split = vi.fn(() => fresh);

            // Act
            const second = cacheHelper.cacheOp(args, split);

            // Assert
            expect(split).toHaveBeenCalledTimes(1);
            expect(second).toBe(fresh);
            expect(old[1]!.delete).toHaveBeenCalledTimes(1);
            expect(cacheHelper.checkCache(second[1].hash)).toBe(fresh[1]);
            expect(fresh[1]!.delete).not.toHaveBeenCalled();
        });

        it("should free the shapes it replaces by deleting their handles, stripping nothing from what they share", () => {
            // Arrange
            const makeShape = () => {
                const point = new occt.gp_Pnt(0, 0, 0);
                const vertex = new occt.BRepBuilderAPI_MakeVertex(point);
                const shape = vertex.Vertex();
                vertex.delete();
                point.delete();
                return shape;
            };
            const old = [makeShape(), makeShape()];
            const first = cacheHelper.cacheOp(args, () => old);
            cacheHelper.cleanCacheForHash(String(first[0].hash));
            const clean = vi.spyOn(occt, "BRepTools_Clean_Force");
            const cleanGeometry = vi.spyOn(occt, "BRepTools_CleanGeometry");

            // Act
            cacheHelper.cacheOp(args, () => [makeShape(), makeShape()]);

            // Assert
            expect(clean).not.toHaveBeenCalled();
            expect(cleanGeometry).not.toHaveBeenCalled();
            expect(() => old[1]!.IsNull()).toThrow();
            clean.mockRestore();
            cleanGeometry.mockRestore();
        });

        it("should not free an object the list computed again hands back", () => {
            // Arrange
            const kept = handleOf();
            const first = cacheHelper.cacheOp(args, () => [handleOf(), kept]);
            cacheHelper.cleanCacheForHash(String(first[0].hash));

            // Act
            const second = cacheHelper.cacheOp(args, () => [kept, handleOf()]);

            // Assert
            expect(kept.delete).not.toHaveBeenCalled();
            expect(cacheHelper.checkCache(second[0].hash)).toBe(kept);
        });

        it("should key every object of the answer from the call's own key, without writing the arguments out again", () => {
            // Arrange
            const computeHash = vi.spyOn(cacheHelper, "computeHash");

            // Act
            const pieces = cacheHelper.cacheOp(args, () => [handleOf(), handleOf(), handleOf()]);

            // Assert
            expect(computeHash).toHaveBeenCalledTimes(1);
            expect(new Set(pieces.map((piece: { hash: number }) => piece.hash)).size).toBe(3);
        });

        it("should key the compound and every shape of an object definition from the call's own key", () => {
            // Arrange
            const computeHash = vi.spyOn(cacheHelper, "computeHash");

            // Act
            const definition = cacheHelper.cacheOp(args, () => ({ compound: handleOf(), data: { name: "parts" }, shapes: [{ id: "a", shape: handleOf() }, { id: "b", shape: handleOf() }] }));

            // Assert
            expect(computeHash).toHaveBeenCalledTimes(1);
            expect(new Set([definition.compound.hash, ...definition.shapes.map((entry: { shape: { hash: number } }) => entry.shape.hash)]).size).toBe(3);
        });

        it("should key the document an answer carries from the call's own key", () => {
            // Arrange
            const computeHash = vi.spyOn(cacheHelper, "computeHash");

            // Act
            const loaded = cacheHelper.cacheOp(args, () => ({ success: true, document: handleOf() }));

            // Assert
            expect(computeHash).toHaveBeenCalledTimes(1);
            expect(cacheHelper.checkCache(loaded.document.hash)).toBe(loaded.document);
        });

        it("should serve an answer holding shapes in a structure again while every one of them is alive", () => {
            // Arrange
            const shapeOf = () => ({ $$: {}, ShapeType: (): number => 7, IsNull: (): boolean => false, delete: vi.fn() });
            const build = vi.fn(() => ({ parts: [{ id: "a", shape: shapeOf() }], report: ["ok"] }));
            const first = cacheHelper.cacheOp(args, build);

            // Act
            const second = cacheHelper.cacheOp(args, build);

            // Assert
            expect(build).toHaveBeenCalledTimes(1);
            expect(second).toBe(first);
        });

        it("should serve an answer holding bytes and a shape again without walking the bytes", () => {
            // Arrange
            const shapeOf = () => ({ $$: {}, ShapeType: (): number => 7, IsNull: (): boolean => false, delete: vi.fn() });
            const bytes = new Uint8Array(4 * 1024 * 1024);
            const save = vi.fn(() => ({ bytes, buffer: bytes.buffer, shape: shapeOf() }));
            const first = cacheHelper.cacheOp(args, save);

            // Act
            const second = cacheHelper.cacheOp(args, save);

            // Assert
            expect(save).toHaveBeenCalledTimes(1);
            expect(second).toBe(first);
        });

        it("should key the shape of an answer it caches for the first time without walking into its bytes, buffers or views", () => {
            // Arrange
            const shape = { $$: {}, ShapeType: (): number => 7, IsNull: (): boolean => false, delete: vi.fn() };
            const bytes = new Uint8Array(4096);
            const answer = { bytes, floats: new Float32Array(16), buffer: bytes.buffer, view: new DataView(bytes.buffer), shape };
            const walk = vi.spyOn(cacheHelper, "hashNestedShapes");

            // Act
            cacheHelper.cacheOp(args, () => answer);

            // Assert
            expect(walk).toHaveBeenCalledTimes(6);
            expect(cacheHelper.checkCache((shape as { hash?: number }).hash!)).toBe(shape);
        });

        it("should give each shape of an answer its own hash when a key holds a dot or brackets that spell the path of another", () => {
            // Arrange
            const shapeOf = (): { $$: object; ShapeType: () => number; IsNull: () => boolean; delete: () => void; hash?: number } => ({ $$: {}, ShapeType: (): number => 7, IsNull: (): boolean => false, delete: vi.fn() });
            const [plate, post, pin, lug] = [shapeOf(), shapeOf(), shapeOf(), shapeOf()];
            const answer = { pending: [{ inputs: { "a.b": plate, a: { b: post }, c: { "[0]": pin, "": [lug] } } }] };

            // Act
            cacheHelper.cacheOp(args, () => answer);

            // Assert
            expect(new Set([plate, post, pin, lug].map(shape => shape.hash)).size).toBe(4);
            expect([plate, post, pin, lug].map(shape => cacheHelper.checkCache(shape.hash!))).toEqual([plate, post, pin, lug]);
            expect([plate, pin].map(shape => vi.mocked(shape.delete).mock.calls.length)).toEqual([0, 0]);
        });

        it("should compute an answer again once a shape nested in it has been deleted, and free the nested shapes it replaces", () => {
            // Arrange
            const shapeOf = (): { $$: object; ShapeType: () => number; IsNull: () => boolean; delete: () => void; hash?: number } => ({ $$: {}, ShapeType: (): number => 7, IsNull: (): boolean => false, delete: vi.fn() });
            const old = { parts: [{ id: "a", shape: shapeOf() }, { id: "b", shape: shapeOf() }] };
            cacheHelper.cacheOp(args, () => old);
            cacheHelper.cleanCacheForHash(String(old.parts[0]!.shape.hash));
            const fresh = { parts: [{ id: "a", shape: shapeOf() }, { id: "b", shape: shapeOf() }] };
            const build = vi.fn(() => fresh);

            // Act
            const second = cacheHelper.cacheOp(args, build);

            // Assert
            expect(build).toHaveBeenCalledTimes(1);
            expect(second).toBe(fresh);
            expect(old.parts[1]!.shape.delete).toHaveBeenCalledTimes(1);
            expect(fresh.parts[1]!.shape.delete).not.toHaveBeenCalled();
            expect(cacheHelper.checkCache(fresh.parts[1]!.shape.hash!)).toBe(fresh.parts[1]!.shape);
        });

        it("should key the shapes nested in an answer from the call's own key", () => {
            // Arrange
            const computeHash = vi.spyOn(cacheHelper, "computeHash");
            const shapeOf = () => ({ $$: {}, ShapeType: (): number => 7, IsNull: (): boolean => false, delete: vi.fn() });

            // Act
            const imported = cacheHelper.cacheOp(args, () => ({ shapes: [{ shape: shapeOf() }, { shape: shapeOf() }], warnings: [] }));

            // Assert
            expect(computeHash).toHaveBeenCalledTimes(1);
            expect(imported.shapes[0].shape.hash).not.toBe(imported.shapes[1].shape.hash);
            expect(cacheHelper.checkCache(imported.shapes[1].shape.hash)).toBe(imported.shapes[1].shape);
        });
    });
});
