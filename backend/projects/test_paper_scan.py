import os
import shutil
import tempfile

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Paper, Project, UploadedPaperFile

TMP_MEDIA = tempfile.mkdtemp(prefix='rm_test_media_')


def make_pdf(lines):
    """Build a tiny valid PDF. ``lines`` is a list of (text, font_size, y)."""
    content = ''.join(f'BT /F1 {size} Tf 72 {y} Td ({text}) Tj ET\n' for text, size, y in lines)
    objs = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
        f'<< /Length {len(content)} >>\nstream\n{content}endstream',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ]
    out, offsets = '%PDF-1.4\n', []
    for i, body in enumerate(objs, 1):
        offsets.append(len(out.encode('latin-1')))
        out += f'{i} 0 obj\n{body}\nendobj\n'
    xref = len(out.encode('latin-1'))
    out += f'xref\n0 {len(objs) + 1}\n0000000000 65535 f \n'
    out += ''.join(f'{o:010d} 00000 n \n' for o in offsets)
    out += f'trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'
    return out.encode('latin-1')


PAPER = make_pdf([
    ('Neural Networks for Crop Disease Detection', 20, 720),
    ('Amina Rahman, David Lee and Sofia Rossi', 12, 690),
    ('Department of Agriculture, University of Rajshahi', 9, 676),
    ('Abstract', 11, 640),
    ('We train convolutional neural networks to detect crop disease from leaf photographs and report accuracy on field data. '
     'Crop disease detection with neural networks reaches high accuracy.', 10, 625),
    ('Keywords: crop disease; neural networks; computer vision', 10, 590),
    ('Published 2022. DOI 10.5555/cropnet.2022.17', 9, 560),
])
SCANNED = make_pdf([])


@override_settings(MEDIA_ROOT=TMP_MEDIA)
class PaperScanTests(APITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TMP_MEDIA, ignore_errors=True)

    def setUp(self):
        self.user = User.objects.create_user(username='scanner', password='StrongPass123')
        self.other = User.objects.create_user(username='intruder', password='StrongPass123')
        self.client.force_authenticate(self.user)
        self.project = Project.objects.create(title='Crops', owner=self.user)

    def upload(self, data=PAPER, name='crop_paper.pdf', project=None):
        return self.client.post('/api/papers/scan-upload/', {
            'project': (project or self.project).id,
            'file': SimpleUploadedFile(name, data, content_type='application/pdf'),
        }, format='multipart')

    def test_scan_creates_paper_with_detected_details(self):
        r = self.upload()
        self.assertEqual(r.status_code, status.HTTP_201_CREATED, r.data)
        p = r.data['paper']
        self.assertEqual(p['title'], 'Neural Networks for Crop Disease Detection')
        self.assertEqual(p['authors'], 'Amina Rahman, David Lee, Sofia Rossi')
        self.assertEqual(p['year'], 2022)
        self.assertEqual(p['doi'], '10.5555/cropnet.2022.17')
        self.assertIn('neural networks', p['keywords'])
        self.assertTrue(p['has_pdf'])
        self.assertTrue(p['auto_extracted'])
        self.assertIn('title', r.data['scan']['detected'])
        listed = self.client.get('/api/papers/').data
        self.assertEqual(len(listed), 1)
        self.assertTrue(listed[0]['has_pdf'])

    def test_unreadable_details_stay_empty_not_invented(self):
        r = self.upload(SCANNED, 'old_scan_2019.pdf')
        self.assertEqual(r.status_code, status.HTTP_201_CREATED, r.data)
        p = r.data['paper']
        self.assertIsNone(p['year'])
        self.assertEqual(p['authors'], '')
        self.assertEqual(p['title'], 'Old Scan 2019')
        self.assertEqual(r.data['scan']['status'], 'no_text')

    def test_duplicate_pdf_is_rejected(self):
        self.assertEqual(self.upload().status_code, 201)
        again = self.upload(name='copy.pdf')
        self.assertEqual(again.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(Paper.objects.count(), 1)

    def test_delete_paper_removes_pdf_file_and_record(self):
        paper_id = self.upload().data['paper']['id']
        stored = UploadedPaperFile.objects.get(paper_id=paper_id).file.path
        self.assertTrue(os.path.exists(stored))
        r = self.client.delete(f'/api/papers/{paper_id}/')
        self.assertEqual(r.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Paper.objects.filter(id=paper_id).exists())
        self.assertEqual(UploadedPaperFile.objects.count(), 0)
        self.assertFalse(os.path.exists(stored))
        self.assertEqual(self.client.get('/api/papers/').data, [])

    def test_delete_project_removes_its_pdf_files(self):
        self.upload()
        stored = UploadedPaperFile.objects.get().file.path
        self.assertEqual(self.client.delete(f'/api/projects/{self.project.id}/').status_code, 204)
        self.assertEqual(UploadedPaperFile.objects.count(), 0)
        self.assertFalse(os.path.exists(stored))

    def test_rejects_other_users_project_and_non_pdf(self):
        theirs = Project.objects.create(title='Theirs', owner=self.other)
        self.assertEqual(self.upload(project=theirs).status_code, 400)
        bad = self.upload(b'not a pdf at all', 'x.pdf')
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(Paper.objects.count(), 0)

    def test_rescan_refreshes_details_and_papers_are_user_scoped(self):
        paper_id = self.upload().data['paper']['id']
        Paper.objects.filter(id=paper_id).update(title='Wrong title')
        r = self.client.post(f'/api/papers/{paper_id}/rescan/')
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data['paper']['title'], 'Neural Networks for Crop Disease Detection')
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get('/api/papers/').data, [])
        self.assertEqual(self.client.delete(f'/api/papers/{paper_id}/').status_code, 404)
