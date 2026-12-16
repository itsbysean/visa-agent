#!/usr/bin/env python3
"""Build the static GitHub Pages website, synthetic demo and downloadable bundles."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / 'skills/visa-agent'
CASE_SCRIPT = SKILL / 'scripts/visa_case.cjs'


# Package only public files. Cases can be stored under any directory name.
SKILL_FILES = (
    'SKILL.md', 'examples/applicant.json', 'examples/plan.json',
    'references/data-contract.md', 'references/new-zealand.md', 'references/research.md',
    'scripts/visa_case.cjs', 'templates/dashboard.html',
)
SITE_FILES = ('favicon.svg', 'journey.svg', 'purposes.svg', 'inter.woff2', 'inter-license.txt',
               'index.html', 'site-config.js', 'site.js', 'styles.css', 'translations.js')
PROJECT_FILES = (
    '.github/workflows/pages.yml', '.github/workflows/verify.yml', '.gitignore',
    '.openai/hosting.json', 'LICENSE', 'README.md', 'docs/PUBLISHING.md', 'docs/verification.md',
    'package-lock.json', 'package.json', 'playwright.config.js', 'tests/browser/site.spec.js',
    'tests/cases.test.cjs', 'tests/site-dom.test.cjs', 'tests/test_distribution.py', 'tools/build_site.py',
    *(f'skills/visa-agent/{name}' for name in SKILL_FILES),
    *(f'website/{name}' for name in SITE_FILES),
)


def zip_public_files(source, output, files):
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
        for name in files:
            path = source / name
            if path.resolve() != path or not path.is_file():
                raise ValueError(f'Expected a regular public file: {name}')
            archive.write(path, f'visa-agent/{name}')


def embed_demo(page, language):
    # Use only the bundled synthetic case. Keep standalone case files independent.
    style = page.split('<style>', 1)[1].split('</style>', 1)[0].replace(':root', ':host')
    body = page.split('<body>', 1)[1].split('</body>', 1)[0]
    return f'<template id="sample-{language}"><style>{style}</style>{body}</template>'


def version_assets(output):
    # Include nested font and artwork URLs before computing the stylesheet version.
    for name in ('styles.css', 'index.html'):
        path = output / name
        content = path.read_text(encoding='utf-8')
        for asset in SITE_FILES:
            ref = f'./{asset}"'
            if ref in content:
                digest = sha256((output / asset).read_bytes()).hexdigest()[:12]
                content = content.replace(ref, f'./{asset}?v={digest}"')
        path.write_text(content, encoding='utf-8')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repository', default='', help='Actual public GitHub owner/repository (optional)')
    args = parser.parse_args()
    if args.repository and not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_.-]+', args.repository):
        parser.error('Use owner/repository format')
    if args.repository.endswith(('/.', '/..')):
        parser.error('Invalid repository name')
    output = ROOT / 'dist'
    output.mkdir(exist_ok=True)
    for name in SITE_FILES:
        shutil.copy2(ROOT / 'website' / name, output / name)
    (output / '.nojekyll').touch()
    (output / 'site-config.js').write_text('window.VISA_AGENT_CONFIG = ' + json.dumps({'repository': args.repository}) + ';\n', encoding='utf-8')
    applicant = json.loads((SKILL / 'examples/applicant.json').read_text(encoding='utf-8'))
    plan = json.loads((SKILL / 'examples/plan.json').read_text(encoding='utf-8'))
    plan['tasks'][0]['status'] = 'done'
    plan['tasks'][0]['notes'] = ['Synthetic demo: the applicant reported that the school and course are confirmed.']
    plan['tasks'][1].update(verification='needs_review', evidence=[{
        'source_id': 'inz-discovery',
        'supports': 'Starting point for official research. Visa requirements have not been checked in this sample.',
    }])
    # Show how a suggested date looks without presenting it as an official deadline.
    plan['tasks'][2].update(due_on='2027-02-15', due_kind='recommended', depends_on=['confirm-course'])
    plan['tasks'][2]['details'] = 'List accommodation and transport options. Wait for confirmed dates and conditions before booking.'
    plan['tasks'][2]['due_basis'] = {'evidence': 'Fictional planning target for comparing arrival options.'}
    translations = (ROOT / 'website/translations.js').read_text(encoding='utf-8')
    locales = json.loads(translations.removeprefix('window.VISA_AGENT_LOCALES = ').removesuffix(';\n'))
    samples = []
    for language, locale in locales.items():
        localized_applicant = json.loads(json.dumps(applicant))
        localized_plan = json.loads(json.dumps(plan))
        if language != 'en':
            demo_text = locale['demo']
            localized_applicant.update(language=language, display_name=demo_text['name'], destination=demo_text['destination'], purpose=demo_text['purpose'], age_band=demo_text['age'])
            localized_plan['ui'] = demo_text['ui']
            localized_plan['sources'][0]['title'] = demo_text['source']
            localized_plan['tasks'][1]['evidence'][0]['supports'] = demo_text['visa_evidence']
            localized_plan['open_questions'] = [demo_text[f'question{i}'] for i in range(1, 4)]
            for i, task in enumerate(localized_plan['tasks'], 1):
                task.update(phase=demo_text[f'phase{i}'], title=demo_text[f'title{i}'], details=demo_text[f'details{i}'])
            localized_plan['tasks'][2]['due_basis'] = {'evidence': demo_text['arrival_due_basis']}
            localized_plan['tasks'][0]['notes'] = [demo_text['note']]
        demo = output / 'demos/nz-study'
        if language != 'en':
            demo = demo / language
        demo.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory() as temp:
            drafts = Path(temp)
            applicant_file = drafts / 'applicant.json'
            plan_file = drafts / 'plan.json'
            applicant_file.write_text(json.dumps(localized_applicant, ensure_ascii=False), encoding='utf-8')
            plan_file.write_text(json.dumps(localized_plan, ensure_ascii=False), encoding='utf-8')
            subprocess.run([
                'node', str(CASE_SCRIPT), 'create', '--root', temp, '--case-id', 'nz-study-demo',
                '--applicant', str(applicant_file), '--plan', str(plan_file),
            ], check=True, stdout=subprocess.DEVNULL)
            for file in (drafts / 'nz-study-demo').iterdir():
                shutil.copy2(file, demo / file.name)
        samples.append(embed_demo((demo / 'index.html').read_text(encoding='utf-8'), language))
    homepage = output / 'index.html'
    html = homepage.read_text(encoding='utf-8')
    homepage.write_text(html.replace('<!-- demo-templates -->', '\n'.join(samples)), encoding='utf-8')
    version_assets(output)
    downloads = output / 'downloads'
    downloads.mkdir(exist_ok=True)
    zip_public_files(SKILL, downloads / 'visa-agent-skill.zip', SKILL_FILES)
    zip_public_files(ROOT, downloads / 'visa-agent.zip', PROJECT_FILES)
    print(output / 'index.html')


if __name__ == '__main__':
    main()
