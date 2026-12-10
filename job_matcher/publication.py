"""Recoverable report publication; SQLite decides whether files committed."""
import json
import os
import shutil
import sqlite3
import tempfile
import uuid
from contextlib import closing
from pathlib import Path
from .runtime_files import _replace_when_available, atomic_json, atomic_text, process_lock


def _install(source, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, temp = tempfile.mkstemp(prefix=f'.{target.name}.publish-', dir=target.parent)
    os.close(fd)
    try:
        shutil.copyfile(source, temp)
        _replace_when_available(temp, target)
    finally:
        Path(temp).unlink(missing_ok=True)


def _recover(journal):
    from . import storage
    state = json.loads(journal.read_text(encoding='utf-8'))
    with closing(sqlite3.connect(storage.DB_PATH)) as conn:
        row = conn.execute('SELECT summary FROM daily_reports WHERE report_date=?', (state['date'],)).fetchone()
    committed = row and json.loads(row[0]).get('publication_id') == state['id']
    for item in state['files']:
        target = Path(item['target'])
        source = journal.parent / (item['new'] if committed else item['old'])
        if source.exists(): _install(source, target)
        elif not committed and not item['existed']: target.unlink(missing_ok=True)
    shutil.rmtree(journal.parent)


def recover_publications():
    from . import storage
    with process_lock(storage.DATA_DIR / 'publication.lock'):
        for journal in (storage.DATA_DIR / 'publications').glob('*/journal.json'):
            _recover(journal)


def publish(report_date, output_path, html, payload, source_health):
    from . import storage
    storage.initialize()
    output_path = output_path.resolve()
    if output_path == output_path.with_suffix('.json'):
        raise ValueError('HTML报告路径不能与JSON导出路径相同')
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with process_lock(storage.DATA_DIR / 'publication.lock'):
        root = storage.DATA_DIR / 'publications'
        for journal in root.glob('*/journal.json'): _recover(journal)
        revision = uuid.uuid4().hex
        folder = root / revision
        folder.mkdir(parents=True)
        files = []
        for index, (target, content) in enumerate(((output_path, html), (output_path.with_suffix('.json'), json.dumps(payload, ensure_ascii=False, indent=2)))):
            old, new = f'{index}.old', f'{index}.new'
            existed = target.exists()
            if existed: shutil.copyfile(target, folder / old)
            atomic_text(folder / new, content)
            files.append(dict(target=str(target), existed=existed, old=old, new=new))
        journal = folder / 'journal.json'
        atomic_json(journal, {'date': report_date, 'id': revision, 'files': files})
        def install_files():
            for item in files: _install(folder / item['new'], Path(item['target']))
        try:
            storage.save_daily_report(report_date, str(output_path), payload, source_health,
                                      publication_id=revision, artifact_writer=install_files)
        except BaseException:
            _recover(journal)
            raise
        try:
            shutil.rmtree(folder)
        except OSError:
            pass  # A committed journal can be safely cleaned on the next startup.
