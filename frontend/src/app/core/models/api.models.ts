// Shapes returned by the FastAPI backend (/api/v1). Money values are numbers in the shop currency (TND, 3 decimals).

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface ApiError {
  detail: string;
  code: string;
  errors?: { field: string; message: string }[];
  extra?: Record<string, unknown>;
}

export type ProductStatus = 'draft' | 'active' | 'inactive' | 'archived';
export type PriceGroup = 'retail' | 'wholesale' | 'business';
export type TierGroup = 'all' | PriceGroup;

export interface Category {
  id: number;
  name: string;
  slug: string;
  parent_id: number | null;
  description: string | null;
  icon: string | null;
  image_url: string | null;
  sort_order: number;
  is_active: boolean;
  seo_title: string | null;
  seo_description: string | null;
  product_count: number;
  children: Category[];
}

export interface CategoryRef {
  id: number;
  name: string;
  slug: string;
}

export interface ProductImage {
  id: number;
  url: string;
  alt_text: string | null;
  sort_order: number;
  is_primary: boolean;
}

export interface ProductListItem {
  id: number;
  sku: string;
  name: string;
  slug: string;
  short_description: string | null;
  category: CategoryRef | null;
  material: string | null;
  color: string | null;
  moq: number;
  base_unit_label: string;
  retail_price: number | null;
  discount_price: number | null;
  from_price: number | null;
  stock_quantity: number;
  track_stock: boolean;
  allow_backorder: boolean;
  status: ProductStatus;
  is_featured: boolean;
  is_best_seller: boolean;
  is_new: boolean;
  is_customizable: boolean;
  primary_image: ProductImage | null;
  has_tiers: boolean;
}

export interface AdminProductListItem extends ProductListItem {
  internal_ref: string | null;
  wholesale_price: number | null;
  low_stock_threshold: number | null;
  is_low_stock: boolean;
  needs_review: boolean;
  updated_at: string;
}

export interface Attribute {
  id: number;
  code: string;
  name: string;
  data_type: 'text' | 'number' | 'boolean' | 'select';
  unit: string | null;
  options: string[] | null;
  is_filterable: boolean;
  sort_order: number;
}

export interface AttributeValue {
  id: number;
  attribute_id: number;
  value: string;
  attribute: Attribute;
}

export interface Variant {
  id: number;
  sku: string;
  name: string;
  options: Record<string, string>;
  retail_price: number | null;
  wholesale_price?: number | null;
  stock_quantity: number;
  sort_order?: number;
  is_active: boolean;
}

export interface Tier {
  id?: number;
  price_group: TierGroup;
  min_quantity: number;
  max_quantity: number | null;
  unit_price: number;
}

export interface Unit {
  id?: number;
  code: string;
  label: string;
  units_per: number;
  is_default: boolean;
  is_active: boolean;
}

export interface ProductDetail {
  id: number;
  sku: string;
  name: string;
  slug: string;
  short_description: string | null;
  description: string | null;
  category: CategoryRef | null;
  subcategory: CategoryRef | null;
  material: string | null;
  color: string | null;
  packaging_type: string | null;
  available_sizes: string[] | null;
  width: number | null;
  height: number | null;
  length: number | null;
  thickness: number | null;
  dimension_unit: string;
  thickness_unit: string;
  weight: number | null;
  weight_unit: string;
  base_unit_label: string;
  moq: number;
  order_step: number;
  retail_price: number | null;
  discount_price: number | null;
  stock_quantity: number;
  track_stock: boolean;
  allow_backorder: boolean;
  status: ProductStatus;
  is_featured: boolean;
  is_best_seller: boolean;
  is_new: boolean;
  is_customizable: boolean;
  seo_title: string | null;
  seo_description: string | null;
  images: ProductImage[];
  variants: Variant[];
  units: Unit[];
  pricing_tiers: Tier[];
  attribute_values: AttributeValue[];
}

