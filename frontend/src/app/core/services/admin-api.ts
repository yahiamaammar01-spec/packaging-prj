import { Injectable, inject } from '@angular/core';
import {
  Address,
  AdminCustomer,
  AdminOrder,
  AdminProductDetail,
  AdminProductListItem,
  AdminQuotation,
  Attribute,
  BusinessProfile,
  Category,
  ContactMessage,
  CustomerPricing,
  Dashboard,
  ImportJob,
  InventoryRow,
  Movement,
  OrderListItem,
  Page,
  ProductImage,
  QuotationListItem,
  ShippingMethod,
  Tier,
  Unit,
  Variant,
} from '../models/api.models';
import { Api } from './api';

type Q = Record<string, string | number | boolean | null | undefined | (string | number)[]>;

/** Back-office API calls (staff/admin only — enforced by the backend). */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private api = inject(Api);

  dashboard() { return this.api.get<Dashboard>('/admin/dashboard'); }

  // products
  products(q: Q) { return this.api.get<Page<AdminProductListItem>>('/admin/products', q); }
  product(id: number) { return this.api.get<AdminProductDetail>(`/admin/products/${id}`); }
  createProduct(p: unknown) { return this.api.post<AdminProductDetail>('/products', p); }
  updateProduct(id: number, p: unknown) { return this.api.patch<AdminProductDetail>(`/products/${id}`, p); }
  archiveProduct(id: number) { return this.api.delete(`/products/${id}`); }
  deleteProduct(id: number) { return this.api.delete(`/products/${id}`, { permanent: true }); }
  restoreProduct(id: number) { return this.api.post<AdminProductDetail>(`/products/${id}/restore`); }
  duplicateProduct(id: number) { return this.api.post<AdminProductDetail>(`/products/${id}/duplicate`); }
  uploadImages(id: number, files: File[]) {
    const fd = new FormData();
    files.forEach((f) => fd.append('images', f, f.name));
    return this.api.post<ProductImage[]>(`/products/${id}/images`, fd);
  }
  replaceImage(id: number, imageId: number, file: File) {
    const fd = new FormData();
    fd.append('image', file, file.name);
    return this.api.put<ProductImage>(`/products/${id}/images/${imageId}/file`, fd);
  }
  updateImage(id: number, imageId: number, p: Partial<ProductImage>) { return this.api.patch<ProductImage>(`/products/${id}/images/${imageId}`, p); }
  reorderImages(id: number, ids: number[]) { return this.api.put<ProductImage[]>(`/products/${id}/images/order`, { image_ids: ids }); }
  deleteImage(id: number, imageId: number) { return this.api.delete(`/products/${id}/images/${imageId}`); }
  replaceTiers(id: number, tiers: Tier[]) { return this.api.put<Tier[]>(`/products/${id}/pricing-tiers`, tiers); }
  createUnit(id: number, u: Unit) { return this.api.post<Unit>(`/products/${id}/units`, u); }
  updateUnit(id: number, unitId: number, u: Partial<Unit>) { return this.api.patch<Unit>(`/products/${id}/units/${unitId}`, u); }
  deleteUnit(id: number, unitId: number) { return this.api.delete(`/products/${id}/units/${unitId}`); }
  createVariant(id: number, v: Partial<Variant>) { return this.api.post<Variant>(`/products/${id}/variants`, v); }
  updateVariant(id: number, vid: number, v: Partial<Variant>) { return this.api.patch<Variant>(`/products/${id}/variants/${vid}`, v); }
  deleteVariant(id: number, vid: number) { return this.api.delete(`/products/${id}/variants/${vid}`); }
  setAttributes(id: number, values: { attribute_id: number; value: string }[]) { return this.api.put(`/products/${id}/attributes`, values); }
  exportProducts(format: 'csv' | 'xlsx') { return this.api.download('/admin/products-export', { format }); }

  // categories & attributes
  categories() { return this.api.get<Category[]>('/categories', { include_inactive: true, flat: true }); }
  saveCategory(c: Partial<Category>) { return c.id ? this.api.patch<Category>(`/categories/${c.id}`, c) : this.api.post<Category>('/categories', c); }
  deleteCategory(id: number) { return this.api.delete(`/categories/${id}`); }
  attributes() { return this.api.get<Attribute[]>('/attributes'); }
  saveAttribute(a: Partial<Attribute>) { return a.id ? this.api.patch<Attribute>(`/attributes/${a.id}`, a) : this.api.post<Attribute>('/attributes', a); }
  deleteAttribute(id: number) { return this.api.delete(`/attributes/${id}`); }

  // orders
  orders(q: Q) { return this.api.get<Page<OrderListItem>>('/admin/orders', q); }
  order(id: number) { return this.api.get<AdminOrder>(`/admin/orders/${id}`); }
  updateOrder(id: number, p: unknown) { return this.api.patch<AdminOrder>(`/admin/orders/${id}`, p); }
  orderStatus(id: number, status: string, note?: string) { return this.api.post<AdminOrder>(`/admin/orders/${id}/status`, { status, note }); }
  exportOrders(q: Q) { return this.api.download('/admin/orders/export.csv', q); }

  // quotations
  quotations(q: Q) { return this.api.get<Page<QuotationListItem>>('/admin/quotations', q); }
  quotation(id: number) { return this.api.get<AdminQuotation>(`/admin/quotations/${id}`); }
  updateQuotation(id: number, p: unknown) { return this.api.patch<AdminQuotation>(`/admin/quotations/${id}`, p); }
  quotationOffer(id: number, offer: unknown) { return this.api.put<AdminQuotation>(`/admin/quotations/${id}/offer`, offer); }
  sendQuotation(id: number) { return this.api.post<AdminQuotation>(`/admin/quotations/${id}/send`); }
  quotationStatus(id: number, status: string, note?: string) { return this.api.post<AdminQuotation>(`/admin/quotations/${id}/status`, { status, note }); }
  convertQuotation(id: number) { return this.api.post<AdminOrder>(`/admin/quotations/${id}/convert`); }
  quotationFile(id: number, fileId: number) { return this.api.download(`/admin/quotations/${id}/files/${fileId}`); }

  // customers
  customers(q: Q) { return this.api.get<Page<AdminCustomer>>('/admin/customers', q); }
  customer(id: number) { return this.api.get<AdminCustomer>(`/admin/customers/${id}`); }
  updateCustomer(id: number, p: unknown) { return this.api.patch<AdminCustomer>(`/admin/customers/${id}`, p); }
  createCustomer(p: unknown) { return this.api.post<AdminCustomer>('/admin/customers', p); }
  upsertBusinessProfile(userId: number, p: unknown) { return this.api.put<BusinessProfile>(`/admin/customers/${userId}/business-profile`, p); }
  customerAddresses(userId: number) { return this.api.get<Address[]>(`/admin/customers/${userId}/addresses`); }
  deactivateCustomer(id: number) { return this.api.delete(`/admin/customers/${id}`); }
  businessProfiles(status?: string) { return this.api.get<Page<BusinessProfile>>('/admin/business-profiles', { status }); }
  reviewBusiness(id: number, status: string, price_group: string, admin_notes?: string) {
    return this.api.post<BusinessProfile>(`/admin/business-profiles/${id}/review`, { status, price_group, admin_notes });
  }
  customerPricing(q: Q) { return this.api.get<CustomerPricing[]>('/admin/customer-pricing', q); }
  createCustomerPricing(p: unknown) { return this.api.post<CustomerPricing>('/admin/customer-pricing', p); }
  deleteCustomerPricing(id: number) { return this.api.delete(`/admin/customer-pricing/${id}`); }

  // inventory
  inventory(q: Q) { return this.api.get<Page<InventoryRow>>('/admin/inventory', q); }
  movements(q: Q) { return this.api.get<Page<Movement>>('/admin/inventory/movements', q); }
  adjustStock(p: unknown) { return this.api.post<Movement>('/admin/inventory/movements', p); }
  setThreshold(productId: number, low_stock_threshold: number | null) { return this.api.patch(`/admin/inventory/${productId}/threshold`, { low_stock_threshold }); }

  // import
  importPreview(file: File, mode: string, createMissing: boolean) {
    const fd = new FormData();
    fd.append('file', file, file.name);
    fd.append('mode', mode);
    fd.append('create_missing_categories', String(createMissing));
    return this.api.post<ImportJob>('/admin/import/preview', fd);
  }
  importApply(id: number, mode: string) { return this.api.post<ImportJob>(`/admin/import/${id}/apply`, { confirm: true, mode }); }
  importCancel(id: number) { return this.api.post<ImportJob>(`/admin/import/${id}/cancel`); }
  importJobs() { return this.api.get<Page<ImportJob>>('/admin/import'); }
  importTemplate(format: 'csv' | 'xlsx') { return this.api.download('/admin/import/template', { format }); }

  // settings, shipping, messages
  settings() { return this.api.get<Record<string, unknown>>('/admin/settings'); }
  saveSettings(v: Record<string, unknown>) { return this.api.put<Record<string, unknown>>('/admin/settings', v); }
  shippingMethods() { return this.api.get<ShippingMethod[]>('/shipping-methods', { include_inactive: true }); }
  saveShipping(m: Partial<ShippingMethod>) { return m.id ? this.api.patch<ShippingMethod>(`/shipping-methods/${m.id}`, m) : this.api.post<ShippingMethod>('/shipping-methods', m); }
  deleteShipping(id: number) { return this.api.delete(`/shipping-methods/${id}`); }
  messages(q: Q) { return this.api.get<Page<ContactMessage>>('/admin/contact-messages', q); }
  markMessage(id: number, is_read: boolean) { return this.api.patch<ContactMessage>(`/admin/contact-messages/${id}`, { is_read }); }
}
