import enum


class UserRole(str, enum.Enum):
    admin = "admin"
    staff = "staff"
    customer = "customer"


class AccountType(str, enum.Enum):
    individual = "individual"
    business = "business"


class BusinessStatus(str, enum.Enum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"


class PriceGroup(str, enum.Enum):
    """Which public price list a customer sees. Negotiated prices are per-customer (customer_pricing)."""

    retail = "retail"
    wholesale = "wholesale"
    business = "business"


class TierGroup(str, enum.Enum):
    all = "all"
    retail = "retail"
    wholesale = "wholesale"
    business = "business"


class ProductStatus(str, enum.Enum):
    draft = "draft"
    active = "active"
    inactive = "inactive"
    archived = "archived"


class AttributeType(str, enum.Enum):
    text = "text"
    number = "number"
    boolean = "boolean"
    select = "select"


class OrderStatus(str, enum.Enum):
    pending = "pending"
    confirmed = "confirmed"
    processing = "processing"
    ready_for_shipment = "ready_for_shipment"
    shipped = "shipped"
    delivered = "delivered"
    cancelled = "cancelled"


class PaymentMethod(str, enum.Enum):
    cash_on_delivery = "cash_on_delivery"
    bank_transfer = "bank_transfer"
    online = "online"


class PaymentStatus(str, enum.Enum):
    pending = "pending"
    paid = "paid"
    failed = "failed"
    refunded = "refunded"


class QuotationStatus(str, enum.Enum):
    submitted = "submitted"
    under_review = "under_review"
    info_required = "info_required"
    prepared = "prepared"
    sent = "sent"
    accepted = "accepted"
    rejected = "rejected"
    expired = "expired"
    converted = "converted"


class QuotationFileKind(str, enum.Enum):
    logo = "logo"
    reference = "reference"
    document = "document"


class MovementReason(str, enum.Enum):
    manual = "manual"
    restock = "restock"
    order = "order"
    order_cancel = "order_cancel"
    import_ = "import"
    correction = "correction"
    loss = "loss"


class ImportMode(str, enum.Enum):
    preview = "preview"
    create_only = "create_only"
    update_only = "update_only"
    upsert = "upsert"


class ImportStatus(str, enum.Enum):
    previewed = "previewed"
    applied = "applied"
    cancelled = "cancelled"
