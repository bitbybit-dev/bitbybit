import { describe, expect, it } from "vitest";
import * as Inputs from "./index";

type AnyDto = new (...args: never[]) => object;

const DTOS: [string, AnyDto][] = [
    ["JointDto", Inputs.Simulation.JointDto],
    ["ConnectorDto", Inputs.Simulation.ConnectorDto],
    ["LinkDto", Inputs.Simulation.LinkDto],
    ["CreateMechanismDto", Inputs.Simulation.CreateMechanismDto],
    ["MechanismDto", Inputs.Simulation.MechanismDto],
    ["MechanismValuesDto", Inputs.Simulation.MechanismValuesDto],
    ["FromDesignDto", Inputs.Simulation.FromDesignDto],
    ["MechanismUnitDto", Inputs.Simulation.MechanismUnitDto],
    ["ScaleMechanismDto", Inputs.Simulation.ScaleMechanismDto],
    ["PointTargetDto", Inputs.Simulation.PointTargetDto],
    ["DirectionTargetDto", Inputs.Simulation.DirectionTargetDto],
    ["AxisTargetDto", Inputs.Simulation.AxisTargetDto],
    ["FrameTargetDto", Inputs.Simulation.FrameTargetDto],
    ["ValueTargetDto", Inputs.Simulation.ValueTargetDto],
    ["ReachDto", Inputs.Simulation.ReachDto],
    ["PosesForDto", Inputs.Simulation.PosesForDto],
    ["FreedomDto", Inputs.Simulation.FreedomDto],
    ["CreateMotionDto", Inputs.Simulation.CreateMotionDto],
    ["AlongPointsDto", Inputs.Simulation.AlongPointsDto],
    ["AlongFramesDto", Inputs.Simulation.AlongFramesDto],
    ["MotionTimeDto", Inputs.Simulation.MotionTimeDto],
    ["LiveMechanismDto", Inputs.Simulation.LiveMechanismDto],
    ["MoveWithLinkDto", Inputs.Simulation.MoveWithLinkDto],
    ["SixAxisArmDto", Inputs.Simulation.SixAxisArmDto],
    ["CobotDto", Inputs.Simulation.CobotDto],
    ["ScaraDto", Inputs.Simulation.ScaraDto],
    ["DeltaDto", Inputs.Simulation.DeltaDto],
    ["RailDto", Inputs.Simulation.RailDto],
    ["TurntableDto", Inputs.Simulation.TurntableDto],
    ["GripperDto", Inputs.Simulation.GripperDto],
    ["SuctionCupDto", Inputs.Simulation.SuctionCupDto],
    ["SpindleDto", Inputs.Simulation.SpindleDto],
    ["EndMillDto", Inputs.Simulation.EndMillDto],
    ["SawBladeDto", Inputs.Simulation.SawBladeDto],
    ["HotWireDto", Inputs.Simulation.HotWireDto],
    ["DiamondWireDto", Inputs.Simulation.DiamondWireDto],
    ["CreateToolDto", Inputs.Simulation.CreateToolDto],
    ["ToolPointDto", Inputs.Simulation.ToolPointDto],
    ["ToolLoadDto", Inputs.Simulation.ToolLoadDto],
    ["HumanoidDto", Inputs.Simulation.HumanoidDto],
    ["HumanoidStanceDto", Inputs.Simulation.HumanoidStanceDto],
    ["RobotAxisDto", Inputs.Simulation.RobotAxisDto],
    ["RobotAxisTableDto", Inputs.Simulation.RobotAxisTableDto],
    ["UniversalRobotsDto", Inputs.Simulation.UniversalRobotsDto],
    ["FrankaDto", Inputs.Simulation.FrankaDto],
    ["KukaDto", Inputs.Simulation.KukaDto],
    ["AbbDto", Inputs.Simulation.AbbDto],
    ["UfactoryDto", Inputs.Simulation.UfactoryDto],
    ["RobotiqGripperDto", Inputs.Simulation.RobotiqGripperDto],
    ["FrankaGripperDto", Inputs.Simulation.FrankaGripperDto],
    ["UfactoryGripperDto", Inputs.Simulation.UfactoryGripperDto],
    ["FingerValueDto", Inputs.Simulation.FingerValueDto],
    ["WithAddOnDto", Inputs.Simulation.WithAddOnDto],
    ["WithoutAddOnsDto", Inputs.Simulation.WithoutAddOnsDto],
    ["MountDto", Inputs.Simulation.MountDto],
    ["WithShapesDto", Inputs.Simulation.WithShapesDto],
    ["CellObjectDto", Inputs.Simulation.CellObjectDto],
    ["CreateCellDto", Inputs.Simulation.CreateCellDto],
    ["TakeStepDto", Inputs.Simulation.TakeStepDto],
    ["PutStepDto", Inputs.Simulation.PutStepDto],
    ["MoveStepDto", Inputs.Simulation.MoveStepDto],
    ["FollowStepDto", Inputs.Simulation.FollowStepDto],
    ["SetStepDto", Inputs.Simulation.SetStepDto],
    ["WaitStepDto", Inputs.Simulation.WaitStepDto],
    ["CellProgramDto", Inputs.Simulation.CellProgramDto],
    ["CellPoseDto", Inputs.Simulation.CellPoseDto],
    ["LiveCellDto", Inputs.Simulation.LiveCellDto],
    ["ToolRackDto", Inputs.Simulation.ToolRackDto],
    ["CutterRackDto", Inputs.Simulation.CutterRackDto],
    ["CellTableDto", Inputs.Simulation.CellTableDto],
    ["PedestalDto", Inputs.Simulation.PedestalDto],
    ["CellPartDto", Inputs.Simulation.CellPartDto],
    ["ChangerDto", Inputs.Simulation.ChangerDto],
    ["ToolOnChangerDto", Inputs.Simulation.ToolOnChangerDto],
    ["CheckCollisionsDto", Inputs.Simulation.CheckCollisionsDto],
    ["WatchCollisionsDto", Inputs.Simulation.WatchCollisionsDto],
    ["MayTouchDto", Inputs.Simulation.MayTouchDto],
    ["ObstacleDto", Inputs.Simulation.ObstacleDto],
    ["UrdfDto", Inputs.Simulation.UrdfDto],
    ["FromUrdfDto", Inputs.Simulation.FromUrdfDto],
    ["CheckLoadsDto", Inputs.Simulation.CheckLoadsDto],
    ["LivePhysicsDto", Inputs.Simulation.LivePhysicsDto],
    ["RunPhysicsDto", Inputs.Simulation.RunPhysicsDto],
    ["PhysicsTextDto", Inputs.Simulation.PhysicsTextDto],
    ["PhysicsPushDto", Inputs.Simulation.PhysicsPushDto],
    ["WeighDto", Inputs.Simulation.WeighDto],
];

