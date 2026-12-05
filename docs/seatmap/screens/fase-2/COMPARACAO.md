# Fase 2 (refeita): arquibancada aberta, comparação com as referências

Prints de celular (390 × 844, escala 3) da página `seatmap/dev/`, gerados por `npm run seat:shots -- 2`.
Os arquivos `lado-a-lado-*.jpg` põem cada print ao lado da referência: IMG_0020 é
`referencias/01-estadio-setor-destacado.webp` e IMG_0021 é `referencias/02-estadio-vista-aerea.webp`.

## O que mudou em relação à primeira versão

- **Sem cobertura e sem entorno.** A cena de compra mostra só o estádio. A cobertura real continua na
  especificação (`roof`, com `scene.roof: false`); o entorno da cidade foi para `seatmap/web/arquivo/entorno/`,
  sem ser carregado.
- **Topo em anel branco fino e fachada baixa** com as 60 pilastras dos eixos estruturais: o estádio não parece cortado.
- **Fundo do tema do app:** canvas transparente sobre `#0A0A0B` (escuro) ou `#F5F5F4` (claro); a esplanada clara,
  com sombra de contato, se dissolve nele a poucos metros da fachada.
- **Vista aérea como tela principal:** 62° de inclinação, norte no alto, estádio inteiro centralizado.
- **Setores legíveis de cima:** linhas brancas entre setores e no contorno de cada anel, linhas de concreto entre
  blocos (largura mínima de um pixel em qualquer distância); camarotes com teto branco e vidro; Maracanã Mais com
  corredores em grafite.
- **Destaque de setor** na cor de seleção do app (`#C8102E`) e etiqueta com as fontes do app.
- **Refletores em suportes discretos no anel**, cone fechado mirando o campo.

## O que já está no nível das referências

- Arquibancada aberta e inteira visível de cima, com o campo no centro, como em IMG_0020 e IMG_0021.
- Leitura de setores e blocos por linhas finas, como nas referências.
- Borda branca do estádio, como em IMG_0020.
- Interior com degraus, escadas, vomitórios, mureta branca, placas de LED genéricas, bancos e gols com rede
  (06 e 07).

## O que ainda está abaixo

| Ponto | Situação | O que vou fazer |
|---|---|---|
| Cores das arquibancadas | As cores reais do Maracanã (amarelo junto ao campo, azuis e branco ao acaso) ficam mais "ruidosas" que as áreas lisas da referência, mesmo suavizadas de longe. | Mantidas por serem reais. Se preferir áreas mais lisas, dá para reduzir ainda mais o mosqueado na vista aérea. |
| Contorno externo | Nos cantos entre os anéis superiores há cunhas de concreto preenchendo o vão; de cima elas aparecem como trechos cinza. | Fase 3: acabamento dos cantos (escadas e torres de acesso). |
| Noite | Os cones dos refletores desenham leques claros nos anéis superiores. | Ajuste fino de cone e intensidade na fase 7. |
| Sombra do sol na esplanada | A sombra do estádio termina junto com a esplanada, de forma um pouco seca no lado da sombra. | Fase 7. |
| Interior de perto | As cadeiras ainda são pintadas nos degraus. | Fase 4: cadeiras individuais no bloco. |

## Desempenho (Chrome no Mac, tela de celular com escala 3)

| Perfil | Em movimento | Draw calls por quadro | Triângulos por quadro | Cena pronta |
|---|---|---|---|---|
| Alto | 58 fps | 104 | 192 mil | 311 ms |
| Baixo | 58 fps | 90 | 136 mil | 241 ms |

Dentro do orçamento (menos de 150 draw calls e 500 mil triângulos). Os 24 refletores somam 48 draw calls:
entram numa malha só na fase 7. O teto da medição é 60 fps (quadro do navegador); medição no celular de
verdade a partir da fase 5. Prints: `09-desempenho-alto.jpg` e `10-desempenho-baixo.jpg`.
