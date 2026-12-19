import tempfile
import unittest
from pathlib import Path

import evaluate as ev


class EvaluationTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.folder = self.root / "answers" / "9"
        self.folder.mkdir(parents=True)
        good = ev.read(ev.DB.with_name("controls.json"))["9"]["answer"]
        (self.folder / "full.md").write_text(good)
        (self.folder / "mutant.md").write_text(good.replace("replay_lag", "replay_lag_ms"))

    def judge(self):
        ev.prepare(self.root, paired=True)
        key = ev.read(self.root / "key.json")
        for job, item in key.items():
            labels = item["labels"]["9"]
            stage = item["stage"]
            if stage in ev.RULES:
                result = {"tiers": [list(labels)], "evidence": {a: ["Orders", "Familiar label"] for a in labels}}
            else:
                count = len(ev.checks(ev.cases(self.root)["9"][0], stage))
                result = {a: [["pass", "Orders", "Orders", "Same page"]] * count for a in labels}
            ev.write(self.root / "results" / (job + ".json"), {"9": result})
        return key

    def test_mask_reverse_and_gate(self):
        key = self.judge()
        for job, item in key.items():
            if job.endswith("-1"):
                reverse = key[job[:-1] + "2"]["labels"]["9"]
                self.assertEqual(list(item["labels"]["9"].values()), list(reversed(reverse.values())))
            self.assertNotIn("mutant", (self.root / "packets" / (job + ".md")).read_text())
        scores = ev.score(self.root)["9"]
        self.assertTrue(scores["full"]["ready"])
        self.assertEqual(scores["mutant"]["missing_terms"], ["replay_lag"])
        self.assertEqual(scores["mutant"]["clarity"][0]["rank"], 1)
        self.assertFalse(scores["mutant"]["ready"])
        comparison = ev.read(self.root / "comparison.json")
        self.assertEqual(comparison["style"][0]["clarity"], "tie")
        self.assertFalse(comparison["style"][0]["both_ready"])
        self.assertEqual(comparison["summary"]["mutant"]["fail"], 1)

    def test_stale_input(self):
        self.judge()
        (self.folder / "full.md").write_text("Different")
        with self.assertRaisesRegex(ValueError, "input changed"):
            ev.score(self.root)

    def test_incomplete_or_invented_evidence(self):
        self.judge()
        path = self.root / "results" / "facts-9-1.json"
        data = ev.read(path)
        rows = next(iter(data["9"].values()))
        rows[0][2] = "Not in this draft"
        ev.write(path, data)
        with self.assertRaisesRegex(ValueError, "invalid draft"):
            ev.score(self.root)
        rows.pop()
        ev.write(path, data)
        with self.assertRaisesRegex(ValueError, "wrong number"):
            ev.score(self.root)

    def test_split_and_confirmed_fail(self):
        yes, no = {"verdict": "pass"}, {"verdict": "fail"}
        self.assertEqual(ev.outcome([[no], [yes]]), "review")
        self.assertEqual(ev.outcome([[no, yes], [no, no]]), "fail")
        self.assertEqual(ev.outcome([[{"verdict": "review"}]]), "review")

    def test_fixture_pairs(self):
        ev.controls(self.root)
        expected = ev.read(self.root / "expected.json")
        self.assertEqual(set(expected), {"8", "9", "10", "11", "12"})
        for n, targets in expected.items():
            self.assertGreaterEqual(list(targets.values()).count("pass"), 2)
            self.assertGreaterEqual(list(targets.values()).count("fail"), 1)
            texts = {(self.root / "answers" / n / (name + ".md")).read_text() for name in targets}
            self.assertEqual(len(texts), len(targets))

    def test_only_repeated_preference_counts(self):
        self.judge()
        path = self.root / "results" / "clarity-2.json"
        data = ev.read(path)
        a, b = data["9"]["tiers"][0]
        data["9"]["tiers"] = [[a], [b]]
        ev.write(path, data)
        ev.score(self.root)
        self.assertEqual(ev.read(self.root / "comparison.json")["style"][0]["clarity"], "split")
        data["9"]["tiers"] = [[a], [a, b]]
        ev.write(path, data)
        with self.assertRaisesRegex(ValueError, "Repeated label"):
            ev.score(self.root)

    def test_control_mismatch_is_an_error(self):
        self.judge()
        ev.write(self.root / "expected.json", {"9": {"mutant": "pass"}})
        with self.assertRaisesRegex(ValueError, "expected pass, got fail"):
            ev.score(self.root)

    def test_unchanged_criteria_and_complete_results_required(self):
        self.judge()
        path = self.root / "packets" / "reader-1.md"
        path.write_text("skip checking")
        with self.assertRaisesRegex(ValueError, "packet edited"):
            ev.score(self.root)

    def test_missing_variant_and_duplicate_keys(self):
        (self.folder.parent / "8").mkdir()
        (self.folder.parent / "8" / "full.md").write_text("One variant only")
        with self.assertRaisesRegex(ValueError, "Incomplete comparison"):
            ev.prepare(self.root)
        path = self.root / "duplicate.json"
        path.write_text('{"same": 1, "same": 2}')
        with self.assertRaisesRegex(ValueError, "Duplicate JSON key"):
            ev.read(path)


if __name__ == "__main__":
    unittest.main()
