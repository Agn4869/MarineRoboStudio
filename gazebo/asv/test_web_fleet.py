import json
import math
import unittest
from unittest.mock import patch

from web_fleet import WebFleet


class TestWebFleet(unittest.TestCase):
    def setUp(self):
        clock = patch('web_fleet.time.monotonic', return_value=0.)
        self.clock = clock.start()
        self.addCleanup(clock.stop)
        self.fleet = WebFleet()
        self.initial = self.fleet.update(100.)

    def test_independent_heartbeats_and_hold_on_timeout(self):
        self.fleet.command(dict(vehicle='sub', mode='stop', depth=20))
        sub = self.fleet.update(101.)['sub']
        self.assertEqual(sub['target'], 15.)
        self.assertGreater(sub['depth'], .55)
        self.assertGreater(sub['pose'][4], 0.)
        self.assertEqual(sub['pose'][2], -sub['depth'])
        self.assertEqual(sub['east'], self.initial['sub']['east'])
        self.clock.return_value = 1.9
        self.fleet.command(dict(vehicle='sail', mode='manual', power=.8, helm=1.))
        self.clock.return_value = 2.
        state = self.fleet.update(102.)
        self.assertEqual(state['sub']['depth'], sub['depth'])
        self.assertEqual(state['sub']['target'], sub['depth'])
        self.assertGreater(state['sail']['heading'], 90.)
        self.assertGreater(state['sail']['speed'], 0.)
        self.clock.return_value = 4.
        state = self.fleet.update(102.)
        self.assertEqual(state['sail']['mode'], 'stop')
        self.assertEqual(self.fleet.update(110.)['sail']['speed'], 0.)
        self.assertEqual(self.fleet.update(111.)['sub']['depth'], sub['depth'])

    def test_route_heartbeat_and_new_route(self):
        x, y = self.initial['sail']['pose'][:2]
        cmd = dict(vehicle='sail', mode='auto', route=[[x+5, y], [x+5, y+10]])
        for tick in range(1, 151):
            self.assertTrue(self.fleet.command(cmd))
            state = self.fleet.update(100.+tick*.2)['sail']
        self.assertTrue(state['complete'])
        self.assertEqual(state['route_index'], 2)
        self.assertEqual(state['mode'], 'stop')
        self.assertLess(math.hypot(state['east']-x-5, state['north']-y-10), .5)
        self.assertTrue(self.fleet.command(dict(cmd, route=[[x, y]])))
        state = self.fleet.update(131.)['sail']
        self.assertFalse(state['complete'])
        self.assertEqual(state['route_index'], 0)

    def test_manual_dive_and_surface(self):
        self.fleet.command(dict(vehicle='sub', mode='manual', power=.6, helm=-.5, depth=6))
        sub = self.fleet.update(102.)['sub']
        self.assertLess(sub['heading'], 90.)
        self.assertGreater(sub['speed'], 0.)
        self.assertEqual(self.fleet.update(120.)['sub']['depth'], 6.)
        self.fleet.command(dict(vehicle='sub', mode='stop', depth=-8))
        self.assertLess(self.fleet.update(121.)['sub']['pose'][4], 0.)
        sub = self.fleet.update(140.)['sub']
        self.assertEqual((sub['speed'], sub['depth'], sub['target']), (0., .55, .55))

    def test_uvdms_has_independent_helm_depth_and_route(self):
        self.assertEqual(self.initial['uvdms']['pose'], [-76., -84., -6., 0., 0.])
        self.fleet.command(dict(vehicle='uvdms', mode='manual', power=.6, helm=1., depth=12))
        self.fleet.command(dict(vehicle='sub', mode='stop', depth=3))
        state = self.fleet.update(102.)
        self.assertGreater(state['uvdms']['heading'], 90.)
        self.assertGreater(state['uvdms']['depth'], 6.)
        self.assertLess(state['sub']['depth'], 3.)
        self.clock.return_value = 1.5
        self.fleet.command(dict(vehicle='sub', mode='stop', depth=3))
        self.clock.return_value = 2.1
        stopped = self.fleet.update(109.)
        self.assertEqual(stopped['uvdms']['depth'], state['uvdms']['depth'])
        self.assertEqual(stopped['uvdms']['mode'], 'stop')
        self.assertEqual(stopped['sub']['depth'], 3.)
        self.fleet.command(dict(vehicle='uvdms', mode='auto', depth=.55,
                                route=[[-72., -72.], [-80., -88.]]))
        state = self.fleet.update(180.)['uvdms']
        self.assertTrue(state['complete'])
        self.assertLess(math.hypot(state['east']+80, state['north']+88), .5)
        self.assertEqual(state['depth'], .55)

    def test_malformed_commands_do_not_extend_lease(self):
        self.fleet.command(dict(vehicle='sub', mode='manual', power=.6))
        self.clock.return_value = 1.9
        for invalid in (None, {}, dict(vehicle='asv', mode='manual'),
                        dict(vehicle='sub', mode='manual', power=float('nan')),
                        dict(vehicle='sub', mode='stop', depth=float('inf')),
                        dict(vehicle='sub', mode='auto', route=[[1]]),
                        dict(vehicle='sub', mode='auto', route=[])):
            self.assertFalse(self.fleet.command(invalid))
        self.clock.return_value = 2.1
        state = self.fleet.update(101.)
        self.assertEqual(state['sub']['mode'], 'stop')
        json.dumps(state, allow_nan=False)

    def test_reset_clears_inertia_and_independent_depth(self):
        for key in ('sub', 'sail', 'uvdms'):
            self.fleet.command(dict(vehicle=key, mode='manual', power=1, helm=.8, depth=13))
        moving = self.fleet.update(102.)
        for key, z in [('sail', 0.), ('sub', -.55), ('uvdms', -6.)]:
            self.assertGreater(moving[key]['speed'], 0.)
            self.assertTrue(self.fleet.reset_pose(key, 42., -35.))
            state = self.fleet.update(102.)[key]
            self.assertEqual(state['pose'], [42., -35., z, 0., 0.])
            self.assertEqual((state['speed'], state['mode']), (0., 'stop'))
            if key == 'sail':
                self.assertEqual(self.fleet.update(102.)['sub'], moving['sub'])
            if key != 'sail':
                self.assertEqual(state['target'], -z)
        held = self.fleet.update(102.)
        self.assertEqual(self.fleet.update(105.), held)

    def test_reset_clears_route_and_rejects_bad_positions(self):
        self.fleet.command(dict(vehicle='sail', mode='auto', route=[list(self.initial['sail']['pose'][:2])]))
        completed = self.fleet.update(101.)
        self.assertTrue(completed['sail']['complete'])
        for key, x, y in [('asv', 1, 2), ('sub', None, 1), ('sail', float('inf'), 0)]:
            self.assertFalse(self.fleet.reset_pose(key, x, y))
        self.assertEqual(self.fleet.update(101.), completed)
        self.assertTrue(self.fleet.reset_pose('sail', 0., 0.))
        result = self.fleet.update(102.)['sail']
        self.assertFalse(result['complete'])
        self.assertEqual(result['route_index'], 0)


if __name__ == '__main__':
    unittest.main()
