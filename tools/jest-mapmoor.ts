// Tests run on the bundled copy of the map code (mapmoor/), which the game otherwise gets before its first tile
import * as fs from 'fs';
import * as path from 'path';
import {setMapmoor} from '../src/lib/mapmoor';

setMapmoor(new Function(`${fs.readFileSync(path.join(__dirname, '../mapmoor/mapmoor.js'), 'utf8')}\nreturn Mapmoor;`)());
