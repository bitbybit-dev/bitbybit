import { groupsOf, joinRoots, separateRoots } from "../geometry/joined-groups";

export const groupsSharing = (reads: readonly (readonly number[])[]): number[][] => {
    const numbers = new Map<number, number>();
    for (const read of reads) {
        for (const value of read) {
            if (!numbers.has(value)) {
                numbers.set(value, reads.length + numbers.size);
            }
        }
    }
    const roots = separateRoots(reads.length + numbers.size);
    reads.forEach((read, reader) => {
        for (const value of read) {
            joinRoots(roots, reader, numbers.get(value)!);
        }
    });
    return groupsOf(roots, reads.flatMap((read, reader) => (read.length === 0 ? [] : [reader])));
};
