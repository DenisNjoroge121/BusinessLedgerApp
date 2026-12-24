from rest_framework import serializers
from .models import BusinessCategory, CerealItemType, Customer, LedgerEntry


class CerealItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = CerealItemType
        fields = '__all__'


class CategorySerializer(serializers.ModelSerializer):
    owner = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = BusinessCategory
        fields = ['id', 'owner', 'name', 'icon', 'category_type']


class CustomerSerializer(serializers.ModelSerializer):
    class Meta:
        model = Customer
        fields = '__all__'
        read_only_fields = ['current_balance']


class LedgerEntrySerializer(serializers.ModelSerializer):
    class Meta:
        model = LedgerEntry
        fields = '__all__'
        read_only_fields = ['running_balance', 'created_by']