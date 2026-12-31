import {jest} from "@jest/globals";

// Only for hipped roofs, and Jest cannot load it
jest.mock("straight-skeleton", () => ({SkeletonBuilder: {}}));
jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
import testWalkIn from "./walkInCases";

testWalkIn([0.06, 0.1]);
