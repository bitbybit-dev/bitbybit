type ChainOf<T> = (joint: T) => string | undefined;

function chainUnder<T>(component: string | undefined, movedBy: ReadonlyMap<string, T>, targetOf: ChainOf<T>): ReadonlySet<T> {
    const chain = new Set<T>();
    let joint = component === undefined ? undefined : movedBy.get(component);
    while (joint !== undefined && !chain.has(joint)) {
        chain.add(joint);
        const target = targetOf(joint);
        joint = target === undefined ? undefined : movedBy.get(target);
    }
    return chain;
}

export function jointsBetween<T>(first: string | undefined, second: string | undefined, movedBy: ReadonlyMap<string, T>, targetOf: ChainOf<T>): ReadonlySet<T> {
    const [own, theirs] = [chainUnder(first, movedBy, targetOf), chainUnder(second, movedBy, targetOf)];
    return new Set([...[...own].filter(joint => !theirs.has(joint)), ...[...theirs].filter(joint => !own.has(joint))]);
}

export function linkedWith<T>(joints: Iterable<T>, loops: readonly ReadonlySet<T>[]): ReadonlySet<T> {
    const linked = new Set(joints);
    let known = 0;
    while (known < linked.size) {
        known = linked.size;
        loops.filter(loop => [...loop].some(joint => linked.has(joint))).forEach(loop => {
            loop.forEach(joint => linked.add(joint));
        });
    }
    return linked;
}
