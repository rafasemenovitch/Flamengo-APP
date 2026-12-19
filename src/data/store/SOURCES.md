# Loja: de onde vêm os produtos

`catalog.ts` é **gerado** por `npm run loja:data` (`tools/loja/`). Não editar à mão.

## Fonte

- **Loja Oficial do Flamengo**, `https://www.flamengo.com.br/loja` (plataforma VTEX, páginas em Next.js).
- `tools/loja/fetch.ts` lê o mapa do site (`/sitemaps/ecommerce.xml`) e abre cada página de produto,
  como um navegador. Cada página traz o produto no próprio HTML: nome, caminho de categorias,
  preço, preço anterior, parcelas, tamanhos com estoque, fotos e descrição.
- `tools/loja/build.ts` monta o catálogo do app: só produtos com estoque, nas seções do app
  (Mantos, Roupas, Infantil, Bonés, Acessórios), com até 5 fotos e a descrição curta em texto.

## Regras seguidas

- `robots.txt` de flamengo.com.br: nada em `/api/*`, `/loja/busca/*`, `/entrar` nem `/minha-conta/*`
  (o leitor recusa esses caminhos). O arquivo não bloqueia robôs de IA.
- Uma página por vez, com 1 s de intervalo, e cache local de um dia (`tools/loja/.cache/`, fora do Git).
- Fotos: servidas pelo servidor de imagens da própria loja (`lojaflamengo.vteximg.com.br`), já
  reduzidas ao tamanho da tela (`/ids/<id>-<largura>-<altura>/`). Nada é copiado para o repositório.

## O que é real e o que é demonstração

- **Real (da data da leitura):** produtos, nomes, preços, preço anterior, parcelas, tamanhos com
  estoque, fotos, descrição e link de cada produto.
- **Inferido dos rótulos da loja:** parcelamento sem juros em até 10x, parcela mínima acima de R$ 80
  (`installmentOptions` no checkout do carrinho).
- **Demonstração:** cupom de sócio de 15%, frete (R$ 24,90; grátis acima de R$ 299) e a compra em si
  (nada é cobrado nem enviado). A personalização (nome e número) fica no site oficial.

## Atualizar

`npm run loja:data` (leva de 15 a 40 minutos, conforme a velocidade do site). Em produção, a leitura
deve virar uma rotina agendada no servidor (Supabase Cron) gravando numa tabela, e o app lê dali, como
os dados de futebol; ou, melhor, uma integração autorizada com a VTEX da loja.
