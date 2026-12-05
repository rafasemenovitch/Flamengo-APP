# Fase 2: estádio no navegador, comparação com as referências

Prints de celular (390 × 844, escala 3) tirados da página `seatmap/dev/` com `npm run seat:shots -- 2`.
Referências em `docs/seatmap/referencias/` (01 e 02: vista aérea; 09: vista do lugar).

## O que já está no nível das referências

- **Estádio real, gerado da especificação:** fachada com os 60 pilares, lajes vistas entre eles, anel de
  compressão, cobertura com os gomos entre os cabos e a abertura central pelo contorno do OSM.
- **Arquibancadas com cara de estádio:** cada cadeira tem a cor real do Maracanã (amarelo junto ao campo,
  depois azuis e branco, quase ao acaso), com o mosqueado que aparece nas fotos aéreas, escadas entre os
  blocos e vomitórios.
- **Luz de dia:** sol na posição real de 05/12, 16h (azimute e elevação calculados), sombra da cobertura
  no gramado e nas arquibancadas, oclusão assada e GTAO no perfil alto.
- **Noite:** refletores na borda da cobertura, membrana acesa por dentro, prédios com janelas acesas
  ao acaso, postes, e a silhueta do maciço da Tijuca contra o céu (06-baixa-noite). É o print mais forte.
- **Gramado:** faixas de corte, linhas e medidas da regra, gols com rede, placas de LED sem marca.
- **Entorno real:** ruas, linhas de trem, áreas verdes, Maracanãzinho, Júlio Delamare e prédios do OSM;
  relevo distante a partir de 249 picos com altitude do OSM.
- **Genérico:** o estádio de teste (retangular, cadeiras vermelhas e pretas) sai do mesmo gerador (11).

## O que ainda está abaixo

| Ponto | Situação | O que vou fazer |
|---|---|---|
| Arquibancadas vistas de cima | A cobertura real cobre 95% dos lugares; de cima só se vê o anel inferior pela abertura. Na referência, a cobertura é estreita. | Fase 3: o setor escolhido acende o trecho da cobertura acima dele (com etiqueta), e a câmera desce para baixo da cobertura. A membrana translúcida foi testada e descartada: fica turva. |
| Entorno | Real, mas mais cinza e urbano que o parque verde da referência; prédios são volumes lisos; de perto, as árvores são facetadas. | Fase 7: variação de cor nos telhados, copas mais ricas no perfil alto. |
| Rampas monumentais | As quatro rampas helicoidais do Maracanã ainda não existem na cena. | Entram na especificação e no gerador antes da fase 3 terminar. |
| Vista de dentro (07, 08) | As cadeiras são pintadas nos degraus. A luz embaixo da cobertura melhorou com a adaptação de exposição, mas ainda está um pouco escura de dia. | Fase 4: cadeiras individuais no bloco e luz de rebatimento do gramado. |
| Céu e relevo de dia | O horizonte fica enevoado e as montanhas, pálidas. | Fase 7: ajuste fino de céu, névoa e cor do relevo. |
| Noite além de 650 m | O relevo fica escuro, sem luz de cidade: não tenho a linha da costa para não acender a Baía de Guanabara. | Só com dado de costa (OSM `natural=coastline`); fica registrado. |

## Desempenho (Chrome no Mac, tela de celular com escala 3)

| Perfil | Em movimento | Draw calls por quadro | Triângulos por quadro | Cena pronta |
|---|---|---|---|---|
| Alto | ~55 fps | 71 | 328 mil | 335 ms |
| Baixo | ~54 fps | 57 | 245 mil | 258 ms |

- O teto da medição é 60 fps (quadro do navegador). Parado, o perfil alto redesenha uma vez com GTAO.
- Bundle da cena: 704 KB (183 KB com gzip), sem imagem nenhuma: texturas, céu e ambiente são gerados.
- Números de celular de verdade só a partir da fase 5 (Expo Go).
