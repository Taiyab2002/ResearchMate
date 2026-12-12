from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ("projects", "0008_profile_occupation_avatar"),
    ]

    operations = [
        migrations.CreateModel(
            name="ResearchTopic",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("name", models.CharField(max_length=255)),
                ("gap", models.TextField(blank=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("parent", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="children", to="projects.researchtopic")),
                ("project", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="topics", to="projects.project")),
            ],
            options={"ordering": ["id"]},
        ),
        migrations.CreateModel(
            name="ComparisonEntry",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("title", models.CharField(max_length=255)),
                ("method", models.CharField(blank=True, max_length=255)),
                ("sample", models.CharField(blank=True, max_length=255)),
                ("finding", models.TextField(blank=True)),
                ("limitation", models.TextField(blank=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("project", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="comparison_entries", to="projects.project")),
            ],
            options={"ordering": ["id"]},
        ),
    ]
