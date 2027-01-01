import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { BaseBitByBit } from "@bitbybit-dev/base";
import { checkWithinLimits, checkWithinSwing } from "./joint-limits";
import type { Connectors, JointEnds, PlacedConnector, Placement, Placing } from "./joint-placement-types";
import { JOINT_TAKES, RANGED_VALUES } from "./joint-values";
import type { JointStand, JointValueName, JointValues } from "./joint-values-types";
import { designFrameOf, frameMatrix, jointMatrix, movedFrame } from "./placement";
import type { Matrix } from "./placement";
import { DesignProblem, pointer } from "./problems";
import type { DesignValues } from "./values";
import { numberOf } from "./values";

export function replicaPlacing(component: Models.OCCT.DesignComponent, replicate: Models.OCCT.DesignReplicate, index: number, id: string, connector: string): Placing {
    const { flip, angle, offset } = replicate;
    const joint: Models.OCCT.DesignJoint = {
        id, type: "fastened", component: component.id, connector: replicate.connector, to: { component: replicate.to.component, connector },
        ...(flip === undefined ? {} : { flip }), ...(angle === undefined ? {} : { angle }), ...(offset === undefined ? {} : { offset }),
    };
    return { joint, path: pointer("/components", index, "replicate"), isReplica: true };
}

const placings = (document: Models.OCCT.DesignAssemblyDocument): Placing[] => (document.joints ?? []).map((joint, index) => ({ joint, path: pointer("/joints", index) }));

export function jointsByComponent(document: Models.OCCT.DesignAssemblyDocument): Map<string, Placing> {
    const replicated = document.components.flatMap((component, index): [string, Placing][] => component.replicate === undefined ? [] : [[component.id, replicaPlacing(component, component.replicate, index, component.id, component.replicate.to.connector)]]);
    return new Map([...placings(document).filter(({ joint }) => joint.closesLoop !== true).map((placing): [string, Placing] => [placing.joint.component, placing]), ...replicated]);
}

export function closingJoints(document: Models.OCCT.DesignAssemblyDocument): Placing[] {
    return placings(document).filter(({ joint }) => joint.closesLoop === true);
}

export function placementOrder(components: readonly Models.OCCT.DesignComponent[], moving: ReadonlyMap<string, Placing>): number[] {
    const order: number[] = [];
    const seen = new Set<string>();
    const indexOf = new Map(components.map((component, index) => [component.id, index]));
    components.forEach((_, start) => {
        const chain: number[] = [];
        let index: number | undefined = start;
        while (index !== undefined && !seen.has(components[index]!.id)) {
            const component: Models.OCCT.DesignComponent = components[index]!;
            seen.add(component.id);
            chain.push(index);
            const to = moving.get(component.id)?.joint.to;
            index = to !== undefined && "component" in to ? indexOf.get(to.component) : undefined;
        }
        order.push(...chain.reverse());
    });
    return order;
}

export function targetOf({ joint, path }: Placing, placed: ReadonlyMap<string, Connectors>, parameters: DesignValues, base: BaseBitByBit): Omit<JointEnds, "connectorOn"> {
    if ("frame" in joint.to) {
        return { target: designFrameOf(joint.to.frame, parameters, pointer(path, "to", "frame"), base) };
    }
    const other = placed.get(joint.to.component);
    if (other === undefined) {
        throw new DesignProblem(pointer(path, "to", "component"), `the component "${joint.to.component}" was not placed, so nothing can be joined to it`);
    }
    const found = other.get(joint.to.connector);
    if (found === undefined) {
        throw new DesignProblem(pointer(path, "to", "connector"), `the connector "${joint.to.connector}" of "${joint.to.component}" was not placed in this build`);
    }
    return { target: found.frame, targetOn: found.on };
}

function limitsOf({ joint, path }: Placing, values: JointValues, parameters: DesignValues, base: BaseBitByBit): JointStand {
    const limits: Models.OCCT.DesignBuiltJointLimits = {};
    const held = { ...values };
    for (const key of RANGED_VALUES) {
        const written = joint.limits?.[key];
        const value = values[key];
        if (written === undefined || value === undefined) {
            continue;
        }
        const least = numberOf(written[0], parameters, pointer(path, "limits", key, 0));
        const most = numberOf(written[1], parameters, pointer(path, "limits", key, 1));
        checkWithinLimits(value, least, most, pointer(path, "limits", key), pointer(path, key));
        const range: [number, number] = [Math.min(least, most), most];
        held[key] = base.math.clamp({ number: value, min: range[0], max: range[1] });
        limits[key] = range;
    }
    if (joint.limits?.swing !== undefined) {
        const swing = numberOf(joint.limits.swing, parameters, pointer(path, "limits", "swing"));
        checkWithinSwing(base.vector.length({ vector: [values.turnX ?? 0, values.turnY ?? 0, values.turnZ ?? 0] }), swing, pointer(path, "limits", "swing"), path);
        limits.swing = swing;
    }
    return { values: held, limits };
}

export function jointStandOf(placing: Placing, parameters: DesignValues, base: BaseBitByBit): JointStand {
    const { joint, path } = placing;
    const written = JOINT_TAKES[joint.type].map((name): [JointValueName, number] => [name, joint[name] === undefined ? 0 : numberOf(joint[name], parameters, pointer(path, name))]);
    return limitsOf(placing, { angle: 0, offset: 0, ...Object.fromEntries(written) }, parameters, base);
}

export function heldConnector({ joint, path }: Placing, own: Connectors): PlacedConnector {
    const connector = own.get(joint.connector);
    if (connector === undefined) {
        throw new DesignProblem(pointer(path, "connector"), `the connector "${joint.connector}" was not placed in this build`);
    }
    return connector;
}

export function placementOf(component: Models.OCCT.DesignComponent, own: Connectors, placing: Placing | undefined, target: Inputs.Base.Frame | undefined, parameters: DesignValues, path: string, base: BaseBitByBit): Placement {
    if (component.at !== undefined) {
        return { matrix: frameMatrix(designFrameOf(component.at, parameters, pointer(path, "at"), base), base) };
    }
    if (placing === undefined || target === undefined) {
        return { matrix: base.transforms.identity() };
    }
    const connector = heldConnector(placing, own);
    const stand = jointStandOf(placing, parameters, base);
    return { matrix: jointMatrix(connector.frame, target, placing.joint.flip === true, stand.values, base), stand };
}

export function moved(matrix: Matrix, connectors: Connectors, base: BaseBitByBit): Connectors {
    return new Map([...connectors].map(([id, { frame, on }]) => [id, { frame: movedFrame(matrix, frame, base), on }]));
}
