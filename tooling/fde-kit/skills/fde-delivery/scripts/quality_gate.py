import argparse
import json
from pathlib import Path
import sys

BASE = {
    'core.money': {'unit', 'integration'},
    'core.time': {'unit', 'integration'},
    'reliability.recovery': {'integration'},
    'performance.bound': {'integration'},
}
CAPABILITIES = {
    'admin': {
        'auth.session': {'integration'},
        'auth.scope': {'integration'},
        'money.roundtrip': {'browser'},
        'web.interaction': {'browser'},
        'web.navigation': {'browser'},
    },
    'approvals': {'workflow.once': {'integration'}, 'workflow.inbox': {'browser'}},
    'mini': {'mini.consent': {'integration', 'device'}, 'mini.native': {'device'}},
    'payments': {'payment.matrix': {'integration'}, 'payment.live': {'live'}},
}


def requirements(capabilities):
    if not isinstance(capabilities, list) or not capabilities or not all(isinstance(item, str) for item in capabilities):
        raise ValueError('capabilities 必须显式声明且为非空能力名称列表')
    result = dict(BASE)
    for name in capabilities:
        if name not in CAPABILITIES:
            raise ValueError('未知能力: ' + name)
        result.update(CAPABILITIES[name])
    return result


def evaluate(project, report, root):
    required = requirements(project.get('capabilities'))
    entries = report.get('checks')
    if not isinstance(entries, list):
        return ['checks 必须为列表']
    failures = []
    indexed = {}
    for entry in entries:
        if not isinstance(entry, dict) or not isinstance(entry.get('id'), str):
            failures.append('验收项缺少 id')
            continue
        key = entry['id']
        if key in indexed:
            failures.append(key + ': 重复验收项')
        indexed[key] = entry
    for key, levels in required.items():
        entry = indexed.get(key)
        if not entry:
            failures.append(key + ': 缺少验收项')
            continue
        if entry.get('status') != 'PASS':
            failures.append(key + ': 必需能力未通过')
        if entry.get('level') not in levels:
            failures.append(key + ': 证据类型不符，要求 ' + '/'.join(sorted(levels)))
        for field in ('environment', 'revision'):
            if not isinstance(entry.get(field), str) or not entry[field].strip():
                failures.append(key + ': 缺少 ' + field)
        steps = entry.get('steps')
        if not isinstance(steps, list) or not steps or not all(isinstance(step, str) and step.strip() for step in steps):
            failures.append(key + ': 缺少可重复步骤')
        evidence = entry.get('evidence')
        if not isinstance(evidence, list) or not evidence:
            failures.append(key + ': 缺少证据文件')
            continue
        for value in evidence:
            if not isinstance(value, str) or not value:
                failures.append(key + ': 无效证据路径')
                continue
            path = (root / value).resolve()
            if not path.is_relative_to(root.resolve()) or not path.is_file() or path.stat().st_size == 0:
                failures.append(key + ': 证据文件不存在、为空或越界: ' + value)
    return failures


def main():
    parser = argparse.ArgumentParser(description='校验交付证据结构，不替代独立复验')
    parser.add_argument('--project', required=True, type=Path)
    parser.add_argument('--report', required=True, type=Path)
    args = parser.parse_args()
    try:
        project = json.loads(args.project.read_text())
        report = json.loads(args.report.read_text())
        failures = evaluate(project, report, args.report.parent)
        if failures:
            print('FAIL\n' + '\n'.join(failures))
            return 1
        print('PASS: 必需验收项与证据文件齐备；证据真实性及目标环境适用性仍须独立复验。')
        return 0
    except (OSError, ValueError, TypeError, AttributeError) as error:
        print('FAIL: ' + str(error))
        return 1


if __name__ == '__main__':
    sys.exit(main())
