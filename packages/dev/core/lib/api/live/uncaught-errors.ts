import { messageOf, reportUncaught } from "@bitbybit-dev/base";

export class UncaughtErrors {
    private reported: string | undefined;

    report(error: unknown): void {
        const message = error === undefined ? undefined : messageOf(error);
        if (message !== undefined && message !== this.reported) {
            reportUncaught(error);
        }
        this.reported = message;
    }
}
