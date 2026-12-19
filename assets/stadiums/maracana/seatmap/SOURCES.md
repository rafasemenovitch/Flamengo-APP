# Maracanã no mapa de compra: fontes e reconciliação

Dados do mapa 3D de escolha de lugar (seatmap). São **gerados**: `npm run seat:data` lê
`seatmap/tools/sources/maracana.ts` (curadoria) e os contornos do Modo Maracanã
(`assets/stadiums/maracana/*.geojson`, só leitura) e escreve `stadium.spec.json` e `surroundings.json`.
Não edite os JSON à mão.

Pesquisa feita em 05/12/2026.

## Fontes

| Id | Fonte | Data | Usada para |
|---|---|---|---|
| `manual2019` | [Manual da Instalação do Complexo do Maracanã (Anexo X), Gov. RJ](https://www.rj.gov.br/casacivil/sites/default/files/arquivos_paginas/13.Anexo%20X%20-%20Manual%20de%20Instala%C3%A7%C3%A3o_0.pdf) | 2019 | Fig. 12 (setorização), Fig. 14 e 15 (área de competição e túnel dos jogadores), **Mapas de Assentos 1 a 5** (lugares de cada bloco e camarote, lugares especiais), portões por nível (pp. 30–31), fileiras A–Z e AA–ZZ e vomitórios (p. 29, Fig. 20), Maracanã Mais (p. 38) |
| `escopo2019` | [Guia de Escopo Operacional (Anexo XI)](https://www.rj.gov.br/casacivil/sites/default/files/arquivos_paginas/14.Anexo%20XI%20-%20Guia%20de%20Escopo%20Operacional_0.pdf) | 2019 | Conferência de capacidade e áreas premium |
| `modoMaracana` | `assets/stadiums/maracana/SOURCES.md` | 11/2026 | Referencial, gramado, borda frontal, fachada, cobertura, pilares, portões e ids de setor |
| `osm` | OpenStreetMap (Overpass), © OpenStreetMap contributors, ODbL | 05/12/2026 | Fachada, abertura da cobertura e entorno (ruas, prédios, áreas verdes, árvores, trilhos) |
| `diariodorio2026` | [Diário do Rio](https://diariodorio.com/esporte/flamengo/2026/09/18/flamengo-se-classifica-mas-cobranca-por-lugares-marcados-provoca-confusoes-no-maracana.html) | 18/09/2026 | Lugar marcado cobrado no Oeste Inferior |
| `goal2025` | [Goal](https://www.goal.com/br/listas/setor-maracana-onde-torcida-flamengo-esta-proibida-ficar-em-pe-jogos/blt0fce4c58cc7a7043) | 30/01/2025 | Maracanã Mais: assistir sentado |
| `lance2024` | [Lance!](https://www.lance.com.br/flamengo/ingressos-do-flamengo-onde-comprar.html) | 18/10/2024 | Setores vendidos; biometria "especialmente" no Oeste Inferior e no Maracanã Mais |
| `netvasco2026` | [NetVasco (cita o site oficial do Flamengo)](https://www.netvasco.com.br/n/383486/informacoes-sobre-ingressos-para-urubu-x-vasco) | 23/04/2026 | Setores à venda e preços por plano, Espaço Fla+, biometria como único acesso, Sul inteiro ao visitante em clássico |
| `lancePenarol` | [Lance! (Flamengo × Peñarol)](https://www.lance.com.br/flamengo/penarol-libertadores.html) | s/d | Sul nível 1 aberto ao Flamengo, níveis 2 e 5 ao visitante |
| `wikipedia` | [Wikipédia: Estádio do Maracanã](https://pt.wikipedia.org/wiki/Est%C3%A1dio_do_Maracan%C3%A3) | consulta 05/12/2026 | Cores das cadeiras, membrana tensionada |
| `sbp` | [schlaich bergermann partner](https://www.sbp.de/en/project/stadium-maracana-estadio-jornalista-mario-filho/) | consulta 05/12/2026 | Cobertura: membrana de fibra de vidro com PTFE, anel de compressão e cabos |

## O que está confirmado

- **Lugares de cada bloco e de cada camarote** (Mapas de Assentos 1 a 5): 28.223 no nível 1, 23.121 no nível 2,
  9.954 no nível 3, 14.140 no nível 5 e 2.200 em camarotes, total **77.638** (igual à tabela da p. 18). O
  gerador produz exatamente esse número em cada bloco; o teste `seatmapSpec.test.ts` confere.
- **Ordem dos blocos** e **divisão entre setores**: blocos divididos aparecem em partes, como no manual
  (103 e 105 entre Oeste Inferior e Maracanã Mais; 117 e 121 entre Leste Inferior e Leste Mais; pontas
  de 48 lugares de 101, 107, 116 e 122 nos cantos).
- **Lugares especiais** por bloco (cadeirante, obeso e acompanhantes): contagem do manual.
- **Fileiras** identificadas de A a Z e de AA a ZZ (p. 29).

## Túnel dos jogadores

Meio-campo, lado Oeste, entre os dois bancos de reservas (`fonte_unica`, `manual2019`):

- **Fig. 15** (área total do campo): a boca do túnel aparece no meio da lateral dos bancos, saindo de baixo da arquibancada.
- **Fig. 14** (área de competição, em verde): vestiários e acesso ao gramado ficam do lado do Hall da Tribuna de Honra e do Acesso VIP, que é o Oeste.
- Largura (5 m) estimada pela figura. Páginas de passeio turístico confirmam que o tour passa pelo túnel, sem dizer o lado; não entram como fonte.

Na vista do lugar, a cena marca o túnel e o app escreve "Túnel dos jogadores" por cima (orientação: do Leste, o túnel fica do outro lado do campo; do Oeste, logo abaixo, na frente).

## Regras de venda (jogos do Flamengo)

| Setor | Regra | Venda | Fonte |
|---|---|---|---|
| Norte (níveis 1, 2 e 5) | Setor livre | Sim | `netvasco2026`, `lance2024` |
| Sul (níveis 1, 2 e 5) | Setor livre | Depende da partida (ver visitante) | `lancePenarol`, `netvasco2026` |
| Leste Inferior | Setor livre, com Espaço Fla+ | Sim | `netvasco2026` |
| Leste Superior | Setor livre | Sim | `netvasco2026` |
| Oeste Inferior | **Assento marcado**, com Espaço Fla+ | Sim | `diariodorio2026`, `netvasco2026` |
| Maracanã Mais | **Assento marcado** | Sim | `goal2025`, `netvasco2026` |
| Leste Mais | Setor livre | Fora do mapa por padrão | `manual2019` (ver divergências) |
| Camarotes | Camarote inteiro | Demonstrativa | `manual2019` |
| Cativas e imprensa | — | Não | `manual2019` |

O Diário do Rio fala em "alguns setores" com lugar marcado sem listá-los. Nenhuma outra fonte nomeia setores
além do Oeste Inferior e do Maracanã Mais. Como as regras mudam, `seatingRule` fica na especificação.

## Reconciliação das divergências

| Dado | Fonte 1 | Fonte 2 | Decisão | Motivo |
|---|---|---|---|---|
| Biometria facial | Pedido: Oeste Inferior e Maracanã Mais | `netvasco2026`: "o único meio de acesso ao estádio é a sua biometria facial" | **Todos os setores vendáveis** exigem biometria | A fonte mais recente cita o site oficial. O `lance2024` diz "especialmente", não "somente". |
| Setor visitante | `netvasco2026` (clássico com o Vasco): Sul inteiro | `lancePenarol`: Flamengo no Sul nível 1, visitante nos níveis 2 e 5 | Dois **presets por partida**: `sul-inteiro` (clássicos) e `sul-superior` (padrão) | Varia por jogo. A Fig. 12 mostra ainda uma terceira divisão (lado B do Sul: blocos 108–110, 201–207, 512–517), registrada mas não modelada, porque não coincide com setores. |
| Blocos do nível 2 Sul × Norte | Manual, Mapa 2: 201–**219** Sul, 220–238 Norte | Modo Maracanã: 201–218 Sul, **219**–238 Norte | **219 no Sul** | O mapa de assentos é a tabela detalhada; o Modo Maracanã fica como está. |
| Leste Mais | `manual2019`: premium nos blocos 117–121 (4.794) | Busca de 2026 lista Leste Mais à venda | Na especificação, `purchasable: false` | Não está na lista de setores pedida. Liga-se em `sources/maracana.ts`. |
| Lounge Bossa Nova (camarotes 258–260) | Manual: aparece na lista | Os 675 lugares do Leste nível 2 já fecham sem ele | Espaço desenhado, **sem lotação e fora da venda** | Lotação não publicada. |
| Preços | `SECTOR_OFFERS` do app (demonstrativo) | `netvasco2026`: preços 2026 por plano (Maraca 1, 2 e 3, público geral, meia) | Fase 5 usa os preços de 2026 por plano; Maracanã Mais R$ 600 (público geral) | Fonte mais recente e por plano de sócio. |
| Espaço Fla+ | `netvasco2026`: buffet e bebida inclusos | — | Só o nome e o preço no app | Regra do projeto: nada de bebida alcoólica em texto ou ícone. |

## O que é estimado (aparece como "demonstração" na tela)

- **Geometria dos anéis:** número de fileiras, degrau (0,80 a 0,85 m de profundidade, espelho de 0,28 a 0,40 m),
  alturas e recuos. O número de fileiras de cada anel é o menor que acomoda a contagem oficial de todos os
  blocos; o resultado (inferior com 35 fileiras a 19,5°, superiores a 26°, topo a 33 m) bate com os cortes
  do manual (Figs. 14 e 15) e com o perfil do Modo Maracanã.
- **Ângulo de cada bloco:** sai da contagem; não é medido em planta.
- **Numeração das cadeiras** (sentido, início) e **posição dos lugares especiais** dentro do bloco.
- **Vomitórios:** um por bloco, entre as fileiras BB e CC no anel inferior (Fig. 20) e no meio dos superiores.
- **Posição dos camarotes:** ordem do manual distribuída pela reta Oeste e Leste, largura pela lotação.
- **Cobertura:** contornos do OSM (confirmados); alturas de 35 m na borda externa e 32 m na interna (estimadas).
- **Cores das cadeiras:** amarelo junto ao campo, depois azuis e branco, quase ao acaso (`wikipedia`); tons
  e pesos por anel são estimados.
- **Telões, refletores e faixas de LED:** posição e quantidade estimadas, sem marca nenhuma.
- **Bancos de reservas:** lado Oeste, posição estimada.

## Cena de compra: o que fica de fora e o acabamento

- **Cobertura:** `roof` (contornos do OSM, alturas estimadas). Ficou desligada enquanto a cena 3D servia para escolher o
  lugar de cima; desde a unificação a escolha é no mapa e a cena só mostra a vista do lugar, então a cobertura voltou
  (`scene.roof: true`, 12/2026).
- **Entorno:** ruas, prédios, árvores, trilhos e relevo (OSM) foram para `seatmap/web/arquivo/entorno/`, sem uso,
  como material para o Modo Maracanã (`scene.surroundings: false`).
- **Anel branco e fachada baixa** (`rim`): acabamento da cena, não um elemento real do estádio (`estimado`). As 60
  pilastras seguem os eixos estruturais P00–P59 (manual, Fig. 10).
- **Corredores do Maracanã Mais em grafite:** escolha visual para distinguir a área premium de cima (`estimado`).
- **Refletores** em suportes sobre o anel: posição de cena, sem fonte.

## Licenças

- OpenStreetMap: ODbL, atribuição "© OpenStreetMap contributors" na tela do mapa.
- Nenhuma textura, imagem ou HDR externo até aqui: tudo é gerado por código.
