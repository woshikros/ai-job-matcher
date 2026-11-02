import tempfile
import unittest
from pathlib import Path
from job_matcher.source_attempts import read_record, save_summary, outcome


class SourceAttemptTests(unittest.TestCase):
    def test_recovery_preserves_first_failure_and_distinguishes_partial(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'summary.json'
            save_summary(path, {'not_read':4, 'summary':'example timeout'})
            save_summary(path, {'not_read':0, 'failures':1, 'summary':'example missing description'})
            result = read_record(path)
            self.assertEqual(result['first_attempt']['status'],'中断')
            self.assertEqual(outcome(result),'完成，有单岗缺失')
            save_summary(path, {'complete':10, 'summary':'example complete'})
            self.assertEqual(outcome(read_record(path)),'完成')
            self.assertEqual(read_record(path)['first_attempt']['error'],'example timeout')
