import { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { makerRobot, MODELS } from "../../__test__/maker-robots";
import { refusal } from "../../__test__/refusal";
import { ROBOT_SHEETS } from "../../__test__/robot-sheets";
import { ROBOT_STRENGTHS } from "../../__test__/robot-strengths";
import { base } from "../../kinematics/geometry";
import * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Pose = Inputs.Simulation.MechanismPose;

const { mechanisms, robots } = new SimulationService();
const { universalRobotsModelEnum, frankaModelEnum, kukaModelEnum, abbModelEnum, ufactoryModelEnum, axisConventionEnum } = Inputs.Simulation;

const UPRIGHT: Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };
const ABB_ARMS = MODELS.filter(model => model.startsWith("IRB") && !model.includes("910"));
const KUKA_ARMS = ROBOT_SHEETS.filter(({ model }) => model.startsWith("KR "));
const OLDER_REACHES: string[] = [universalRobotsModelEnum.ur5e, universalRobotsModelEnum.ur16e];
const UNIVERSAL_WITH_SHAPES = [universalRobotsModelEnum.ur3e, universalRobotsModelEnum.ur5e, universalRobotsModelEnum.ur7e, universalRobotsModelEnum.ur10e, universalRobotsModelEnum.ur12e, universalRobotsModelEnum.ur16e];
const REACHES = ROBOT_SHEETS.filter(({ maker, model }) => maker === "Universal Robots" && !OLDER_REACHES.includes(model));

const upright = (model: string, unit = Base.unitOfLengthEnum.metre): Inputs.Simulation.Mechanism => makerRobot(model, { unit, frame: UPRIGHT });

const poseAt = (mechanism: Inputs.Simulation.Mechanism, values: number[]): Pose => mechanisms.pose({ mechanism, values });

const jointAt = ({ joints }: Pose, name: string): Base.Point3 => joints.find(joint => joint.name === name)!.frame.origin;

const toolAt = ({ connectors }: Pose): Base.Frame => connectors.find(({ name }) => name === "tool")!.frame;

const jointValues = (mechanism: Inputs.Simulation.Mechanism): Inputs.Simulation.MechanismValue[] => mechanisms.inspect({ mechanism }).values;

const near = (point: readonly number[], decimals = 6): unknown[] => point.map(part => expect.closeTo(part, decimals));

const inMillimeters = (point: Base.Point3): number[] => point.map(part => part * 1000);

