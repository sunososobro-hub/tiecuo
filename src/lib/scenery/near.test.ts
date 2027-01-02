import {groupByDistance} from "./near";

test('what is near is told from what is far, in height too', () => {
	expect(groupByDistance([[0, 0, 0], [5, 0, 0], [0, 20, 0], [30, 0, 0]], 1, 0, 0, 12)).toEqual({near: [0, 1], far: [2, 3]});
});
