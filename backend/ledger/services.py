from decimal import Decimal
from django.core.exceptions import ValidationError
from django.db import transaction
from .models import Customer, HelperAuditLog, LedgerEntry

LARGE_TX_THRESHOLD = Decimal('20000.00')


def create_ledger_entry(customer_id, user, entry_data):
    with transaction.atomic():
        customer = Customer.objects.select_for_update().get(pk=customer_id)

        payload = dict(entry_data)
        payload.pop('customer', None)
        payload.pop('created_by', None)
        payload.pop('running_balance', None)

        amount = Decimal(payload['amount'])
        entry_type = payload['entry_type']

        if entry_type in (LedgerEntry.EntryType.PAYMENT, LedgerEntry.EntryType.DISCOUNT):
            change = -amount
        else:
            change = amount

        new_balance = customer.current_balance + change

        if entry_type == LedgerEntry.EntryType.DEBT and new_balance > customer.credit_limit:
            raise ValidationError(
                f'Credit limit ({customer.credit_limit}) exceeded for {customer.name}.'
            )

        entry = LedgerEntry.objects.create(
            customer=customer,
            created_by=user,
            running_balance=new_balance,
            **payload,
        )

        customer.current_balance = new_balance
        customer.save(update_fields=['current_balance', 'last_activity_date'])

        HelperAuditLog.objects.create(
            helper=user,
            action=f'{entry_type} of {amount} for {customer.name}',
            ledger_entry=entry,
            is_flagged=amount >= LARGE_TX_THRESHOLD,
        )

        return entry