describe("robot models", () => {
    it("should all have what their makers print beside them here", () => {
        // Act
        const printed = ROBOT_SHEETS.map(({ model }) => model);

        // Assert
        expect(printed).toEqual(MODELS);
    });

    it.each(ROBOT_SHEETS)("should tell what the maker of $model prints: who it is, load, reach, speeds, motors, weight and limits", ({ model, maker, payload, reach, speeds, sources, limits }) => {
        // Act
        const [info, joints] = [robots.modelInfo({ mechanism: upright(model) }), jointValues(upright(model))];

        // Assert
        const strength = ROBOT_STRENGTHS[model]!;
        expect(info).toEqual({ model, maker, payload, reach, speeds, ...strength, sources: [...sources, ...strength.sources] });
        expect(joints.map(({ least = -Infinity, most = Infinity }) => [least, most])).toEqual(limits);
    });

    it.each(ROBOT_SHEETS)("should bring the flange of $model to where the sizes its maker prints put it, every joint turned", ({ model, values, place, normal, direction }) => {
        // Act
        const tool = toolAt(poseAt(upright(model), values));

        // Assert
        expect([inMillimeters(tool.origin), tool.normal, tool.direction]).toEqual([near(place, 1), near(normal, 3), near(direction, 3)]);
    });

    it.each(REACHES)("should stretch from the shoulder as far as the maker of $model prints, to a centimeter", ({ model, reach }) => {
        // Act
        const pose = mechanisms.pose({ mechanism: upright(model) });

        // Assert
        const between = (startPoint: Base.Point3, endPoint: Base.Point3): number => base.point.distance({ startPoint, endPoint });
        const links = between(jointAt(pose, "shoulder"), jointAt(pose, "elbow")) + between(jointAt(pose, "elbow"), jointAt(pose, "wrist 1"));
        expect(Math.abs(links + between(jointAt(pose, "wrist 3"), toolAt(pose).origin) - reach)).toBeLessThan(0.01);
    });

    describe.each(MODELS)("%s", (model) => {
        it("should be a sound mechanism whose joints each have a speed and stand inside their limits", () => {
            // Arrange
            const mechanism = upright(model);

            // Act
            const issues = mechanisms.check({ mechanism });

            // Assert
            const values = jointValues(mechanism);
            expect(issues).toEqual([]);
            expect(robots.modelInfo({ mechanism: upright(model) }).speeds).toHaveLength(values.length);
            expect(values.filter(({ modelled, least = -Infinity, most = Infinity }) => modelled < least || modelled > most)).toEqual([]);
        });

        it("should stand with its tool in front of it, pointing down", () => {
            // Act
            const { origin, normal } = toolAt(mechanisms.pose({ mechanism: upright(model) }));

            // Assert
            expect(normal).toEqual(near([0, 0, -1]));
            expect(origin[0]).toBeGreaterThan(0.2 * robots.modelInfo({ mechanism: upright(model) }).reach);
        });

        it("should be the same robot a thousand times larger in millimeters, at the same angles", () => {
            // Act
            const [mechanism, larger] = [upright(model), upright(model, Base.unitOfLengthEnum.millimetre)];

            // Assert
            const [small, large] = [mechanism, larger].map(made => toolAt(mechanisms.pose({ mechanism: made })).origin) as [Base.Point3, Base.Point3];
            const turning = (made: Inputs.Simulation.Mechanism): unknown[] => made.joints.filter(({ type }) => type === "revolute").map(({ angle, limits }) => ({ angle, limits }));
            expect(large).toEqual(near(inMillimeters(small)));
            expect(turning(larger)).toEqual(turning(mechanism));
        });

        it("should go to a place it stood at before and find it again", () => {
            // Arrange
            const mechanism = upright(model);
            const moved = jointValues(mechanism).map(({ modelled, least = -360, most = 360 }, at) => base.math.clamp({ number: modelled + (at % 2 === 0 ? 12 : -9) * (most - least) / 360, min: least, max: most }));
            const place = toolAt(poseAt(mechanism, moved));

            // Act
            const { reached, values: found } = mechanisms.reach({ mechanism, targets: [mechanisms.frameTarget({ connector: "tool", frame: place })] });

            // Assert
            expect(reached).toBe(true);
            expect(toolAt(poseAt(mechanism, found)).origin).toEqual(near(place.origin));
        });
    });

    it.each<[string, number, number, number, number]>([
        ["A", 0, 0, 302, 630], ["B", 0, -77, 0, 870], ["C", 0, 70, 169, 300], ["E", 110, -77, 545, 91], ["F", -110, -110, -440, -50], ["G", -110, 70, -67, 445], ["J", -110, -77, -545, 91],
    ])("should stand the wrist of the IRB 120 where its data sheet says at position %s; D and H do not fit its sizes and are left out", (_, second, third, ahead, up) => {
        // Act
        const pose = poseAt(upright(abbModelEnum.irb120), [0, second, third, 0, 0, 0]);

        // Assert
        const [x, y, z] = inMillimeters(jointAt(pose, "axis 5")) as Base.Point3;
        expect([Math.abs(x - ahead) < 1, y, Math.abs(z - up) < 1]).toEqual([true, expect.closeTo(0, 6), true]);
    });

    it.each<[string, number, number, number]>([
        [abbModelEnum.irb1200_5_90, 1300, -342, 901], [abbModelEnum.irb1200_7_70, 1102, -202, 703],
        [abbModelEnum.irb6700_150_320, 3665, -713, 3200], [abbModelEnum.irb6700_200_260, 3065, -282, 2601], [abbModelEnum.irb6700_235_265, 3114, -320, 2650],
    ])("should sweep the wrist of %s over the working area its maker draws", (model, highest, lowest, farthest) => {
        // Arrange
        const mechanism = upright(model);
        const [, lean, fold] = jointValues(mechanism);
        const steps = ({ least = 0, most = 0 }: Inputs.Simulation.MechanismValue): number[] => Array.from({ length: 51 }, (_, at) => least + (most - least) * at / 50);

        // Act
        const wrists = steps(lean!).flatMap(second => steps(fold!).map(third => inMillimeters(jointAt(poseAt(mechanism, [0, second, third, 0, 0, 0]), "axis 5"))));

        // Assert
        const [ahead, , up] = [0, 1, 2].map(part => wrists.map(wrist => wrist[part]!)) as [number[], number[], number[]];
        expect(highest - Math.max(...up)).toBeGreaterThan(-1);
        expect(highest - Math.max(...up)).toBeLessThan(6);
        expect(Math.min(...up) - lowest).toBeGreaterThan(-1);
        expect(Math.min(...up) - lowest).toBeLessThan(6);
        expect(Math.abs(farthest - Math.max(...ahead))).toBeLessThan(6);
    });

    it.each(KUKA_ARMS)("should reach with the wrist of $model as far as its maker prints, to half a centimeter", ({ model, reach }) => {
        // Arrange
        const mechanism = upright(model);
        const folds = Array.from({ length: 41 }, (_, at) => -20 + at);

        // Act
        const ahead = folds.map(fold => jointAt(poseAt(mechanism, [0, -5, fold, 0, 0, 0]), "axis 5"));

        // Assert
        const shoulder = jointAt(poseAt(mechanism, [0, -5, 0, 0, 0, 0]), "axis 2");
        const farthest = Math.max(...ahead.map(wrist => base.point.distance({ startPoint: shoulder, endPoint: wrist })));
        expect(Math.abs(shoulder[0] + farthest - reach) * 1000).toBeLessThan(5);
    });

    it.each(KUKA_ARMS)("should turn the axes of $model the way its maker counts them", ({ model }) => {
        // Arrange
        const mechanism = upright(model);

        // Act
        const [level, aside, lower, spun] = [[0, -90, 90, 0, 0, 0], [90, -90, 90, 0, 0, 0], [0, -80, 90, 0, 0, 0], [0, -90, 90, 0, 0, 90]].map(values => toolAt(poseAt(mechanism, values)));

        // Assert
        expect([level!.normal, level!.direction, aside!.normal, spun!.direction]).toEqual([near([1, 0, 0]), near([0, 0, -1]), near([0, -1, 0]), near([0, -1, 0])]);
        expect(lower!.origin[2]).toBeLessThan(level!.origin[2]);
    });

    it.each<[string, number, number]>([[kukaModelEnum.lbrIiwa7, 1140, 1266], [kukaModelEnum.lbrIiwa14, 1180, 1306]])("should be as tall as its brochure says when %s stands straight up", (model, wrist, flange) => {
        // Act
        const pose = poseAt(upright(model), [0, 0, 0, 0, 0, 0, 0]);

        // Assert
        expect([inMillimeters(jointAt(pose, "axis 6")), inMillimeters(toolAt(pose).origin), toolAt(pose).normal]).toEqual([near([0, 0, wrist]), near([0, 0, flange]), near([0, 0, 1])]);
    });

    it("should turn the fourth axis of a SCARA the other way than its arms, as its maker draws it", () => {
        // Arrange
        const mechanism = upright(abbModelEnum.irb910sc_3_55);

        // Act
        const [arm, forearm, spin] = [[90, 0, 0, 0], [0, 90, 0, 0], [0, 0, 0, 90]].map(values => toolAt(poseAt(mechanism, values)).direction);

        // Assert
        expect([arm, forearm, spin]).toEqual([near([0, 1, 0]), near([0, 1, 0]), near([0, -1, 0])]);
    });

    it.each(ABB_ARMS)("should turn the hand of %s down by its fifth axis, and by its fourth and sixth about the forearm", (model) => {
        // Arrange
        const mechanism = upright(model);

        // Act
        const [still, down, rolled, spun] = [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 90, 0], [0, 0, 0, 90, 90, 0], [0, 0, 0, 0, 0, 90]].map(values => toolAt(poseAt(mechanism, values)));

        // Assert
        expect([still!.normal, down!.normal, rolled!.normal]).toEqual([near([1, 0, 0]), near([0, 0, -1]), near([0, 1, 0])]);
        expect([still!.direction, spun!.direction]).toEqual([near([0, 0, -1]), near([0, 1, 0])]);
    });

    it("should let only the last joint of a UR3e turn without end", () => {
        // Act
        const endless = [universalRobotsModelEnum.ur3e, universalRobotsModelEnum.ur5e].map(model => upright(model).joints.filter(({ limits }) => limits?.angle === undefined).map(({ name }) => name));

        // Assert
        expect(endless).toEqual([["wrist 3"], []]);
    });

    it("should let a SCARA's quill down by its stroke, in the unit it is made in", () => {
        // Act
        const strokes = [Base.unitOfLengthEnum.metre, Base.unitOfLengthEnum.millimetre].map(unit => upright(abbModelEnum.irb910sc_3_65, unit).joints.filter(({ type }) => type === "slider").map(({ limits }) => limits));

        // Assert
        expect(strokes).toEqual([[{ offset: [-0.18, 0], speed: 1 }], [{ offset: [-180, 0], speed: 1000 }]]);
    });

    it("should give a list of its own on every call", () => {
        // Arrange
        robots.modelInfo({ mechanism: robots.franka({}) }).speeds.fill(0);
        upright(frankaModelEnum.frankaResearch3).joints[0]!.limits!.angle![0] = 0;

        // Act
        const [{ speeds }, { joints }] = [robots.modelInfo({ mechanism: robots.franka({}) }), upright(frankaModelEnum.frankaResearch3)];

        // Assert
        expect([speeds[0], joints[0]!.limits]).toEqual([150, { angle: [-166, 166], speed: 150 }]);
    });

    it.each([
        ["Universal Robots", robots.universalRobots({}), universalRobotsModelEnum.ur5e], ["Franka Robotics", robots.franka({}), frankaModelEnum.frankaResearch3],
        ["KUKA", robots.kuka({}), kukaModelEnum.kr210_r3100_2], ["ABB", robots.abb({}), abbModelEnum.irb6700_200_260], ["UFACTORY", robots.ufactory({}), ufactoryModelEnum.xArm6],
    ])("should be a usual arm of %s in meters when nothing is asked, Y up", (maker, mechanism, model) => {
        // Act
        const info = robots.modelInfo({ mechanism });

        // Assert
        expect(mechanism).toEqual(makerRobot(model, { unit: Base.unitOfLengthEnum.metre, frame: { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] } }));
        expect(info).toMatchObject({ maker, model });
    });

    it("should refuse a model of another maker, a unit that is none and a frame that is none", () => {
        // Act
        const refused = [{ model: "ur5e" as Inputs.Simulation.kukaModelEnum }, { model: "UR5e" as Inputs.Simulation.kukaModelEnum }, { unit: "km" as Base.unitOfLengthEnum }, { frame: { ...UPRIGHT, normal: [0, 0, 0] as Base.Vector3 } }].map(inputs => refusal(() => robots.kuka(inputs)));

        // Assert
        expect(refused).toMatchObject([{ name: "InputError", property: "model", message: expect.stringContaining("LBR iiwa 7 R800, LBR iiwa 14 R820, KR 20") }, { property: "model" }, { property: "unit" }, { property: "frame" }]);
    });

    it("should name the one model of a maker that has a single one", () => {
        // Act
        const refused = refusal(() => robots.franka({ model: "Panda" as Inputs.Simulation.frankaModelEnum }));

        // Assert
        expect(refused).toMatchObject({ name: "InputError", property: "model", message: "`model` must be Franka Research 3." });
    });

    it("should tell about a robot as long as it is one by itself, whatever it wears", () => {
        // Arrange
        const mechanism = robots.kuka({ shapes: true });
        const dressed = mechanisms.withAddOn({ mechanism, link: "link 3", file: "box.glb" });
        const onRail = mechanisms.mount({ mechanism: robots.rail({}), connector: "carriage", mounted: mechanism, prefix: "arm " });

        // Act
        const refused = [onRail, robots.scara({}), { ...mechanism, model: "KR 1" }].map(other => refusal(() => robots.modelInfo({ mechanism: other })));

        // Assert
        expect(robots.modelInfo({ mechanism: dressed })).toMatchObject({ payload: 210 });
        expect(refused).toMatchObject([{ property: "mechanism", message: expect.stringContaining("one that is mounted on something or has something mounted on it") }, { property: "mechanism" }, { message: expect.stringContaining("`KR 1`") }]);
        expect(mechanisms.check({ mechanism: { ...mechanism, model: "" } })).toMatchObject([{ path: "model" }]);
    });
});

