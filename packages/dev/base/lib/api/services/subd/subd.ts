import { SubdCreate } from "./create";
import { SubdEdit } from "./edit";
import { SubdInspect } from "./inspect";
import { SubdLimit } from "./limit";
import { SubdSelect } from "./select";

/**
 * Subdivision surfaces as plain data, with no CAD kernel needed: `create` makes cages of points and
 * faces, `inspect` reads what they are made of, `select` chooses faces, points and edges, `edit`
 * changes cages into new ones, and `limit` finds the smooth surface a cage stands for, the way
 * Catmull-Clark subdivision rounds it, with creases kept sharp and corners held.
 * Experimental: the methods and the shape of the data may still change.
 * @beta
 */
export class Subd {
    public readonly create: SubdCreate;
    public readonly inspect: SubdInspect;
    public readonly select: SubdSelect;
    public readonly edit: SubdEdit;
    public readonly limit: SubdLimit;

    constructor() {
        this.create = new SubdCreate();
        this.inspect = new SubdInspect();
        this.select = new SubdSelect();
        this.edit = new SubdEdit();
        this.limit = new SubdLimit();
    }
}
