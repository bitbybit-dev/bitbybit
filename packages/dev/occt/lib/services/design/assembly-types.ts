import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import type { Connectors, StandingJoint } from "./joint-placement-types";
import type { DesignLibrary } from "./library";
import type { DesignRunContext } from "./state";
import type { DesignValues } from "./values";

export type Built = Models.OCCT.DesignBuildResult<TopoDS_Shape>;

export type Part = Models.OCCT.DesignBuiltPart<TopoDS_Shape>;

export type BuildLibrary = DesignLibrary<Models.OCCT.DesignDocument>;

export interface Gathered {
    context: DesignRunContext;
    library: BuildLibrary;
    builds: Map<string, Built>;
    waiting: Map<string, ReadonlySet<string>>;
    parts: Map<string, Part>;
    components: Models.OCCT.DesignBuiltComponent[];
    products: Map<string, Record<string, string | number | boolean>>;
    joints: StandingJoint[];
    report: Models.OCCT.DesignFeatureReport[];
    issues: Models.OCCT.DesignIssue[];
}

export interface Published {
    connectors: Connectors;
    waiting: ReadonlySet<string>;
}

export interface BuiltPart {
    part: Part;
    cached: boolean;
    messages: string[];
}

export interface Level {
    document: Models.OCCT.DesignAssemblyDocument;
    parameters: DesignValues;
    prefix: string;
    parent?: string;
    at: string;
}
