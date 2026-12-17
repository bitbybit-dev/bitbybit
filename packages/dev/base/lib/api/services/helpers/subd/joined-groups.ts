export const separateRoots = (count: number): Int32Array => Int32Array.from({ length: count }, (_, at) => at);

export const rootOf = (roots: Int32Array, member: number): number => {
    let root = member;
    while (roots[root] !== root) {
        roots[root] = roots[roots[root]!]!;
        root = roots[root]!;
    }
    return root;
};

export const joinRoots = (roots: Int32Array, first: number, second: number): void => {
    const one = rootOf(roots, first);
    const other = rootOf(roots, second);
    if (one < other) {
        roots[other] = one;
    } else {
        roots[one] = other;
    }
};

export const groupsOf = (roots: Int32Array, members: Iterable<number>): number[][] => {
    const groups = new Map<number, number[]>();
    for (const member of members) {
        const root = rootOf(roots, member);
        const group = groups.get(root);
        if (group === undefined) {
            groups.set(root, [member]);
        } else {
            group.push(member);
        }
    }
    return [...groups.values()];
};
