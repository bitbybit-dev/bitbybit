import { describe, it, expect } from "vitest";
import * as kernelCalls from "./index";
import { callByPath } from "./call-by-path";
import { withDefaults } from "./with-defaults";

describe("kernel-calls barrel", () => {
    it("should export every function, class and table of the kernel-calls modules", () => {
        // Act
        const exported = Object.keys(kernelCalls).sort();

        // Assert
        expect(exported).toEqual([
            "AnswerCounts",
            "AnsweredObjects",
            "CURRENT_CONVENTIONS",
            "InputError",
            "KernelCallError",
            "KernelOperationError",
            "SettingsRelay",
            "atLeastOne",
            "callByPath",
            "checkStructure",
            "checkedSettings",
            "checkedUpAxis",
            "constraintKinds",
            "counted",
            "custom",
            "declareLengths",
            "defineRules",
            "describeKernelFailure",
            "distinct",
            "englishList",
            "fillFailureMessage",
            "hashOfBytes",
            "hashOfText",
            "isFiniteNumber",
            "isPromise",
            "isRecord",
            "isRegisteredOperation",
            "lengthsLeftOut",
            "lengthsOf",
            "lessThan",
            "messageOf",
            "notZeroVector",
            "plural",
            "prepareKernelCall",
            "referencesIn",
            "rehydrateReferences",
            "reportInputIssues",
            "reportKernelSteps",
            "reportUncaught",
            "resolveDto",
            "resolveInputs",
            "ruleBook",
            "sameLength",
            "setInputIssueSink",
            "setKernelStepSink",
            "settingsCacheKey",
            "settingsOfConventions",
            "sizesInUnit",
            "unknownProperties",
            "validateInputs",
            "when",
            "withDefaults",
        ]);
    });

    it("should export the modules' own bindings rather than copies", () => {
        expect([kernelCalls.callByPath, kernelCalls.withDefaults]).toEqual([callByPath, withDefaults]);
    });
});
