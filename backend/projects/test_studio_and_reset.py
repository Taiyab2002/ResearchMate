import re
import shutil
import tempfile

from django.contrib.auth.models import User
from django.core import mail
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework.test import APITestCase

from .models import Project, ResearchTopic, UploadedPaperFile
from .test_paper_scan import PAPER

TMP = tempfile.mkdtemp(prefix='rm_misc_media_')


class TopicAndComparisonTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='a', password='StrongPass123')
        self.other = User.objects.create_user(username='b', password='StrongPass123')
        self.client.force_authenticate(self.user)
        self.p1 = Project.objects.create(title='P1', owner=self.user)
        self.p2 = Project.objects.create(title='P2', owner=self.user)
        self.foreign = Project.objects.create(title='Theirs', owner=self.other)

    def test_topics_start_empty_and_are_scoped_by_project(self):
        self.assertEqual(self.client.get(f'/api/topics/?project={self.p1.id}').data, [])
        root = self.client.post('/api/topics/', {'project': self.p1.id, 'name': 'Machine learning', 'gap': 'Low-resource settings?'}, format='json')
        self.assertEqual(root.status_code, 201, root.data)
        child = self.client.post('/api/topics/', {'project': self.p1.id, 'name': 'Transformers', 'parent': root.data['id']}, format='json')
        self.assertEqual(child.status_code, 201, child.data)
        self.client.post('/api/topics/', {'project': self.p2.id, 'name': 'Other project topic'}, format='json')
        self.assertEqual(len(self.client.get(f'/api/topics/?project={self.p1.id}').data), 2)
        self.assertEqual(len(self.client.get(f'/api/topics/?project={self.p2.id}').data), 1)

    def test_topic_rules(self):
        a = self.client.post('/api/topics/', {'project': self.p1.id, 'name': 'A'}, format='json').data
        b = self.client.post('/api/topics/', {'project': self.p2.id, 'name': 'B'}, format='json').data
        cross = self.client.post('/api/topics/', {'project': self.p1.id, 'name': 'C', 'parent': b['id']}, format='json')
        self.assertEqual(cross.status_code, 400)
        selfp = self.client.patch(f"/api/topics/{a['id']}/", {'parent': a['id']}, format='json')
        self.assertEqual(selfp.status_code, 400)
        foreign = self.client.post('/api/topics/', {'project': self.foreign.id, 'name': 'X'}, format='json')
        self.assertEqual(foreign.status_code, 400)
        upd = self.client.patch(f"/api/topics/{a['id']}/", {'gap': 'New question'}, format='json')
        self.assertEqual(upd.data['gap'], 'New question')

    def test_deleting_a_parent_keeps_children_as_roots(self):
        a = self.client.post('/api/topics/', {'project': self.p1.id, 'name': 'A'}, format='json').data
        b = self.client.post('/api/topics/', {'project': self.p1.id, 'name': 'B', 'parent': a['id']}, format='json').data
        self.assertEqual(self.client.delete(f"/api/topics/{a['id']}/").status_code, 204)
        self.assertIsNone(ResearchTopic.objects.get(pk=b['id']).parent)

    def test_comparison_rows_crud_and_privacy(self):
        row = self.client.post('/api/comparison/', {'project': self.p1.id, 'title': 'Paper X', 'method': 'Survey'}, format='json')
        self.assertEqual(row.status_code, 201, row.data)
        upd = self.client.patch(f"/api/comparison/{row.data['id']}/", {'finding': 'Positive effect'}, format='json')
        self.assertEqual(upd.data['finding'], 'Positive effect')
        self.assertEqual(len(self.client.get(f'/api/comparison/?project={self.p1.id}').data), 1)
        self.assertEqual(self.client.get(f'/api/comparison/?project={self.p2.id}').data, [])
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get('/api/comparison/').data, [])
        self.assertEqual(self.client.delete(f"/api/comparison/{row.data['id']}/").status_code, 404)
        self.client.force_authenticate(self.user)
        self.assertEqual(self.client.delete(f"/api/comparison/{row.data['id']}/").status_code, 204)


@override_settings(MEDIA_ROOT=TMP)
class PaperTextTests(APITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TMP, ignore_errors=True)

    def test_paper_text_endpoint_returns_the_scanned_text(self):
        user = User.objects.create_user(username='t', password='StrongPass123')
        self.client.force_authenticate(user)
        project = Project.objects.create(title='P', owner=user)
        r = self.client.post('/api/papers/scan-upload/', {
            'project': project.id, 'file': SimpleUploadedFile('p.pdf', PAPER, content_type='application/pdf')}, format='multipart')
        pid = r.data['paper']['id']
        t = self.client.get(f'/api/papers/{pid}/text/')
        self.assertEqual(t.status_code, 200)
        self.assertTrue(t.data['has_text'])
        self.assertIn('convolutional neural networks', t.data['text'])
        manual = self.client.post('/api/papers/', {'project': project.id, 'title': 'No pdf', 'authors': 'A', 'year': 2020}, format='json')
        self.assertFalse(self.client.get(f"/api/papers/{manual.data['id']}/text/").data['has_text'])


class PasswordResetTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(username='reset_me', password='OldPass12345', email='reset@example.com')

    def test_reset_flow_end_to_end(self):
        r = self.client.post('/api/password-reset/', {'email': 'RESET@example.com'}, format='json')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        link = re.search(r'reset-password\.html\?uid=([^&\s]+)&token=([^\s]+)', mail.outbox[0].body)
        self.assertTrue(link, mail.outbox[0].body)
        uid, token = link.groups()
        weak = self.client.post('/api/password-reset/confirm/', {'uid': uid, 'token': token, 'new_password': '12345678'}, format='json')
        self.assertEqual(weak.status_code, 400)
        ok = self.client.post('/api/password-reset/confirm/', {'uid': uid, 'token': token, 'new_password': 'Fresh-Secret-4242'}, format='json')
        self.assertEqual(ok.status_code, 200, ok.data)
        self.assertEqual(self.client.post('/api/login/', {'username': 'reset_me', 'password': 'Fresh-Secret-4242'}, format='json').status_code, 200)
        again = self.client.post('/api/password-reset/confirm/', {'uid': uid, 'token': token, 'new_password': 'Another-Secret-777'}, format='json')
        self.assertEqual(again.status_code, 400, 'a reset link must work only once')

    def test_unknown_email_gets_the_same_answer_and_no_mail(self):
        a = self.client.post('/api/password-reset/', {'email': 'nobody@example.com'}, format='json')
        b = self.client.post('/api/password-reset/', {'email': 'reset@example.com'}, format='json')
        self.assertEqual(a.status_code, b.status_code)
        self.assertEqual(a.data, b.data)
        self.assertEqual(len(mail.outbox), 1)

    def test_bad_token_and_missing_email_rejected(self):
        self.assertEqual(self.client.post('/api/password-reset/confirm/', {'uid': 'xx', 'token': 'bad', 'new_password': 'Fresh-Secret-4242'}, format='json').status_code, 400)
        self.assertEqual(self.client.post('/api/password-reset/', {}, format='json').status_code, 400)
