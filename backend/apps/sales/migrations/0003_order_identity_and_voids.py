"""Orders get client-minted UUIDs, device folios and voids (docs/adr/0016)."""

import apps.core.business_date
import django.db.models.deletion
import django.db.models.expressions
import uuid
from django.conf import settings
from django.db import migrations, models


def refuse_to_lose_orders(apps, schema_editor):
    # Reads only, so it leaves no trigger events pending for the table changes below.
    if apps.get_model("sales", "Order").objects.exists():
        raise RuntimeError(
            "There are registered orders. This migration rebuilds their tables with UUID "
            "identities and would delete them: export or convert them first."
        )


class Migration(migrations.Migration):

    dependencies = [
        ("sales", "0002_defaults"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.RunPython(refuse_to_lose_orders, migrations.RunPython.noop),
        migrations.DeleteModel("OrderLineCost"),
        migrations.DeleteModel("OrderLine"),
        migrations.DeleteModel("Order"),
        migrations.CreateModel(
            name="Device",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4, editable=False, primary_key=True, serialize=False
                    ),
                ),
                ("number", models.PositiveIntegerField(unique=True)),
                ("last_folio", models.PositiveIntegerField(default=0)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
            ],
            options={
                "ordering": ["number"],
                "default_permissions": (),
            },
        ),
        migrations.CreateModel(
            name="Order",
            fields=[
                (
                    "created_at",
                    models.DateTimeField(
                        auto_now_add=True, db_index=True, verbose_name="created at"
                    ),
                ),
                ("updated_at", models.DateTimeField(auto_now=True, verbose_name="updated at")),
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4, editable=False, primary_key=True, serialize=False
                    ),
                ),
                (
                    "business_date",
                    models.DateField(
                        db_index=True,
                        default=apps.core.business_date.current_business_date,
                        help_text="Trading day this belongs to, which is not always the calendar day.",
                        verbose_name="business date",
                    ),
                ),
                (
                    "occurred_at",
                    models.DateTimeField(
                        help_text="When this happened in the world, which may precede when it was recorded.",
                        verbose_name="occurred at",
                    ),
                ),
                (
                    "correlation_id",
                    models.UUIDField(
                        db_index=True,
                        default=uuid.uuid4,
                        help_text="Groups every row written by one logical action.",
                        verbose_name="correlation id",
                    ),
                ),
                ("folio", models.CharField(max_length=20, unique=True, verbose_name="folio")),
                (
                    "order_type",
                    models.CharField(
                        choices=[("table", "Table"), ("togo", "To go"), ("delivery", "Delivery")],
                        max_length=10,
                    ),
                ),
                ("table", models.CharField(blank=True, max_length=10)),
                ("customer_name", models.CharField(blank=True, max_length=100)),
                ("address", models.CharField(blank=True, max_length=300)),
                ("kitchen_note", models.CharField(blank=True, max_length=300)),
                (
                    "payment_method",
                    models.CharField(
                        choices=[("cash", "Cash"), ("card", "Card"), ("transfer", "Transfer")],
                        max_length=10,
                    ),
                ),
                ("iva_percent", models.DecimalField(decimal_places=2, max_digits=5)),
                ("discount_percent", models.PositiveSmallIntegerField(default=0)),
                ("tip_percent", models.PositiveSmallIntegerField(default=0)),
                ("subtotal", models.DecimalField(decimal_places=2, max_digits=12)),
                ("discount", models.DecimalField(decimal_places=2, max_digits=12)),
                ("tax", models.DecimalField(decimal_places=2, max_digits=12)),
                ("tip", models.DecimalField(decimal_places=2, max_digits=12)),
                ("total", models.DecimalField(decimal_places=2, max_digits=12)),
                (
                    "actor",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="+",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "device",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="orders",
                        to="sales.device",
                    ),
                ),
            ],
            options={
                "verbose_name": "order",
                "verbose_name_plural": "orders",
                "ordering": ["-occurred_at", "-pk"],
                "permissions": [
                    ("create_order", "Can take orders and see them"),
                    ("apply_discount", "Can discount an order"),
                    ("void_ticket", "Can void a registered order"),
                ],
                "default_permissions": (),
            },
        ),
        migrations.CreateModel(
            name="OrderLine",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4, editable=False, primary_key=True, serialize=False
                    ),
                ),
                ("position", models.PositiveSmallIntegerField()),
                ("name", models.CharField(max_length=100)),
                ("options", models.JSONField(default=list)),
                ("note", models.CharField(blank=True, max_length=200)),
                ("unit_price", models.DecimalField(decimal_places=2, max_digits=10)),
                ("quantity", models.PositiveSmallIntegerField()),
                (
                    "order",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="lines",
                        to="sales.order",
                    ),
                ),
                (
                    "product",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="+",
                        to="sales.saleproduct",
                    ),
                ),
            ],
            options={
                "ordering": ["position"],
                "default_permissions": (),
            },
        ),
        migrations.CreateModel(
            name="OrderLineCost",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("breakdown", models.JSONField()),
                ("parameters", models.JSONField()),
                (
                    "line",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="cost",
                        to="sales.orderline",
                    ),
                ),
            ],
            options={
                "default_permissions": (),
            },
        ),
        migrations.CreateModel(
            name="OrderVoid",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                (
                    "created_at",
                    models.DateTimeField(
                        auto_now_add=True, db_index=True, verbose_name="created at"
                    ),
                ),
                ("updated_at", models.DateTimeField(auto_now=True, verbose_name="updated at")),
                (
                    "business_date",
                    models.DateField(
                        db_index=True,
                        default=apps.core.business_date.current_business_date,
                        help_text="Trading day this belongs to, which is not always the calendar day.",
                        verbose_name="business date",
                    ),
                ),
                (
                    "occurred_at",
                    models.DateTimeField(
                        help_text="When this happened in the world, which may precede when it was recorded.",
                        verbose_name="occurred at",
                    ),
                ),
                (
                    "correlation_id",
                    models.UUIDField(
                        db_index=True,
                        default=uuid.uuid4,
                        help_text="Groups every row written by one logical action.",
                        verbose_name="correlation id",
                    ),
                ),
                ("reason", models.CharField(max_length=200, verbose_name="reason")),
                (
                    "actor",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="+",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "order",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="void",
                        to="sales.order",
                    ),
                ),
            ],
            options={
                "default_permissions": (),
            },
        ),
        migrations.AddIndex(
            model_name="order",
            index=models.Index(fields=["-occurred_at", "-id"], name="sales_order_latest_idx"),
        ),
        migrations.AddConstraint(
            model_name="order",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    ("discount__gte", 0),
                    ("subtotal__gte", 0),
                    ("tax__gte", 0),
                    ("tip__gte", 0),
                    (
                        "total",
                        django.db.models.expressions.CombinedExpression(
                            django.db.models.expressions.CombinedExpression(
                                models.F("subtotal"), "-", models.F("discount")
                            ),
                            "+",
                            models.F("tip"),
                        ),
                    ),
                ),
                name="sales_order_amounts_add_up",
            ),
        ),
        migrations.AddConstraint(
            model_name="orderline",
            constraint=models.UniqueConstraint(
                fields=("order", "position"), name="sales_order_line_unique_position"
            ),
        ),
        migrations.AddConstraint(
            model_name="orderline",
            constraint=models.CheckConstraint(
                condition=models.Q(("quantity__gte", 1), ("unit_price__gte", 0)),
                name="sales_order_line_valid",
            ),
        ),
        migrations.AddConstraint(
            model_name="ordervoid",
            constraint=models.CheckConstraint(
                condition=models.Q(("reason", ""), _negated=True),
                name="sales_order_void_has_reason",
            ),
        ),
    ]
