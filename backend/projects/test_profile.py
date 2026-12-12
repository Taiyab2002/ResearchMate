import os
import shutil
import tempfile

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework.test import APITestCase

from .models import UserProfile

TMP_MEDIA = tempfile.mkdtemp(prefix='rm_profile_media_')
PNG = (b"\x89PNG\r\n\x1a\n" + b"\x00" * 40)
JPG = (b"\xff\xd8\xff\xe0" + b"\x00" * 40)


@override_settings(MEDIA_ROOT=TMP_MEDIA)
class ProfileTests(APITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TMP_MEDIA, ignore_errors=True)

    def setUp(self):
        self.user = User.objects.create_user(username='sara', password='OldPass12345', email='sara@example.com')
        self.other = User.objects.create_user(username='omar', password='OtherPass123', email='omar@example.com')
        self.client.force_authenticate(self.user)

    def test_update_personal_info_is_saved_and_returned(self):
        r = self.client.patch('/api/profile/', {
            'full_name': 'Sara Ahmed', 'university': 'BUET', 'department': 'CSE',
            'occupation_type': 'student', 'student_id': '2005123', 'study_level': 'Undergraduate',
        }, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        again = self.client.get('/api/profile/').data
        self.assertEqual((again['full_name'], again['university'], again['student_id'], again['study_level']),
                         ('Sara Ahmed', 'BUET', '2005123', 'Undergraduate'))

    def test_non_student_uses_profession_and_student_fields_are_cleared(self):
        self.client.patch('/api/profile/', {'occupation_type': 'student', 'student_id': '77', 'study_level': 'PhD'}, format='json')
        r = self.client.patch('/api/profile/', {'occupation_type': 'professional', 'occupation_title': 'Data Analyst'}, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data['occupation_title'], 'Data Analyst')
        self.assertEqual((r.data['student_id'], r.data['study_level']), ('', ''))
        back = self.client.patch('/api/profile/', {'occupation_type': 'student', 'student_id': '88'}, format='json')
        self.assertEqual((back.data['student_id'], back.data['occupation_title']), ('88', ''))

    def test_email_can_be_changed_but_not_to_someone_elses(self):
        ok = self.client.patch('/api/profile/', {'email': 'new@example.com'}, format='json')
        self.assertEqual(ok.status_code, 200, ok.data)
        self.assertEqual(self.client.get('/api/profile/').data['email'], 'new@example.com')
        self.user.refresh_from_db()
        self.assertEqual(self.user.email, 'new@example.com')
        clash = self.client.patch('/api/profile/', {'email': 'OMAR@example.com'}, format='json')
        self.assertEqual(clash.status_code, 400)
        self.assertIn('email', clash.data)

    def test_avatar_upload_replace_serve_and_remove(self):
        up = self.client.patch('/api/profile/', {'avatar': SimpleUploadedFile('me.png', PNG, content_type='image/png')}, format='multipart')
        self.assertEqual(up.status_code, 200, up.data)
        self.assertTrue(up.data['avatar_url'])
        first = UserProfile.objects.get(user=self.user).avatar.path
        self.assertTrue(os.path.exists(first))
        served = self.client.get('/api/profile/avatar/')
        self.assertEqual(served.status_code, 200)
        self.assertEqual(served['Content-Type'], 'image/png')
        self.assertEqual(b''.join(served.streaming_content), PNG)

        rep = self.client.patch('/api/profile/', {'avatar': SimpleUploadedFile('x.jpg', JPG, content_type='image/jpeg')}, format='multipart')
        self.assertEqual(rep.status_code, 200)
        second = UserProfile.objects.get(user=self.user).avatar.path
        self.assertNotEqual(first, second)
        self.assertFalse(os.path.exists(first), 'old picture file should be deleted')
        self.assertEqual(self.client.get('/api/profile/avatar/')['Content-Type'], 'image/jpeg')

        rm = self.client.patch('/api/profile/', {'remove_avatar': True}, format='multipart')
        self.assertEqual(rm.status_code, 200)
        self.assertIsNone(rm.data['avatar_url'])
        self.assertFalse(os.path.exists(second))
        self.assertEqual(self.client.get('/api/profile/avatar/').status_code, 404)

    def test_avatar_rejects_non_images_and_big_files(self):
        fake = self.client.patch('/api/profile/', {'avatar': SimpleUploadedFile('evil.png', b'<script>alert(1)</script>', content_type='image/png')}, format='multipart')
        self.assertEqual(fake.status_code, 400)
        big = self.client.patch('/api/profile/', {'avatar': SimpleUploadedFile('big.png', PNG + b'0' * (3 * 1024 * 1024), content_type='image/png')}, format='multipart')
        self.assertEqual(big.status_code, 400)
        self.assertEqual(self.client.get('/api/profile/').data['avatar_url'], None)

    def test_avatars_are_private_to_their_owner(self):
        self.client.patch('/api/profile/', {'avatar': SimpleUploadedFile('me.png', PNG, content_type='image/png')}, format='multipart')
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get('/api/profile/avatar/').status_code, 404)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get('/api/profile/avatar/').status_code, 401)

    def test_change_password(self):
        bad = self.client.post('/api/profile/change-password/', {'current_password': 'nope', 'new_password': 'BrandNewPass99'}, format='json')
        self.assertEqual(bad.status_code, 400)
        weak = self.client.post('/api/profile/change-password/', {'current_password': 'OldPass12345', 'new_password': '12345678'}, format='json')
        self.assertEqual(weak.status_code, 400)
        same = self.client.post('/api/profile/change-password/', {'current_password': 'OldPass12345', 'new_password': 'OldPass12345'}, format='json')
        self.assertEqual(same.status_code, 400)
        ok = self.client.post('/api/profile/change-password/', {'current_password': 'OldPass12345', 'new_password': 'BrandNewPass99'}, format='json')
        self.assertEqual(ok.status_code, 200, ok.data)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.post('/api/login/', {'username': 'sara', 'password': 'OldPass12345'}, format='json').status_code, 401)
        self.assertEqual(self.client.post('/api/login/', {'username': 'sara', 'password': 'BrandNewPass99'}, format='json').status_code, 200)
