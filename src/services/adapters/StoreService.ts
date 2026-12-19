import type { Cart, OrderResult, Product, ProductCategory, ShippingAddress } from '@/types/commerce';
import type { PaymentResult } from '@/types/payments';

/**
 * Loja: catálogo da Loja Oficial (preços e estoque da última leitura), carrinho e checkout. O
 * pagamento passa por `services.payments`; a demonstração não cobra nem envia nada.
 */
export interface StoreService {
  getProducts(category?: ProductCategory): Promise<Product[]>;
  getProduct(id: string): Promise<Product>;
  /** Quando os preços foram lidos da Loja Oficial (AAAA-MM-DD). */
  getCatalogDate(): Promise<string>;
  getCart(): Promise<Cart>;
  addToCart(productId: string, size?: string, quantity?: number): Promise<Cart>;
  updateQuantity(productId: string, size: string | undefined, quantity: number): Promise<Cart>;
  clearCart(): Promise<Cart>;
  /** Fecha o pedido depois do pagamento aprovado. */
  checkout(input?: { payment?: PaymentResult; address?: ShippingAddress }): Promise<OrderResult>;
}
