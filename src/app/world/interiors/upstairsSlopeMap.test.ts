import {jest} from "@jest/globals";

jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
import testUpstairs from "./upstairsCases";

testUpstairs(1, 'map', [0, 2]);
