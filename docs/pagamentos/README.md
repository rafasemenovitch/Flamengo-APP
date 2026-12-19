# Pagamentos

O app já tem a estrutura inteira de pagamento funcionando em modo de demonstração (nada é cobrado).
Para cobrar de verdade, falta só o provedor. Este documento diz o que existe e o que fazer.

## O que já existe

| Peça | Onde |
|---|---|
| Tipos (cartão salvo, escolha de pagamento, resultado, Pix) | `src/types/payments.ts` |
| Contrato do serviço | `src/services/adapters/PaymentsService.ts` |
| Regras de cartão (bandeira, Luhn, validade, código, parcelas) | `src/services/payments/card.ts` |
| Serviço de demonstração | `src/services/mock/payments.ts` |
| Formas de pagamento (Perfil), novo cartão, mensalidade | `src/features/payments/` |
| Escolha de pagamento (cartões, Pix, parcelas) e painel do Pix | `src/features/payments/PaymentParts.tsx` |
| Loja: finalizar com entrega (CEP pelo ViaCEP) e pagamento | `src/features/nation/store/StoreCheckoutScreen.tsx` |
| Ingressos: pagar com o cartão padrão ("Trocar" na folha) | `src/features/seatmap/SeatMapScreen.tsx` |
| Sócio: mensalidade (em dia / em aberto), pagar, trocar o cartão | `MembershipScreen`, `PayDuesScreen` |

Regras que já valem: o número do cartão **nunca** é guardado (só bandeira, final, nome, validade e um
token); recusa e Pix pendente têm tela própria; sócio com mensalidade em aberto perde a pré-venda e os
cupons até pagar.

Cartões de teste da demonstração: `4242 4242 4242 4242` aprova; `4000 0000 0000 0002` é recusado.

## Para cobrar de verdade

1. **Escolher o provedor** (Mercado Pago, Pagar.me ou Stripe; os três têm Pix e cartão no Brasil) e
   criar a conta da empresa com a conta bancária de recebimento. Isso é com você.
2. **Chaves:** a chave pública vai para `EXPO_PUBLIC_PAYMENTS_PUBLIC_KEY`; a secreta vira secret do
   Supabase (`npx supabase secrets set PAYMENTS_SECRET_KEY=...`). A secreta nunca vai para o app.
3. **Cartão no aparelho:** no `addCard`, usar o SDK do provedor para trocar número, validade e código
   por um token (o número não passa pelo nosso servidor; o app fica fora do escopo pesado do PCI).
4. **Cobrança no servidor:** uma Edge Function `create-payment` recebe `{ amount, purpose, token |
   pix, installments, pedido }`, cria a cobrança no provedor com a chave secreta e grava em
   `payments` (id, usuário, valor, status, provedor). Pix devolve o código copia e cola e o QR.
5. **Confirmação:** o provedor avisa por webhook (`payment-webhook`, outra Edge Function) quando o
   Pix cai ou o cartão é estornado; ela atualiza `payments` e o pedido. O app consulta o status
   (`checkPix`) ou escuta pelo Realtime.
6. **Mensalidade:** assinatura recorrente no provedor (plano por valor do Nação) com o cartão
   tokenizado; o webhook de falha marca a mensalidade como em aberto.
7. **Trocar a demonstração:** criar `src/services/live/payments.ts` com a mesma interface e ligar em
   `createLiveServices`. A interface não muda: telas e fluxos continuam iguais.

O que depende de você: conta no provedor, dados bancários, contrato e as chaves. O resto está pronto
para receber.
