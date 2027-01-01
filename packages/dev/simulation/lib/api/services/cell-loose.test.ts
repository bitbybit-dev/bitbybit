import { InputError } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { frameAt } from "../../__test__/mechanisms";
import { refusal } from "../../__test__/refusal";
import { OWN_FRAME } from "../../mechanisms/mechanisms.constants";
import * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Mechanism = Inputs.Simulation.Mechanism;
type Joint = Inputs.Simulation.MechanismJoint;

const { cells, mechanisms, robots } = new SimulationService();
const { free, fastened } = Inputs.Simulation.jointTypeEnum;

const hinge = (name: string, child: string, parent?: string): Joint => mechanisms.joint({ name, child, frame: frameAt([0, 0, 0]), ...(parent === undefined ? {} : { parent }) });

const flying = (child: string): Joint => mechanisms.joint({ name: `${child} flies`, type: free, child, frame: frameAt([0, 0, 0]) });

const slabs = (...names: string[]): Mechanism => ({ joints: [], links: names.map(name => ({ name })), connectors: names.map(name => mechanisms.connector({ name: `top of ${name}`, link: name, frame: frameAt([0, 0, 0]) })) });

const loosened = (mechanism: Mechanism): Mechanism => cells.object({ name: "object", mechanism, loose: true }).mechanism;

describe("an object that physics may move", () => {
    it("should get a free joint on the link that carries the others, and keep its own joints", () => {
        // Arrange
        const lid = hinge("lid hinge", "lid", "box");

        // Act
        const { joints } = loosened({ joints: [lid], links: [{ name: "box" }] });

        // Assert
        expect(joints).toStrictEqual([{ name: "loose", type: "free", child: "box", frame: OWN_FRAME }, lid]);
    });

    it("should find a name for that joint which none of its own joints has", () => {
        // Arrange
        const joints = [hinge("loose", "lid", "box"), hinge("loose 2", "handle", "lid")];

        // Act
        const names = loosened({ joints, links: [{ name: "box" }] }).joints.map(({ name }) => name);

        // Assert
        expect(names).toStrictEqual(["loose 3", "loose", "loose 2"]);
    });

    it.each<[string, Mechanism]>([["a humanoid", robots.humanoid({})], ["a drone with a propeller", { joints: [flying("drone"), hinge("shaft", "propeller", "drone")] }]])("should stay as it is when it moves freely already: %s", (_, mechanism) => {
        // Act
        const loose = loosened(mechanism);

        // Assert
        expect(loose).toStrictEqual(mechanism);
    });

    it.each<[string, Mechanism, string]>([
        ["one joint holds to the ground", { joints: [hinge("pin", "arm")] }, "`loose` does not suit this mechanism: `pin` holds it to the ground. Name the link it stands on as the `parent` there."],
        ["several joints hold to the ground", { joints: [hinge("left", "one"), { ...hinge("right", "two"), type: fastened }] }, "`loose` does not suit this mechanism: `left` and `right` hold it to the ground. Name the link it stands on as the `parent` there."],
        ["a joint holds to the ground beside a link that flies", { joints: [flying("drone"), hinge("mast", "flag")] }, "`loose` does not suit this mechanism: `mast` holds it to the ground. Name the link it stands on as the `parent` there."],
        ["has links that are not joined", slabs("left", "right"), "`loose` needs one link that carries the others, and `left` and `right` are not joined."],
        ["has no link", { joints: [] }, "`loose` needs one link that carries the others, and the mechanism has no link."],
    ])("should be refused when it is a mechanism that %s", (_, mechanism, message) => {
        // Act
        const refused = refusal(() => loosened(mechanism));

        // Assert
        expect(refused).toStrictEqual(new InputError(message, "loose"));
    });
});
