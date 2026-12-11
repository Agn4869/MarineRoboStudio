import unittest
from planner import plan


class PlannerTest(unittest.TestCase):
    def test_direct(self):
        self.assertEqual(plan(dict(start=[0,0], route=[[3,4],[6,8]], objects={})),[(3,4),(6,8)])

    def test_reef(self):
        path=plan(dict(start=[-80,-70], route=[[0,-25]], objects={'Reef2':[-41,-48]}))
        self.assertGreater(len(path),1)
        self.assertEqual(path[-1],(0,-25))
        a=(-80,-70)
        for b in path:
            for i in range(101):
                x,y=(a[j]+(b[j]-a[j])*i/100 for j in (0,1))
                self.assertGreaterEqual((x+41)**2+(y+48)**2,10.5**2)
            a=b

    def test_blocked(self):
        with self.assertRaises(ValueError):
            plan(dict(start=[0,0],route=[[20,0]],objects={'Buoy1':[20,0]}))

    def test_invalid(self):
        for route in ([], [[float('nan'),0]], [[0,0]]*33):
            with self.assertRaises(ValueError):
                plan(dict(start=[0,0],route=route,objects={}))

