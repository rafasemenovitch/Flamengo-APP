# Unificação, fase E: acabamento e entrega

## Furos na vista 3D (pedido)

- **Arquibancada vazada:** o anel do topo acompanhava a altura de cada trecho da arquibancada; onde o
  anel de cima é mais baixo (as cativas, no Oeste, e os cantos vizinhos), sobrava céu acima dele. Agora
  o anel tem a mesma altura em toda a volta, como a fachada de verdade, e a parede de fechamento sobe
  do fundo de cada trecho até ele (01, 02: antes e depois, da marca do pênalti olhando o Oeste e o
  canto sudoeste). Conferido também com uma volta completa a partir de uma cadeira do Leste.
- **Faixa cinza no camarote:** o olho ficava 0,9 m atrás do vidro, no meio de um camarote de ~1,7 m;
  as divisórias laterais entravam no quadro. Agora o olho fica rente ao vidro, como quem chega na
  frente do camarote (03, 04: antes e depois, nível 2 e nível 3).

## No app (05–09)

Estádio em 3D com as áreas nomeadas; Oeste plano; card com a vista e o túnel; camarote com a vista
nova, sem a faixa.

## Entrega

- `CLAUDE.md`: a seção do mapa de compra descreve o mapa unificado (um estádio só no app, a compra no
  motor do Modo Maracanã, o 3D só para a vista, a lista sem mapa, o que é gerado e como conferir).
- `docs/seatmap/NOVO-ESTADIO.md`: o estádio novo precisa dos dados do mapa do estádio e de uma
  especificação no mesmo centro e rumo; túnel dos jogadores com fonte.
- Falhas cobertas: mapa que não abre (erro com a lista e "Tentar de novo"), 3D que não abre (o card fica
  sem foto e sem "Ver a vista"; a compra continua), lugar vendido enquanto se olhava ("Atualizar
  lugares" e a checagem na reserva).

## Ainda falta conferir no aparelho

Desempenho com o mapa e a vista 3D juntos (duas WebViews) num iPhone e num Android intermediário,
pelo Expo Go.

## Acabamento (depois da revisão)

- **Visual:** preço do camarote numa linha só ("R$ 8.740", sem centavos quando é redondo e passa de
  mil; 12); no setor livre, "Lugar livre · Portão D" inteiro (10); na grade da lista, quando a
  fileira é mais larga que a tela, o aviso "Deslize para o lado: até 41 cadeiras por fileira" (11);
  "Portão A" não quebra mais com o "A" sozinho.
- **Memória:** a vista 3D sai da memória depois de 90 s sem uso (fora da tela cheia); a próxima foto
  ou "Ver a vista" monta de novo.
- **Medição do mapa de compra** (app exportado, 390 × 844 @3×, placa de vídeo do Mac):

| | |
|---|---|
| Mapa pronto | 0,34 s dentro do mapa; 1,5 s desde abrir a tela |
| Arrastando no estádio em 3D | 60 fps |
| Pinçando | 60 fps |
| Arrastando no bloco com as cadeiras | 60 fps |
| Memória JavaScript | ~92 MB só o mapa; ~139 MB com a vista 3D carregada (+47 MB, liberados depois de 90 s parada) |

No celular os números são outros; a conferência final é no Expo Go.
