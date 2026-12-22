export const compressedLists = (count: number, owners: ArrayLike<number>, valueAt: (at: number) => number): [Int32Array, Int32Array] => {
    const start = new Int32Array(count + 1);
    for (let at = 0; at < owners.length; at++) {
        start[owners[at]! + 1]!++;
    }
    for (let owner = 0; owner < count; owner++) {
        start[owner + 1]! += start[owner]!;
    }
    const filled = start.slice(0, count);
    const listed = new Int32Array(owners.length);
    for (let at = 0; at < owners.length; at++) {
        listed[filled[owners[at]!]!++] = valueAt(at);
    }
    return [start, listed];
};