export interface AdminProductDetail extends ProductDetail {
  internal_ref: string | null;
  wholesale_price: number | null;
  category_id: number | null;
  subcategory_id: number | null;
  low_stock_threshold: number | null;
  search_keywords: string | null;
  needs_review: boolean;
  review_notes: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PriceQuote {
  product_id: number;
  variant_id: number | null;
  unit_id: number | null;
  unit_label: string;
  units_per: number;
  quantity: number;
  base_quantity: number;
  unit_price: number;
  reference_unit_price: number;
  line_total: number;
  savings: number;
  savings_percent: number;
  pricing_source: string;
  moq: number;
  meets_moq: boolean;
  in_stock: boolean;
  available_stock: number | null;
  next_tier: { min_quantity: number; unit_price: number; missing_base_units: number } | null;
  message: string | null;
}

export interface Facets {
  materials: string[];
  colors: string[];
  min_price: number | null;
  max_price: number | null;
  count: number;
}

export interface CartLine {
  id: number;
  product_id: number;
  product_name: string;
  product_slug: string;
  sku: string;
  image_url: string | null;
  variant_id: number | null;
  variant_name: string | null;
  unit_id: number | null;
  unit_label: string;
  units_per: number;
  quantity: number;
  base_quantity: number;
  moq: number;
  unit_price: number;
  reference_unit_price: number;
  line_total: number;
  savings: number;
  pricing_source: string;
  next_tier: PriceQuote['next_tier'];
  error: string | null;
}

export interface Totals {
  subtotal: number;
  savings: number;
  shipping_fee: number | null;
  tax_rate: number;
  tax_total: number;
  prices_include_tax: boolean;
  total: number;
  currency: string;
}

export interface Cart {
  token: string;
  items: CartLine[];
  item_count: number;
  totals: Totals;
  valid: boolean;
}

export interface ShippingMethod {
  id: number;
  code: string;
  name: string;
  description: string | null;
  fee: number;
  free_above: number | null;
  estimated_days_min: number | null;
  estimated_days_max: number | null;
  sort_order: number;
  is_active: boolean;
}

export type OrderStatus = 'pending' | 'confirmed' | 'processing' | 'ready_for_shipment' | 'shipped' | 'delivered' | 'cancelled';

export interface OrderItem {
  id: number;
  product_id: number | null;
  sku: string | null;
  product_name: string;
  variant_name: string | null;
  unit_label: string;
  units_per: number;
  quantity: number;
  base_quantity: number;
  unit_price: number;
  reference_unit_price: number | null;
  line_total: number;
  pricing_source: string;
}

export interface StatusEvent {
  from_status: string | null;
  to_status: string;
  note: string | null;
  created_at: string;
}

export interface Order {
  id: number;
  reference: string;
  status: OrderStatus;
  customer_name: string;
  email: string;
  phone: string;
  company_name: string | null;
  tax_id: string | null;
  address_line1: string;
  address_line2: string | null;
  city: string;
  governorate: string | null;
  postal_code: string | null;
  country: string;
  notes: string | null;
  shipping_method_name: string | null;
  currency: string;
  subtotal: number;
  discount_total: number;
  shipping_fee: number;
  tax_rate: number;
  tax_total: number;
  prices_include_tax: boolean;
  total: number;
  payment_method: string;
  payment_status: string;
  quotation_id: number | null;
  created_at: string;
  items: OrderItem[];
  history: StatusEvent[];
}

export interface AdminOrder extends Order {
  user_id: number | null;
  internal_notes: string | null;
  price_group: string;
  updated_at: string;
}

export interface OrderListItem {
  id: number;
  reference: string;
  status: OrderStatus;
  customer_name: string;
  email: string;
  phone: string;
  company_name: string | null;
  city: string;
  total: number;
  currency: string;
  payment_status: string;
  created_at: string;
  item_count: number;
}

export interface OrderTrack {
  reference: string;
  status: OrderStatus;
  created_at: string;
  total: number;
  currency: string;
  history: StatusEvent[];
}

export type QuotationStatus =
  | 'submitted' | 'under_review' | 'info_required' | 'prepared' | 'sent' | 'accepted' | 'rejected' | 'expired' | 'converted';

export interface QuotationItem {
  id?: number;
  description: string;
  product_id: number | null;
  quantity: number;
  unit_price: number;
  line_total?: number;
}

export interface QuotationFile {
  id: number;
  kind: 'logo' | 'reference' | 'document';
  original_name: string;
  content_type: string;
  size_bytes: number;
  created_at: string;
}

export interface Quotation {
  id: number;
  reference: string;
  status: QuotationStatus;
  contact_name: string;
  email: string;
  phone: string;
  company_name: string | null;
  delivery_location: string | null;
  product_type: string;
  material: string | null;
  width: number | null;
  height: number | null;
  length: number | null;
  thickness: number | null;
  dimension_unit: string;
  color: string | null;
  quantity: number;
  printing_required: boolean;
  printing_colors: number | null;
  printing_details: string | null;
  instructions: string | null;
  desired_date: string | null;
  offer_subtotal: number | null;
  offer_shipping_fee: number | null;
  offer_total: number | null;
  lead_time_days: number | null;
  valid_until: string | null;
  offer_message: string | null;
  sent_at: string | null;
  responded_at: string | null;
  converted_order_id: number | null;
  created_at: string;
  items: QuotationItem[];
  files: QuotationFile[];
  history: StatusEvent[];
}

export interface AdminQuotation extends Quotation {
  user_id: number | null;
  internal_notes: string | null;
  customer_response_note: string | null;
  related_product_id: number | null;
  updated_at: string;
}

export interface QuotationListItem {
  id: number;
  reference: string;
  status: QuotationStatus;
  contact_name: string;
  email: string;
  company_name: string | null;
  product_type: string;
  quantity: number;
  offer_total: number | null;
  valid_until: string | null;
  created_at: string;
  file_count: number;
}

export interface BusinessProfile {
  id: number;
  user_id?: number;
  company_name: string;
  contact_person: string | null;
  business_phone: string | null;
  business_email: string | null;
  tax_id: string | null;
  activity: string | null;
  address: string | null;
  city: string | null;
  status: 'pending' | 'approved' | 'rejected';
  price_group: PriceGroup;
  reviewed_at: string | null;
  created_at: string;
  admin_notes?: string | null;
}

export interface User {
  id: number;
  email: string;
  full_name: string;
  phone: string | null;
  role: 'admin' | 'staff' | 'customer';
  account_type: 'individual' | 'business';
  preferred_language: string;
  is_active: boolean;
  created_at: string;
  business_profile: BusinessProfile | null;
  price_group: PriceGroup;
}

export interface AdminCustomer extends User {
  last_login_at: string | null;
  order_count: number;
  total_spent: number;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface Address {
  id?: number;
  label: string | null;
  full_name: string;
  phone: string;
  company_name: string | null;
  line1: string;
  line2: string | null;
  city: string;
  governorate: string | null;
  postal_code: string | null;
  country: string;
  is_default: boolean;
}

export interface PublicSettings {
  company_name: string;
  company_tagline: string;
  company_description: string;
  contact_phone: string;
  contact_whatsapp: string;
  contact_email: string;
  contact_address: string;
  opening_hours: string;
  social_facebook: string;
  social_instagram: string;
  currency: string;
  currency_decimals: number;
  tax_rate: number;
  prices_include_tax: boolean;
  default_language: string;
  languages: string[];
  allow_guest_checkout: boolean;
  min_order_amount: number;
  payment_methods: string[];
  testimonials: { name: string; company?: string; text: string }[];
  [key: string]: unknown;
}

export interface Dashboard {
  revenue_total: number;
  revenue_30d: number;
  orders_total: number;
  orders_pending: number;
  products_total: number;
  products_active: number;
  customers_total: number;
  business_customers: number;
  business_pending: number;
  quotations_pending: number;
  low_stock_count: number;
  low_stock: { id: number; sku: string; name: string; stock_quantity: number; low_stock_threshold: number }[];
  recent_orders: { id: number; reference: string; customer_name: string; total: number; status: OrderStatus; created_at: string }[];
  sales_by_day: { date: string; orders: number; revenue: number }[];
  orders_by_status: Record<string, number>;
  top_products: { name: string; quantity: number; revenue: number }[];
  currency: string;
}

export interface InventoryRow {
  product_id: number;
  sku: string;
  name: string;
  stock_quantity: number;
  reserved: number;
  available: number;
  low_stock_threshold: number | null;
  is_low_stock: boolean;
  track_stock: boolean;
  status: string;
}

export interface Movement {
  id: number;
  product_id: number;
  variant_id: number | null;
  change: number;
  balance_after: number;
  reason: string;
  reference: string | null;
  note: string | null;
  user_id: number | null;
  created_at: string;
}

export interface ImportRow {
  row: number;
  sku: string | null;
  name: string | null;
  action: 'create' | 'update' | 'unchanged' | 'skip' | 'error';
  data: Record<string, unknown>;
  product_id: number | null;
  changes: Record<string, [unknown, unknown]>;
  errors: string[];
  warnings: string[];
  needs_review: string[];
  suggested_category: string | null;
}

export interface ImportJob {
  id: number;
  filename: string;
  mode: 'preview' | 'create_only' | 'update_only' | 'upsert';
  status: 'previewed' | 'applied' | 'cancelled';
  options: Record<string, unknown> | null;
  column_mapping: { mapped: Record<string, string>; unmapped: string[]; sheet_notes: string[] } | null;
  rows: ImportRow[] | null;
  summary: Record<string, number> | null;
  report: { counts: Record<string, number>; created: unknown[]; updated: unknown[]; skipped: unknown[]; failed: { row: number; sku: string; errors: string[] }[] } | null;
  created_at: string;
  applied_at: string | null;
}

export interface CustomerPricing {
  id: number;
  user_id: number;
  product_id: number;
  product: { id: number; sku: string; name: string; slug: string };
  unit_price: number | null;
  discount_percent: number | null;
  min_quantity: number;
  valid_from: string | null;
  valid_until: string | null;
  notes: string | null;
  is_active: boolean;
}

export interface ContactMessage {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  company_name: string | null;
  subject: string;
  message: string;
  is_read: boolean;
  created_at: string;
}
