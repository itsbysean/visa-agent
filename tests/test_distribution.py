import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from tools.build_site import PROJECT_FILES, SKILL_FILES, zip_public_files


class DistributionTest(unittest.TestCase):
    def test_only_public_files_are_packaged(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            for name in (*PROJECT_FILES, 'students/case-001/student.json', 'visas/work/plan.json',
                         'website/private.json', 'skills/visa-agent/examples/private/plan.json',
                         'skills/visa-agent/.history/backup/student.json'):
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.touch()
            for source, files in [(root, PROJECT_FILES), (root / 'skills/visa-agent', SKILL_FILES)]:
                output = root / 'bundle.zip'
                zip_public_files(source, output, files)
                with ZipFile(output) as archive:
                    self.assertEqual(archive.namelist(), [f'visa-agent/{name}' for name in files])
                    self.assertFalse(any(part in name for name in archive.namelist()
                                         for part in ('students/', 'visas/', 'private', '.history/')))
            self.assertIn('scripts/visa_case.cjs', SKILL_FILES)

    def test_rejects_symlinks_to_private_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            (root / 'private').touch()
            (root / 'README.md').symlink_to(root / 'private')
            with self.assertRaises(ValueError):
                zip_public_files(root, root / 'bundle.zip', ['README.md'])
