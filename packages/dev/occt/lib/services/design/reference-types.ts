import type * as Models from "../../api/models";

export interface ReferencePick<T extends object> {
    readonly reference: T;
    readonly path: string;
}

export type EdgePick = ReferencePick<Models.OCCT.DesignEdgeReference>;
