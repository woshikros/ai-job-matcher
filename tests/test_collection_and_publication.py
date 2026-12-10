from datetime import date
import json
import os
from pathlib import Path
import threading
from unittest.mock import Mock, patch

import pytest

from job_matcher import daily_report as report, publication, runtime_files, storage
from job_matcher.daily_cache import CachedReads
from job_matcher.job_safety import detail_content_issue
from job_matcher.zhilian_client import ZhilianReadError


def test_liepin_detail_plan_cannot_be_refilled(tmp_path):
    cache = CachedReads(tmp_path / 'liepin.json')
    candidates = [{'jobId': f'liepin:{i}'} for i in range(100)]
    picked = report.liepin_daily_detail_selection(candidates[:1] + candidates, cache)
    assert [x['jobId'] for x in picked] == [f'liepin:{i}' for i in range(60)]
    assert report.liepin_daily_detail_selection(candidates[60:], cache) == picked
    path = tmp_path / 'liepin-detail-selection.json'
    path.write_text(json.dumps({'candidates': picked + picked[:1]}))
    with pytest.raises(ValueError, match='无效'):
        report.liepin_daily_detail_selection(candidates[60:], cache)


def test_zhilian_keeps_embedded_bodies_after_later_search_failure(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    day = date(2040, 1, 4)
    card = {'jobId': 'zhilian:sample', 'sourceJobId': 'sample', 'jobName': 'AI实施',
            'salary': '20-35K', 'embeddedDetail': '岗位职责：分析客户需求，配置工作流并参与业务验收。' * 8}
    scorer = Mock(return_value=Mock(job_id=card['jobId'], fingerprint='demo'))
    search = Mock(side_effect=[[card], ZhilianReadError('network interrupted', 'NETWORK_ERROR')])
    provider_detail = Mock(side_effect=AssertionError('must not retry after error'))
    mark_source = Mock()
    for key, mock in {
        'get_candidate_profile': Mock(return_value={'cities': ['示例城市']}),
        'get_setting': Mock(return_value='示例履历'),
        'profile_queries': Mock(return_value=['AI实施']),
        'get_excluded_identities': Mock(return_value=(set(), set())),
        'collect_liepin_candidates': Mock(return_value=[]),
        'get_source_health': Mock(return_value={'enabled': True}),
        'search_zhilian_jobs': search,
        'fetch_zhilian_detail': provider_detail,
        '_score': scorer,
        'mark_cross_platform_duplicates': lambda x: x,
        '_deduplicate_results': lambda x: x,
        'build_skill_observations': Mock(return_value=[]),
        'save_skill_observations': Mock(),
        'record_source_validation': mark_source,
    }.items():
        monkeypatch.setattr(report, key, mock)
    assert report.collect_report_jobs(report_date_value=day) == [scorer.return_value]
    assert search.call_count == 2
    provider_detail.assert_not_called()
    assert mark_source.call_args.args[2]['passed'] is False
    assert mark_source.call_args.args[2]['detail_success'] == 1


def test_recommendation_footer_cannot_supply_missing_job_duties():
    promoted = 'AI方案工程师 / 示例公司 / 示例城区\n' * 5
    assert detail_content_issue(promoted + '推荐职位\n岗位职责：' + '负责需求调研与方案实施。' * 12)
    assert not detail_content_issue('岗位职责：' + '负责需求调研与方案实施。' * 12 + '\n推荐职位')


def test_publication_rolls_back_files_and_database_if_second_write_fails(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, 'DATA_DIR', tmp_path / 'data')
    monkeypatch.setattr(storage, 'DB_PATH', tmp_path / 'data' / 'test.db')
    day = '2040-01-04'
    target = tmp_path / 'report.html'
    publication.publish(day, target, 'original report', [], [])
    html_before, json_before = target.read_bytes(), target.with_suffix('.json').read_bytes()
    db_before = storage.get_report_summary(day)
    install = publication._install
    calls = []

    def fail_once(source, dest):
        calls.append(dest)
        if len(calls) == 2:
            raise OSError('simulated disk failure')
        return install(source, dest)

    with patch.object(publication, '_install', side_effect=fail_once):
        with pytest.raises(OSError, match='simulated disk failure'):
            publication.publish(day, target, 'replacement report', [], [])
    assert target.read_bytes() == html_before
    assert target.with_suffix('.json').read_bytes() == json_before
    assert storage.get_report_summary(day) == db_before
    assert not list((storage.DATA_DIR / 'publications').glob('*/journal.json'))


@pytest.mark.skipif(os.name != 'nt', reason='Windows file sharing semantics')
def test_atomic_save_waits_for_a_reader_to_release_file(tmp_path):
    target = tmp_path / 'report.json'
    runtime_files.atomic_json(target, {'before': 1})
    with target.open() as reader:
        future = threading.Event()
        errors = []

        def save():
            try:
                runtime_files.atomic_json(target, {'after': 2})
            except OSError as exc:
                errors.append(exc)
            finally:
                future.set()

        worker = threading.Thread(target=save)
        worker.start()
        assert not future.wait(0.12)
        assert json.load(reader) == {'before': 1}
    worker.join(3)
    assert not worker.is_alive()
    assert not errors
    assert json.loads(target.read_text()) == {'after': 2}
