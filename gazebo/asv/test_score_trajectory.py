import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


SCORER = Path(__file__).with_name("score_trajectory.py")
RECONSTRUCTION = "gazebo_planar_3dof_reconstruction"


def course():
    return {
        "route": {"finish": [0, 10]},
        "hull": {"half_length_m": .8, "half_width_m": .6},
        "criteria": {"deadline_s": 540, "min_clearance_m": 2,
                     "finish_radius_m": 1, "max_sample_gap_s": .5},
        "finish_gate": ["West", "East"],
        "obstacles": [{"name": "West", "center_enu": [-10, 0], "radius_m": 1},
                      {"name": "East", "center_enu": [10, 0], "radius_m": 1}],
    }


def trace(samples, solver=RECONSTRUCTION, start=0, end=None):
    return [
        {"kind": "run_start", "solver": solver, "sim_time_s": start},
        *({"kind": "sample", "sim_time_s": t + start, "east_m": x, "north_m": y}
          for t, x, y in samples),
        {"kind": "run_end", "sim_time_s": samples[-1][0] + start if end is None else end},
    ]


def deadline_samples(delay=0):
    return ([(i / 2, 0, -6) for i in range(1078)]
            + [(538.75 + delay, 0, -2), (539.25 + delay, 0, 2),
               (539.75 + delay, 0, 8), (540.25 + delay, 0, 10)])


class ScoreRunTests(unittest.TestCase):
    def score(self, evidence, config=None):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            course_file, trace_file, report_file = (root / name for name in
                                                     ("harbor_course.json", "trajectory.jsonl", "report.json"))
            course_file.write_text(json.dumps(course() if config is None else config), encoding="utf-8")
            trace_file.write_text("\n".join(map(json.dumps, evidence)) + "\n", encoding="utf-8")
            result = subprocess.run(
                [sys.executable, str(SCORER), "--course", str(course_file),
                 "--trace", str(trace_file), "--report", str(report_file)],
                capture_output=True, text=True, check=False,
            )
            self.assertTrue(result.stdout, result.stderr)
            report = json.loads(result.stdout)
            self.assertEqual(report, json.loads(report_file.read_text(encoding="utf-8")))
            return result.returncode, report

    def test_exact_deadline_uses_interpolated_elapsed_simulation_time(self):
        config = course()
        config["finish_gate"].reverse()
        code, report = self.score(trace(deadline_samples(), start=128), config)
        self.assertEqual((code, report["status"]), (0, "pass"))
        self.assertEqual(report["gate_crossing_s"], 539)
        self.assertEqual(report["finish_entry_s"], 540)
        self.assertEqual(report["duration_s"], 540.25)

    def test_just_late(self):
        code, report = self.score(trace(deadline_samples(.125)))
        self.assertEqual((code, report["status"]), (1, "fail"))
        self.assertEqual(report["finish_entry_s"], 540.125)
        self.assertEqual(report["reasons"], ["finish_after_deadline"])

    def test_reverse_gate_does_not_count(self):
        code, report = self.score(trace([(0, 0, 12), (.5, 0, 5), (1, 0, -5)]))
        self.assertEqual(code, 1)
        self.assertIsNone(report["gate_crossing_s"])
        self.assertEqual(report["reasons"], ["no_forward_gate_crossing"])

    def test_crossing_outside_gate_does_not_count(self):
        code, report = self.score(trace([(0, 15, -5), (.5, 15, 10), (1, 0, 10)]))
        self.assertEqual(code, 1)
        self.assertEqual(report["reasons"], ["no_forward_gate_crossing"])

    def test_finish_entry_before_gate_does_not_count(self):
        evidence = trace([(0, 0, 15), (.5, 0, -5), (1, 0, 5)])
        code, report = self.score(evidence)
        self.assertEqual(code, 1)
        self.assertEqual(report["gate_crossing_s"], .75)
        self.assertIsNone(report["finish_entry_s"])
        self.assertEqual(report["reasons"], ["no_finish_entry_after_gate"])

    def test_gate_aperture_must_accommodate_whole_hull(self):
        code, report = self.score(trace([(0, 8.5, -5), (.5, 8.5, 10), (1, 0, 10)]))
        self.assertEqual(code, 1)
        self.assertIsNone(report["gate_crossing_s"])
        self.assertIn("no_forward_gate_crossing", report["reasons"])

    def test_continuous_clearance_catches_pass_between_safe_samples(self):
        config = course()
        config["obstacles"].append({"name": "Reef", "center_enu": [3, -5], "radius_m": 1})
        code, report = self.score(trace([(0, 0, -10), (.5, 0, 0), (1, 0, 10)]), config)
        self.assertEqual(code, 1)
        self.assertEqual(report["min_clearance_m"], 1)
        self.assertEqual(report["gate_crossing_s"], .5)
        self.assertEqual(report["reasons"], ["insufficient_clearance"])

    def test_exact_minimum_clearance_passes(self):
        config = course()
        config["obstacles"].append({"name": "Reef", "center_enu": [4, -5], "radius_m": 1})
        code, report = self.score(trace([(0, 0, -10), (.5, 0, 0), (1, 0, 10)]), config)
        self.assertEqual((code, report["min_clearance_m"]), (0, 2))

    def test_bad_sample_timing_is_malformed_evidence(self):
        for label, times, end in [
            ("start gap", [.625, 1], None),
            ("internal gap", [0, .625], None),
            ("terminal gap", [0, .5], 1.125),
            ("duplicate", [.5, .5], None),
            ("backwards", [.5, .25], None),
            ("before start", [-.125, .25], None),
            ("end before sample", [0, .5], .25),
            ("nonfinite", [0, float("inf")], None),
        ]:
            with self.subTest(label=label):
                evidence = trace([(times[0], 0, -5), (times[1], 0, 10)], end=end)
                code, report = self.score(evidence)
                self.assertEqual((code, report["status"]), (2, "malformed"))
                self.assertIsNone(report["finish_entry_s"])

    def test_solver_provenance_does_not_gate_acceptance(self):
        for solver in (RECONSTRUCTION, "independent_planar_solver"):
            with self.subTest(solver=solver):
                code, report = self.score(trace([(0, 0, -5), (.5, 0, 10)], solver=solver))
                self.assertEqual((code, report["status"], report["solver"]), (0, "pass", solver))


if __name__ == "__main__":
    unittest.main()
