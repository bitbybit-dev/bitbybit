const MOST_CELLS_ACROSS = 256;

export class CornerCells {
    private readonly across: number;
    private readonly leastX: number;
    private readonly leastY: number;
    private readonly width: number;
    private readonly height: number;
    private readonly starts: Int32Array;
    private readonly members: Int32Array;

    constructor(x: ArrayLike<number>, y: ArrayLike<number>, corners: readonly number[]) {
        let [leastX, leastY, mostX, mostY] = [Infinity, Infinity, -Infinity, -Infinity];
        for (const corner of corners) {
            leastX = Math.min(leastX, x[corner]!);
            leastY = Math.min(leastY, y[corner]!);
            mostX = Math.max(mostX, x[corner]!);
            mostY = Math.max(mostY, y[corner]!);
        }
        this.across = Math.max(1, Math.min(MOST_CELLS_ACROSS, Math.ceil(Math.sqrt(corners.length))));
        this.leastX = leastX;
        this.leastY = leastY;
        this.width = mostX > leastX ? (mostX - leastX) / this.across : 1;
        this.height = mostY > leastY ? (mostY - leastY) / this.across : 1;
        const cells = corners.map((corner) => this.rowOf(y[corner]!) * this.across + this.columnOf(x[corner]!));
        this.starts = new Int32Array(this.across * this.across + 1);
        for (const cell of cells) {
            this.starts[cell + 1]! += 1;
        }
        for (let cell = 0; cell < this.across * this.across; cell++) {
            this.starts[cell + 1]! += this.starts[cell]!;
        }
        const filled = this.starts.slice();
        this.members = new Int32Array(corners.length);
        corners.forEach((corner, at) => {
            const cell = cells[at]!;
            this.members[filled[cell]!] = corner;
            filled[cell]! += 1;
        });
    }

    someIn(leastX: number, leastY: number, mostX: number, mostY: number, isFound: (corner: number) => boolean): boolean {
        const [first, last] = [this.columnOf(leastX), this.columnOf(mostX)];
        for (let row = this.rowOf(leastY); row <= this.rowOf(mostY); row++) {
            const end = this.starts[row * this.across + last + 1]!;
            for (let at = this.starts[row * this.across + first]!; at < end; at++) {
                if (isFound(this.members[at]!)) {
                    return true;
                }
            }
        }
        return false;
    }

    private columnOf(x: number): number {
        return Math.max(0, Math.min(this.across - 1, Math.floor((x - this.leastX) / this.width)));
    }

    private rowOf(y: number): number {
        return Math.max(0, Math.min(this.across - 1, Math.floor((y - this.leastY) / this.height)));
    }
}
