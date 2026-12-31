import {jest} from "@jest/globals";

jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
import testWalkIn from "./walkInCases";

testWalkIn([0.06, 0.1]);