const BASE_CLASSES = ["TargetSharedDto", "AlongPathSharedDto", "SizedSharedDto", "RobotSharedDto", "MakerRobotSharedDto", "CellSharedDto", "RackSharedDto", "ChangerSharedDto", "StepSharedDto", "CollisionSharedDto", "PhysicsSharedDto", "PhysicsFloorDto"];

const sentinels = (count: number): never[] => Array.from({ length: count }, (_, index) => ({ argument: index })) as never[];

describe("the simulation input DTOs", () => {
    it("should all be listed here, so each is checked below", () => {
        // Arrange
        const exported = Object.entries(Inputs.Simulation).filter(([name, value]) => name.endsWith("Dto") && typeof value === "function").map(([name]) => name);

        // Assert
        expect([...DTOS.map(([name]) => name), ...BASE_CLASSES].sort()).toEqual(exported.sort());
    });

    it.each(DTOS)("%s should carry no property it left undefined", (_name, Dto) => {
        // Act
        const built = new Dto();

        // Assert
        expect(Object.entries(built).filter(([, value]) => value === undefined)).toEqual([]);
    });

    it.each(DTOS)("%s should hold every value its constructor was given, each in a property of its own", (_name, Dto) => {
        // Arrange
        const values = sentinels(Dto.length);

        // Act
        const built = new Dto(...values);

        // Assert
        expect(Object.values(built).filter(value => (values as unknown[]).includes(value))).toHaveLength(values.length);
        expect(Object.values(built)).toEqual(expect.arrayContaining(values));
    });
});
