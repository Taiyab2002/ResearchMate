from django.db import migrations, models
import projects.models


def split_occupation(apps, schema_editor):
    """Older profiles stored "Researcher", "Employee" etc. in study_level. Move them to occupation_type."""
    UserProfile = apps.get_model("projects", "UserProfile")
    mapping = {"Researcher": "researcher", "Faculty / Professor": "faculty", "Employee": "professional", "Other": "other"}
    for profile in UserProfile.objects.all():
        if profile.study_level in mapping:
            profile.occupation_type = mapping[profile.study_level]
            profile.study_level = ""
            profile.save(update_fields=["occupation_type", "study_level"])


class Migration(migrations.Migration):

    dependencies = [
        ("projects", "0007_paper_scan_fields"),
    ]

    operations = [
        migrations.AddField(model_name="userprofile", name="occupation_type", field=models.CharField(
            choices=[("student", "Student"), ("researcher", "Researcher"), ("faculty", "Faculty / Professor"),
                     ("professional", "Working professional"), ("other", "Other")], default="student", max_length=20)),
        migrations.AddField(model_name="userprofile", name="occupation_title", field=models.CharField(blank=True, max_length=150)),
        migrations.AddField(model_name="userprofile", name="avatar", field=models.FileField(
            blank=True, upload_to=projects.models.avatar_upload_path)),
        migrations.RunPython(split_occupation, migrations.RunPython.noop),
    ]
