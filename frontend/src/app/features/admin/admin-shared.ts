/** Labels & UX helpers for the back-office (French UI). The backend remains the source of truth for every rule. */

export const ORDER_STATUS_FR: Record<string, string> = {
  pending: 'En attente', confirmed: 'Confirmée', processing: 'En préparation', ready_for_shipment: 'Prête à expédier',
  shipped: 'Expédiée', delivered: 'Livrée', cancelled: 'Annulée',
};
export const ORDER_NEXT: Record<string, string[]> = {
  pending: ['confirmed', 'cancelled'], confirmed: ['processing', 'ready_for_shipment', 'cancelled'],
  processing: ['ready_for_shipment', 'cancelled'], ready_for_shipment: ['shipped', 'cancelled'], shipped: ['delivered'], delivered: [], cancelled: [],
};
export const QUOTE_STATUS_FR: Record<string, string> = {
  submitted: 'Reçu', under_review: 'En étude', info_required: 'Infos requises', prepared: 'Offre préparée', sent: 'Envoyé',
  accepted: 'Accepté', rejected: 'Refusé', expired: 'Expiré', converted: 'Converti en commande',
};
export const QUOTE_NEXT: Record<string, string[]> = {
  submitted: ['under_review', 'info_required', 'rejected'], under_review: ['info_required', 'rejected'], info_required: ['under_review', 'rejected'],
  prepared: ['under_review'], sent: ['expired', 'accepted', 'rejected'], accepted: [], rejected: ['under_review'], expired: [], converted: [],
};
export const PRODUCT_STATUS_FR: Record<string, string> = { draft: 'Brouillon', active: 'Actif', inactive: 'Inactif', archived: 'Archivé' };
export const PAYMENT_STATUS_FR: Record<string, string> = { pending: 'À encaisser', paid: 'Payé', refunded: 'Remboursé', failed: 'Échoué' };
export const BUSINESS_STATUS_FR: Record<string, string> = { pending: 'En attente', approved: 'Approuvé', rejected: 'Refusé' };
export const PRICE_GROUP_FR: Record<string, string> = { all: 'Tous', retail: 'Détail', wholesale: 'Gros', business: 'Professionnel' };
export const MOVEMENT_FR: Record<string, string> = {
  manual: 'Ajustement manuel', restock: 'Réapprovisionnement', order: 'Commande', order_cancel: 'Annulation commande', import: 'Import', correction: 'Correction', loss: 'Casse / perte',
};

/** Turn '' into null so optional backend fields are cleared rather than set to empty strings. */
export function nullify<T extends Record<string, unknown>>(v: T): T {
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x === '' ? null : x])) as T;
}
