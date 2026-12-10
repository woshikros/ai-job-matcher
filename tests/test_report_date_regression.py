from datetime import date
import json
from unittest.mock import Mock

from job_matcher import daily_report as report


def test_historical_source_failure_uses_report_date(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    record = Mock()
    for key, mock in {
        'get_candidate_profile': Mock(return_value={'cities': ['示例城市']}),
        'profile_queries': Mock(return_value=['AI']),
        'get_setting': Mock(return_value='示例履历'),
        'get_excluded_identities': Mock(return_value=(set(), set())),
        'collect_liepin_candidates': Mock(return_value=[]),
        'get_source_health': Mock(return_value={'enabled': True}),
        'search_zhilian_jobs': Mock(side_effect=report.ZhilianReadError('offline', 'NETWORK_ERROR')),
        'save_skill_observations': Mock(),
        'record_source_validation': record,
    }.items():
        monkeypatch.setattr(report, key, mock)
    assert report.collect_report_jobs(report_date_value=date(2020, 1, 2)) == []
    assert record.call_args.args[:2] == ('zhilian', '2020-01-02')
    summary = tmp_path / 'data/collection-cache/2020-01-02/zhilian-collection-summary.json'
    assert json.loads(summary.read_text(encoding='utf-8'))['stopped']
