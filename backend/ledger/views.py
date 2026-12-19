from rest_framework import status, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from accounts.permissions import IsOwnerOrHelper
from .models import BusinessCategory, Customer, LedgerEntry
from .serializers import CategorySerializer, CustomerSerializer, LedgerEntrySerializer
from .services import create_ledger_entry


class CategoryViewSet(viewsets.ModelViewSet):
    serializer_class = CategorySerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return BusinessCategory.objects.filter(owner=self.request.user)

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


class CustomerViewSet(viewsets.ModelViewSet):
    serializer_class = CustomerSerializer
    permission_classes = [IsOwnerOrHelper]

    def get_queryset(self):
        queryset = Customer.objects.filter(category__owner=self.request.user)
        category_id = self.request.query_params.get('category')
        if category_id:
            queryset = queryset.filter(category_id=category_id)
        return queryset


class LedgerViewSet(viewsets.ModelViewSet):
    serializer_class = LedgerEntrySerializer
    permission_classes = [IsOwnerOrHelper]

    def get_queryset(self):
        queryset = LedgerEntry.objects.filter(
            customer__category__owner=self.request.user
        )
        customer_id = self.request.query_params.get('customer')
        if customer_id:
            queryset = queryset.filter(customer_id=customer_id)
        return queryset

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data
        customer_id = data['customer'].id

        try:
            entry = create_ledger_entry(
                customer_id=customer_id,
                user=request.user,
                entry_data=data,
            )
            output_serializer = self.get_serializer(entry)
            return Response(output_serializer.data, status=status.HTTP_201_CREATED)
        except Exception as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)