import * as fs from 'fs';
import {OutdoorPin} from './outdoor';

test('the pinned version of outdoor is the one of the copy beside it', () => {
	expect(fs.readFileSync('partmoor/VERSION', 'utf8').split('\n')[1]).toBe(OutdoorPin);
});
