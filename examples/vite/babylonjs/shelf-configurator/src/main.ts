import "./style.css";
import { BitByBitBase, Inputs, initBitByBit } from "@bitbybit-dev/babylonjs";
import { mountControls } from "./scene/controls";
import type { ShelfControls } from "./scene/scene-types";
import { Showroom } from "./scene/showroom";
import { ShelfBuilder } from "./shelf/build-shelf";
import { boardsOf, cutListOf, defaultShelf, priceOf } from "./shelf/shelf-plan";
import type { ShelfParams } from "./shelf/shelf-types";
import { fitShelvesToHeight, paramsOf, valueInfos } from "./shelf/shelf-values";
import { buildThings } from "./things/build-things";
import { mountPanel } from "./ui/panel";

const NARROW = window.matchMedia("(max-width: 760px)");

function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

start().catch((error: unknown) => {
    const status = document.querySelector("#panel .status");
    if (!status) {
        throw error;
    }
    status.textContent = `Could not start: ${messageOf(error)}`;
});

async function start(): Promise<void> {
    const root = document.getElementById("panel");
    if (!root) {
        throw new Error("index.html has no #panel element");
    }
    const showroom = new Showroom("babylon-canvas", () => {
        const { left, top } = root.getBoundingClientRect();
        return NARROW.matches ? { right: 0, bottom: window.innerHeight - top } : { right: window.innerWidth - left, bottom: 0 };
    });
    const bitbybit = new BitByBitBase();
    await initBitByBit(showroom.scene, bitbybit, { enableOCCT: true, enableJSCAD: false, enableManifold: false });
    const builder = new ShelfBuilder(bitbybit.occt);

    let controls: ShelfControls | undefined;
    let drawn: ShelfParams | undefined;
    let asked = "";
    let following: Promise<void> | undefined;

    const values = bitbybit.sceneControls.createValues({
        values: valueInfos(defaultShelf),
        onChange: ({ changes, final }) => {
            if (final && "height" in changes) {
                fitShelvesToHeight(values);
            }
            return follow().then(() => {
                if (final && drawn) {
                    showroom.frame(drawn);
                }
            });
        },
    });
    const panel = mountPanel(root, values, { onFocus: (key) => { controls?.highlight(key); }, onDownload: () => void download() });
    showroom.frame(defaultShelf);
    showroom.furnish(await buildThings(bitbybit.occt));
    await follow();
    controls = mountControls(bitbybit, values, () => drawn ?? defaultShelf);
    controls.showDividersOf(paramsOf(values).columns);
    controls.followHour(paramsOf(values).hour);
    document.documentElement.dataset["ready"] = "";

    function follow(): Promise<void> {
        following ??= catchUp().finally(() => { following = undefined; });
        return following;
    }

    async function catchUp(): Promise<void> {
        for (let wanted = paramsOf(values); JSON.stringify(wanted) !== asked; wanted = paramsOf(values)) {
            asked = JSON.stringify(wanted);
            await rebuild(wanted);
        }
    }

    async function rebuild(params: ShelfParams): Promise<void> {
        try {
            const boards = boardsOf(params);
            showroom.show(await builder.build(boards, params.front), params);
            drawn = params;
            controls?.showDividersOf(params.columns);
            controls?.followHour(params.hour);
            panel.showQuote(priceOf(boards, params), cutListOf(boards));
            panel.showStatus("");
        } catch (error) {
            panel.showStatus(`Could not build this shelf: ${messageOf(error)}`);
        }
    }

    async function download(): Promise<void> {
        await follow();
        if (!drawn) {
            return;
        }
        try {
            panel.showStatus("Writing the STEP file...");
            const { unitOfLengthEnum, upAxisConversionEnum } = Inputs.Base;
            const shape = await builder.wholeShelf(boardsOf(drawn), drawn.front);
            await bitbybit.occt.io.saveShapeSTEP({ shape, fileName: "library-wall.step", unit: unitOfLengthEnum.centimetre, upAxis: upAxisConversionEnum.yUpToZUp });
            panel.showStatus("The STEP file is downloaded.");
        } catch (error) {
            panel.showStatus(`Could not save the STEP file: ${messageOf(error)}`);
        }
    }
}
