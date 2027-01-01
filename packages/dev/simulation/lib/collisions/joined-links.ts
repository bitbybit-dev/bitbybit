import type { Simulation } from "../api/inputs/simulation-inputs";
import { nameIn } from "../cells/cell-pose";
import { NAME_END } from "../cells/cells.constants";
import type { JoinedLinks, Passing, Stand } from "./collision-types";
import { GROUND_NODE } from "./collisions.constants";

type Pose = Simulation.MechanismPose;
type Links = ReadonlySet<string>;
type Place = Pick<Simulation.CellObjectPose, "on" | "place" | "by">;

export const isCellPose = (pose: Pose): pose is Simulation.CellPose => "objects" in pose;

export const objectOf = (name: string): string => name.split(NAME_END, 1)[0]!;

class Groups {
    private readonly leaders = new Map<string, string>();

    leaderOf(name: string): string {
        let leader = name;
        for (let next = this.leaders.get(leader); next !== undefined; next = this.leaders.get(leader)) {
            leader = next;
        }
        return leader;
    }

    join(first: string, second: string): void {
        const [one, other] = [this.leaderOf(first), this.leaderOf(second)];
        if (one !== other) {
            this.leaders.set(one, other);
        }
    }
}

const pairOf = (first: string, second: string): string => JSON.stringify(first < second ? [first, second] : [second, first]);

const groundsOf = (pose: Pose): ReadonlyMap<string, string> => new Map(isCellPose(pose)
    ? pose.objects.map(({ name, on }): [string, string] => [name, on === undefined ? GROUND_NODE : nameIn(name, GROUND_NODE)])
    : []);

const carriedBy = (pose: Pose, link: string): string[] => {
    const carried = [link];
    for (const carrier of carried) {
        carried.push(...pose.joints.filter(({ parent, child }) => parent === carrier && !carried.includes(child)).map(({ child }) => child));
    }
    return carried;
};

const standsIn = ({ connectors }: Pose, hands: readonly Links[]): ((name: string, place: Place) => Stand | undefined) => {
    const connectorOf = new Map(connectors.map(connector => [connector.name, connector]));
    return (name, { on, place, by }) => {
        const own = by === undefined ? undefined : connectorOf.get(nameIn(name, by));
        const at = on === undefined || place === undefined ? undefined : connectorOf.get(nameIn(on, place));
        return own === undefined || at === undefined ? undefined : { own: own.link, holder: at.link, isFork: at.sideways === true, hands: hands.filter(hand => hand.has(at.link)) };
    };
};

const bodyNearest = ({ links, joints }: Pose): ((link: string) => string) => {
    const bodied = new Set(links.filter(({ shape, addOns = [] }) => shape !== undefined || addOns.some(({ piece }) => piece === true)).map(({ link }) => link));
    const fastened = joints.flatMap(({ type, parent, child }) => (type === "fastened" && parent !== undefined ? [{ parent, child }] : []));
    const beside = new Map<string, string[]>();
    const add = (link: string, next: string): void => {
        const known = beside.get(link) ?? [];
        known.push(next);
        beside.set(link, known);
    };
    fastened.forEach(({ parent, child }) => { add(child, parent); });
    fastened.forEach(({ parent, child }) => { add(parent, child); });
    return link => {
        const reached = new Set([link]);
        for (const near of reached) {
            if (bodied.has(near)) {
                return near;
            }
            beside.get(near)?.forEach(next => reached.add(next));
        }
        return link;
    };
};

const spinners = ({ joints }: Pose, groups: Groups, bodyAt: (link: string) => string): ReadonlyMap<string, string> => {
    const moving = joints.filter(({ type }) => type !== "fastened").map(({ parent, child, passive }) => ({ parent, passive, from: parent === undefined ? undefined : groups.leaderOf(parent), to: groups.leaderOf(child) }));
    return new Map(moving.flatMap(({ parent, passive, to }): [string, string][] => {
        const isFree = moving.filter(joint => joint.from === to || joint.to === to).length === 1;
        return passive === true && parent !== undefined && isFree ? [[to, bodyAt(parent)]] : [];
    }));
};

export const joinedLinks = (pose: Pose): JoinedLinks => {
    const groups = new Groups();
    const joined = new Set<string>();
    const hands: Links[] = pose.connectors.filter(({ fingers }) => fingers !== undefined).map(({ link }) => new Set(carriedBy(pose, link)));
    const grounds = groundsOf(pose);
    const groundOf = (link: string): string => grounds.get(objectOf(link)) ?? GROUND_NODE;
    const carried = new Set(pose.joints.map(({ child }) => child));
    pose.links.filter(({ link }) => !carried.has(link)).forEach(({ link }) => { groups.join(link, groundOf(link)); });
    const bodyAt = bodyNearest(pose);
    pose.joints.forEach(({ type, parent, child }) => {
        joined.add(pairOf(parent === undefined ? groundOf(child) : bodyAt(parent), bodyAt(child)));
        if (type === "fastened") {
            groups.join(parent ?? groundOf(child), child);
        }
    });
    const held = new Map<string, readonly Links[]>();
    const ways: Passing[] = [];
    const standOf = standsIn(pose, hands);
    (isCellPose(pose) ? pose.objects : []).forEach(({ name, passing = {}, ...at }) => {
        const [stand, other] = [standOf(name, at), standOf(name, passing)];
        if (stand !== undefined) {
            groups.join(stand.own, stand.holder);
            held.set(stand.own, stand.hands);
        }
        if (other !== undefined) {
            ways.push(other);
        }
        if (stand !== undefined && other !== undefined && (stand.isFork || other.isFork)) {
            ways.push({ own: stand.holder, holder: other.holder, hands: [] });
        }
    });
    const spinning = spinners(pose, groups, bodyAt);
    const isOnePiece = (first: string, second: string): boolean => first === second || (objectOf(first) === objectOf(second) && groups.leaderOf(first) === groups.leaderOf(second));
    const holdingHands = (link: string): readonly Links[] => [...held].filter(([own]) => isOnePiece(own, link)).flatMap(([, by]) => by);
    const isPassing = (first: string, second: string): boolean => ways.some(({ own, holder, hands: by }) => isOnePiece(own, first) && (isOnePiece(holder, second) || by.some(hand => hand.has(second))));
    const isOneHand = (first: string, second: string): boolean =>
        hands.some(hand => hand.has(first) && hand.has(second)) || holdingHands(first).some(hand => hand.has(second)) || holdingHands(second).some(hand => hand.has(first));
    return {
        isJoined: (first, second) => joined.has(pairOf(first, second)) || isPassing(first, second) || isPassing(second, first) || spinning.get(groups.leaderOf(first)) === second || spinning.get(groups.leaderOf(second)) === first,
        isTogether: (first, second) => groups.leaderOf(first) === groups.leaderOf(second) || isOneHand(first, second),
        isGrounded: link => groups.leaderOf(link) === groups.leaderOf(GROUND_NODE),
    };
};
