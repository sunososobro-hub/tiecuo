// The survival story of #1148: the four files of src/resources/survival, read and checked
import * as events from "~/resources/survival/events.json";
import * as goals from "~/resources/survival/goals.json";
import * as outbreak from "~/resources/survival/outbreak.json";
import * as stages from "~/resources/survival/stages.json";
import {readScenario, Scenario} from "./scenario";

let scenario: Scenario = null;

/** Read when it is first asked for: a game without the story never does */
export const getSurvival = (): Scenario => scenario ??= readScenario(outbreak, stages.stages, events.events, goals.goals);
