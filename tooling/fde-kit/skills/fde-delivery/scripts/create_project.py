import argparse
import fnmatch
import json
from pathlib import Path
import re
import shutil
import sys

EXCLUDED = {'node_modules', 'dist', '.git', '.local', 'coverage', 'test-results', 'playwright-report', '__pycache__', 'evidence'}
PATTERNS = ('*.db', '*.db-*', '*.sqlite*', '*.log', '*.pem', '*.key', '*.p12', '*.pfx', '*.local', '*.pyc')


def excluded(name):
    return name in EXCLUDED or (name.startswith('.env') and name != '.env.example') or any(fnmatch.fnmatch(name, pattern) for pattern in PATTERNS)


CONFIG_FILES = {
    'package.json', 'package-lock.json', 'fde.project.json', 'README.md', '.gitignore', '.env.example',
    'tsconfig.json', 'tsconfig.server.json', 'tsconfig.web.json', 'vite.config.ts', 'playwright.config.ts', 'index.html',
    'miniprogram/package.json', 'miniprogram/package-lock.json', 'miniprogram/tsconfig.json',
    'miniprogram/vite.config.ts', 'miniprogram/index.html', 'miniprogram/.gitignore',
    'miniprogram/src/manifest.json', 'miniprogram/src/pages.json', 'miniprogram/src/deployment.json',
}
SOURCE_DIRS = ('src/', 'scripts/', 'tests/', 'prisma/', 'miniprogram/src/', 'miniprogram/scripts/')
SOURCE_SUFFIXES = {'.ts', '.vue', '.css', '.prisma'}


def source_files(root, base=None):
    base = root if base is None else base
    result = []
    for path in sorted(root.iterdir()):
        if excluded(path.name):
            continue
        if path.is_symlink():
            raise ValueError('模板不得包含符号链接: ' + str(path))
        if path.is_dir():
            result.extend(source_files(path, base))
        elif path.is_file():
            relative = path.relative_to(base).as_posix()
            if relative in CONFIG_FILES or (relative.startswith(SOURCE_DIRS) and path.suffix in SOURCE_SUFFIXES):
                result.append(path)
    return result


def main():
    parser = argparse.ArgumentParser(description='创建独立 FDE 项目，不覆盖已有目录')
    parser.add_argument('--target', required=True, type=Path)
    parser.add_argument('--name', required=True)
    parser.add_argument('--preset', choices=['admin', 'mini-admin'], default='admin')
    parser.add_argument('--template', type=Path, default=Path(__file__).resolve().parents[1] / 'assets/starter')
    args = parser.parse_args()
    try:
        if not re.fullmatch(r'[a-z][a-z0-9-]{1,49}', args.name):
            raise ValueError('项目名须为2至50位小写字母、数字与连字符，并以字母开头')
        if not args.target.is_absolute():
            raise ValueError('目标必须是绝对路径')
        target = args.target.resolve()
        source = args.template.resolve()
        if target.exists() or args.target.is_symlink():
            raise ValueError('目标已存在，拒绝覆盖: ' + str(target))
        if not target.parent.is_dir():
            raise ValueError('目标父目录不存在')
        if not source.is_dir() or target.is_relative_to(source):
            raise ValueError('模板目录无效或目标位于模板内部')
        files = source_files(source)
        package = json.loads((source / 'package.json').read_text())
        project = json.loads((source / 'fde.project.json').read_text())
        package['name'] = args.name
        project['name'] = args.name
        project['capabilities'] = ['admin', 'approvals'] + (['mini'] if args.preset == 'mini-admin' else [])
        replacements = {'package.json': package, 'fde.project.json': project}
        lock = source / 'package-lock.json'
        if lock.is_file():
            lock_data = json.loads(lock.read_text())
            lock_data['name'] = args.name
            if '' in lock_data.get('packages', {}):
                lock_data['packages']['']['name'] = args.name
            replacements['package-lock.json'] = lock_data
        target.mkdir()
        for path in files:
            relative = path.relative_to(source)
            destination = target / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            with destination.open('xb') as output:
                if str(relative) in replacements:
                    output.write((json.dumps(replacements[str(relative)], ensure_ascii=False, indent=2) + '\n').encode())
                else:
                    with path.open('rb') as input_file:
                        shutil.copyfileobj(input_file, output)
        print('已创建: ' + str(target))
        print('运行命令见项目 README；尚未安装依赖、初始化数据库或部署。')
        return 0
    except (OSError, ValueError, TypeError) as error:
        print('创建失败: ' + str(error), file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
