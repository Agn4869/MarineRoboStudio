import math
import unittest
from motion import Craft
from native_motion import FleetMotion

class TestMotion(unittest.TestCase):
    def setUp(self):
        self.fleet=[Craft(str(i),0.,0.) for i in range(3)]
        self.motion=FleetMotion(self.fleet)

    def test_manual_stop(self):
        b=self.fleet[0]
        b.mode='manual';b.power=.7;b.rudder=.4
        self.motion.step(2,.55)
        self.assertGreater(b.x,0)
        self.assertLess(b.yaw,0)
        b.mode='stop'
        self.motion.step(.05,.55)
        self.assertGreater(b.speed,0)
        self.motion.step(10,.55)
        self.assertEqual(b.speed,0)

    def test_waypoints(self):
        for c in self.fleet:
            c.mode='auto';c.route=[(20.,5.),(8.,25.)]
        for _ in range(1000):
            self.motion.step(.1,.55)
        for c in self.fleet:
            self.assertEqual(c.mode,'stop')
            self.assertLess(math.hypot(c.x-8,c.y-25),2.)

    def test_depth(self):
        depth,pitch=self.motion.step(.2,6)
        self.assertTrue(.55<depth<1)
        self.assertGreater(pitch,0)
        self.assertAlmostEqual(self.motion.step(15,6)[0],6.)
        self.assertLess(self.motion.step(.2,.55)[1],0)
        self.assertAlmostEqual(self.motion.step(20,.55)[0],.55)

if __name__=='__main__':
    unittest.main()
