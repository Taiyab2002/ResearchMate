from datetime import timedelta

from django.contrib.auth.models import User
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import Project, ResearchEvent


class EventProjectFilterTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="event_owner", password="StrongPass123")
        self.other = User.objects.create_user(username="other_owner", password="StrongPass123")
        self.client.force_authenticate(self.user)
        self.p1 = Project.objects.create(title="Project One", owner=self.user)
        self.p2 = Project.objects.create(title="Project Two", owner=self.user)
        self.foreign = Project.objects.create(title="Foreign Project", owner=self.other)
        due = timezone.now() + timedelta(days=1)
        ResearchEvent.objects.create(owner=self.user, project=self.p1, title="Event One", due_at=due)
        ResearchEvent.objects.create(owner=self.user, project=self.p2, title="Event Two", due_at=due)
        ResearchEvent.objects.create(owner=self.other, project=self.foreign, title="Foreign Event", due_at=due)

    def test_events_can_be_filtered_by_owned_project(self):
        response = self.client.get(f"/api/events/?project={self.p1.id}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item["title"] for item in response.data], ["Event One"])

    def test_invalid_or_foreign_project_filter_returns_empty(self):
        self.assertEqual(self.client.get("/api/events/?project=not-a-number").data, [])
        self.assertEqual(self.client.get(f"/api/events/?project={self.foreign.id}").data, [])

    def test_health_is_public_and_does_not_disclose_username(self):
        self.client.force_authenticate(None)
        response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], "ok")
        self.assertNotIn("authenticated_user", response.data)
