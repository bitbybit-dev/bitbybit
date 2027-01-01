import type { EntityWriter } from "../../build/entity-writer";
import type { IfcTransaction } from "../../model/transaction";

/**
 * Inputs that name the model they are for.
 */
export type InModel = {
    readonly model: unknown;
};

export type ModelChange = (tx: IfcTransaction, writer: EntityWriter) => void;
