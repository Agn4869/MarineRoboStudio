import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'ASV_project/gazebo'))
from engine import Vessel


class AuthorityTest(unittest.TestCase):
    def setUp(self):
        self.v=Vessel('asv',{})
        self.d=dict(v=1,op='manual',seq=5,epoch=self.v.epoch,throttle=.5,rudder=0)

    def test_inspection_fleet(self):
        for name in ('sub','blue','work','drone'):
            v=Vessel(name,{})
            axis='altitude' if name=='drone' else 'depth'
            before=v.state(0)[axis]
            packet=dict(self.d,epoch=v.epoch,**{axis:12})
            v.command('web',packet)
            v.tick(.1,0)
            state=v.state(.1)
            self.assertGreater(state[axis],before)
            self.assertEqual(state['pose'][2],state[axis]*(1 if name=='drone' else -1))
            if name=='work':
                v.command('web',dict(packet,op='grip',grip=.2,seq=6))
                self.assertEqual(v.state(.1)['grip'],.2)
                self.assertEqual(v.state(.1)['mode'],'manual')
            v.command('web',dict(packet,op='stop',seq=7))
            self.assertEqual(v.state(.2)['speed'],0)

    def test_switch_invalidates_old_packets(self):
        self.v.command('web',self.d)
        self.v.tick(.1,0)
        self.assertGreater(self.v.boat.speed,0)
        self.v.command('admin',dict(self.d,op='configure',enabled=True,source='external'))
        self.assertEqual(self.v.boat.speed,0)
        with self.assertRaises(ValueError):self.v.command('external',self.d)
        with self.assertRaises(ValueError):self.v.command('web',dict(self.d,epoch=self.v.epoch))

    def test_replay_and_timeout(self):
        self.v.command('web',self.d)
        with self.assertRaises(ValueError):self.v.command('web',self.d)
        self.v.tick(.1,self.v.expires+.1)
        self.assertEqual(self.v.reason,'timeout')
        self.assertNotEqual(self.v.epoch,self.d['epoch'])

    def test_disabled(self):
        self.v.command('admin',dict(self.d,op='configure',enabled=False,source='web'))
        with self.assertRaises(ValueError):self.v.command('web',dict(self.d,epoch=self.v.epoch))

    def test_invalid_power(self):
        for p in [float('nan'),2,True,-1]:
            with self.assertRaises(ValueError):self.v.command('web',dict(self.d,throttle=p))
        self.assertEqual(self.v.seq,-1)

    def test_depth(self):
        v=Vessel('uvdms',{})
        v.command('web',dict(self.d,epoch=v.epoch,op='depth',depth=8))
        v.tick(.1,0)
        self.assertGreater(v.model.depth,6)
        v.command('admin',dict(self.d,epoch=v.epoch,op='stop'))
        self.assertEqual(v.model.depth,v.target)

