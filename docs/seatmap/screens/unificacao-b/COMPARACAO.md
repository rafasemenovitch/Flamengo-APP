# Unificação, fase B: as cadeiras no mapa

| Print | O que mostra |
|---|---|
| 01 | Bloco 103: cada cadeira no lugar exato (bloco escolhido e vizinhos). Livre em vermelho claro, ocupada em cinza, cadeirante em azul |
| 02 | Toque numa cadeira: a livre mais perto do dedo, com o grupo da quantidade; card com bloco, fila e cadeira |
| 03 | Pinça bem perto: o número de cada cadeira aparece |
| 04 | "Escolher para mim": o lugar escolhido no vermelho do app, com contorno preto |
| 05 | Reserva de 10 minutos |
| 06 | Camarotes: de perto, numerados; o tocado fica em vermelho e abre o card; esgotados em cinza |
| 07 | Bloco no tema escuro |

## Como funciona

- As cadeiras saem da mesma especificação e do mesmo layout da cena 3D (`StadiumLayout`), convertidas para o mapa pelo referencial comum (`src/services/seatmap/geo.ts`): a "103:O:7" do mapa é a mesma da vista 3D (fase C).
- Zoom até 23: o bloco abre com ele inteiro na largura da tela; a pinça chega até a cadeira do tamanho do dedo. A área de toque cresce com a cadeira na tela; ocupada avisa "Ocupada".
- Cores das cadeiras num lugar só (`src/services/seatmap/colors.ts`), lidas pelo estilo do mapa e pela legenda.
- Camarotes de níveis diferentes ficam um sobre o outro na planta: dentro de um setor de camarotes só aparecem os dele.
- Teste: o estilo da compra não tem banheiros, comida, estações, rota nem "você no mapa".
- Modo Maracanã: os estilos dele saem idênticos do gerador.

## Ainda não (fase C)

- A foto "Sua vista" / "Vista do camarote" e o "Ver a vista" (olhar em volta) voltam com a cena 3D, carregada só quando pedida.