describe("a robot from an axis table", () => {
    it("should read the same arm from a table of either convention", () => {
        // Arrange
        const standard = [{ name: "one", d: 0.4, alpha: -90 }, { name: "two", a: 0.5, theta: -90 }, { name: "three", a: 0.1, alpha: -90 }, { name: "four", d: 0.6 }];
        const modified = [{ name: "one", d: 0.4 }, { name: "two", alpha: -90, theta: -90 }, { name: "three", a: 0.5 }, { name: "four", a: 0.1, alpha: -90, d: 0.6 }];
        const values = [20, 30, -40, 50];

        // Act
        const poses = [robots.fromAxisTable({ axes: standard, frame: UPRIGHT }), robots.fromAxisTable({ axes: modified, convention: axisConventionEnum.modified, frame: UPRIGHT })].map(mechanism => poseAt(mechanism, values));

        // Assert
        const [first, second] = poses.map(pose => [toolAt(pose), ...pose.joints.map(({ frame }) => frame)]) as [Base.Frame[], Base.Frame[]];
        expect(second.map(({ origin, normal }) => [near(origin), near(normal)])).toEqual(first.map(({ origin, normal }) => [origin, normal]));
    });

    it("should stand where the values say, however it is modelled", () => {
        // Arrange
        const axes = [{ name: "one", d: 0.4, alpha: 90 }, { name: "two", d: 0.1, alpha: 90, slides: true, limits: [0, 1] as Base.Vector2 }, { name: "three", a: 0.3, alpha: 45, theta: 15 }];
        const values = [35, 0.4, -70];

        // Act
        const [still, moved] = [axes, axes.map((axis, at) => ({ ...axis, value: values[at]! }))].map(table => robots.fromAxisTable({ axes: table, frame: UPRIGHT }));

        // Assert
        const [reference, own] = [poseAt(still!, values), mechanisms.pose({ mechanism: moved! })].map(toolAt) as [Base.Frame, Base.Frame];
        expect([own.origin, own.normal, own.direction]).toEqual([near(reference.origin), near(reference.normal), near(reference.direction)]);
        expect(mechanisms.inspect({ mechanism: moved! }).values.map(({ modelled }) => modelled)).toEqual(values);
        expect(moved!.joints[1]).toMatchObject({ type: "slider", offset: 0.4, limits: { offset: [0, 1] } });
    });

    it("should stand on the ground with Y up, or on the frame it is given", () => {
        // Arrange
        const axes = [{ name: "one", d: 2, a: 3 }];

        // Act
        const places = [undefined, UPRIGHT, { ...UPRIGHT, origin: [10, 0, 0] as Base.Point3 }].map(frame => toolAt(mechanisms.pose({ mechanism: robots.fromAxisTable({ axes, ...(frame === undefined ? {} : { frame }) }) })).origin);

        // Assert
        expect(places).toEqual([near([3, 2, 0]), near([3, 0, 2]), near([13, 0, 2])]);
        expect(refusal(() => robots.fromAxisTable({ axes, frame: { ...UPRIGHT, normal: [0, 0, 0] } }))).toMatchObject({ property: "frame" });
    });

    it("should name its links and stand its base at the foot and each joint at the start of its axis, before the slide along it", () => {
        // Act
        const mechanism = robots.fromAxisTable({ axes: [{ name: "one", d: 2, a: 3 }, { name: "two", d: 1, a: 4 }], frame: UPRIGHT });

        // Assert
        const { joints, connectors } = mechanisms.pose({ mechanism });
        expect(mechanism.joints.map(({ parent, child }) => [parent, child])).toEqual([["arm foot", "link 1"], ["link 1", "link 2"]]);
        expect(joints.map(({ frame }) => frame.origin)).toEqual([near([0, 0, 0]), near([3, 0, 2])]);
        expect(connectors.map(({ name, frame }) => [name, frame.origin])).toEqual([["base", near([0, 0, 0])], ["tool", near([7, 0, 3])]]);
    });

    it("should place the next axis with a row of the standard way, and the row's own axis in the modified way", () => {
        // Arrange
        const axes = [{ name: "one", a: 1, alpha: 90, d: 2 }, { name: "two", a: 3 }];

        // Act
        const [standard, modified] = [axisConventionEnum.standard, axisConventionEnum.modified].map(convention => mechanisms.pose({ mechanism: robots.fromAxisTable({ axes, convention, frame: UPRIGHT }) }).joints);

        // Assert
        const places = (joints: Pose["joints"]): unknown[] => joints.map(({ frame }) => [frame.origin, frame.normal]);
        expect(places(standard!)).toEqual([[near([0, 0, 0]), near([0, 0, 1])], [near([1, 0, 2]), near([0, -1, 0])]]);
        expect(places(modified!)).toEqual([[near([1, 0, 0]), near([0, -1, 0])], [near([4, -2, 0]), near([0, -1, 0])]]);
    });

    it("should start at the nearest limit when the value it is modelled at lies outside them", () => {
        // Arrange
        const mechanism = robots.fromAxisTable({ axes: [{ name: "one", a: 1, limits: [-176, -90] }], frame: UPRIGHT });

        // Act
        const { origin } = toolAt(mechanisms.pose({ mechanism }));

        // Assert
        expect(origin).toEqual(near([0, -1, 0]));
    });

    it("should make a row of its four numbers, and of its limits, value and slide only where they are given", () => {
        // Act
        const [plain, whole] = [robots.axis({ name: "one", d: 2 }), robots.axis({ name: "two", a: 1, alpha: 90, d: 2, theta: 45, limits: [-1, 1], value: 0.5, slides: true })];

        // Assert
        expect([plain, whole]).toEqual([{ name: "one", a: 0, alpha: 0, d: 2, theta: 0 }, { name: "two", a: 1, alpha: 90, d: 2, theta: 45, limits: [-1, 1], value: 0.5, slides: true }]);
    });

    it.each<[string, string, unknown]>([
        ["axes", "is empty", []], ["axes", "must be a list of axes", undefined], ["axes", "`axes[0]` must be an object", [3]],
        ["axes", "`axes[1].alpha` must be a finite number", [{ name: "one" }, { name: "two", alpha: NaN }]], ["axes", "`axes[0].name` must be a name", [{ d: 1 }]],
        ["axes", "`axes[0].value` must be a finite number", [{ name: "one", value: NaN }]],
        ["axes", "`axes[1].name` is `one`, which another axis has already", [{ name: "one" }, { name: "one" }]], ["axes", "`axes[0].radius` is not a property of an axis", [{ name: "one", radius: 1 }]],
        ["axes", "`axes[0].limits` must be the least and the most", [{ name: "one", limits: [90, -90] }]], ["axes", "`axes[0].slides` must be true or false", [{ name: "one", slides: "yes" }]],
    ])("should refuse a table whose `%s` %s", (property, message, axes) => {
        // Act
        const refused = refusal(() => robots.fromAxisTable({ axes: axes as Inputs.Simulation.RobotAxis[] }));

        // Assert
        expect(refused).toMatchObject({ name: "InputError", property, message: expect.stringContaining(message) });
    });

    it("should refuse a row without a name, one with limits the wrong way round, and a convention that is none", () => {
        // Act
        const refused = [() => robots.axis({ name: "" }), () => robots.axis({ name: "one", limits: [1, 0] }), () => robots.fromAxisTable({ axes: [{ name: "one" }], convention: "craig" as Inputs.Simulation.axisConventionEnum })].map(refusal);

        // Assert
        expect(refused).toMatchObject([{ property: "name" }, { property: "limits" }, { property: "convention", message: expect.stringContaining("standard or modified") }]);
    });
});

describe("the pose a robot model is modelled in", () => {
    it.each([
        ...UNIVERSAL_WITH_SHAPES.map((model): [string, number[]] => [model, [0, -90, -90, -90, 90, 0]]),
        ...KUKA_ARMS.map(({ model }): [string, number[]] => [model, [0, -90, 90, 0, 90, 0]]),
        [kukaModelEnum.lbrIiwa14, [0, 30, 0, -60, 0, 90, 0]],
        [frankaModelEnum.frankaResearch3, [0, -45, 0, -135, 0, 90, 45]],
        [ufactoryModelEnum.xArm6, [0, 0, -90, 0, 90, 0]],
        [ufactoryModelEnum.xArm7, [0, 0, 0, 90, 0, 90, 0]],
    ])("should stay where the shapes of %s are made for", (model, expected) => {
        // Act
        const modelled = jointValues(makerRobot(model)).map(value => value.modelled);

        // Assert
        expect(modelled).toEqual(expected);
    });
});
