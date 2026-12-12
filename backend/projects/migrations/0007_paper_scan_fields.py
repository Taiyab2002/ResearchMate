from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('projects', '0006_researchevent_reminder_sent_at'),
    ]

    operations = [
        migrations.AlterField(model_name='paper', name='authors', field=models.CharField(blank=True, max_length=255)),
        migrations.AlterField(model_name='paper', name='year', field=models.IntegerField(blank=True, null=True)),
        migrations.AddField(model_name='paper', name='abstract', field=models.TextField(blank=True)),
        migrations.AddField(model_name='paper', name='doi', field=models.CharField(blank=True, max_length=255)),
        migrations.AddField(model_name='paper', name='page_count', field=models.PositiveIntegerField(blank=True, null=True)),
        migrations.AddField(model_name='paper', name='auto_extracted', field=models.BooleanField(default=False)),
        migrations.AddField(model_name='uploadedpaperfile', name='sha256', field=models.CharField(blank=True, db_index=True, max_length=64)),
    ]
