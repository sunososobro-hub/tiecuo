"""The rule of what faces the sea (#1081), without any map file: python3 tools/map/seawalls_test.py"""
import unittest

from seawalls import Lines, METERS_PER_DEGREE, is_sea_wall, kind_of

LAT = 25.0
NORTH = 1 / METERS_PER_DEGREE                     # one meter, in degrees of latitude
SHORE = Lines([[(121.0, LAT), (121.02, LAT)]])    # a straight coast running east, about 2 km
NO_RIVER = Lines([])


def along(meters_inland):
    return [(121.002, LAT + meters_inland * NORTH), (121.006, LAT + meters_inland * NORTH)]


class SeaWalls(unittest.TestCase):
    def test_a_wall_by_the_sea_counts_and_one_inland_does_not(self):
        self.assertTrue(is_sea_wall(along(30), 'dyke', SHORE, NO_RIVER))
        self.assertFalse(is_sea_wall(along(400), 'dyke', SHORE, NO_RIVER))

    def test_a_retaining_wall_has_to_be_nearer_than_a_dike(self):
        self.assertTrue(is_sea_wall(along(70), 'dyke', SHORE, NO_RIVER))
        self.assertFalse(is_sea_wall(along(70), 'retaining_wall', SHORE, NO_RIVER))

    def test_a_river_dike_that_only_reaches_the_coast_stays_out(self):
        self.assertFalse(is_sea_wall([(121.01, LAT), (121.01, LAT + 2000 * NORTH)], 'dyke', SHORE, NO_RIVER))

    def test_a_groyne_may_reach_further_out_than_a_wall(self):
        self.assertTrue(is_sea_wall(along(450), 'groyne', SHORE, NO_RIVER))
        self.assertFalse(is_sea_wall(along(700), 'groyne', SHORE, NO_RIVER))
        self.assertFalse(is_sea_wall(along(450), 'dyke', SHORE, NO_RIVER))

    def test_no_coast_no_sea_wall(self):
        self.assertFalse(is_sea_wall(along(0), 'dyke', Lines([]), NO_RIVER))

    def test_the_bank_of_a_river_mouth_is_no_sea_wall(self):
        river = Lines([[(121.0, LAT + 80 * NORTH), (121.02, LAT + 80 * NORTH)]])
        self.assertFalse(is_sea_wall(along(30), 'dyke', SHORE, river))

    def test_which_tags_are_asked_about(self):
        self.assertEqual(kind_of({'man_made': 'dyke'}), 'dyke')
        self.assertEqual(kind_of({'man_made': 'embankment'}), 'embankment')
        self.assertEqual(kind_of({'barrier': 'retaining_wall'}), 'retaining_wall')
        self.assertEqual(kind_of({'man_made': 'groyne', 'embankment': 'yes'}), 'groyne')
        self.assertIsNone(kind_of({'man_made': 'breakwater'}))
        self.assertIsNone(kind_of({'barrier': 'wall'}))


if __name__ == '__main__':
    unittest.main()
