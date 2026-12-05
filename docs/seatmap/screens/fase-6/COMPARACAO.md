# Fase 6: o mapa passa a ser a compra

Prints do app (versão web exportada, 390 × 844), seguindo o caminho de verdade: Home → "Comprar ingresso".

| Print | O que mostra |
|---|---|
| 01-home | Home com o jogo do dia e "Comprar ingresso" |
| 02-comprar-abre-o-mapa | "Comprar ingresso" abre direto o mapa 3D (sem chave nenhuma ligada) |
| 03-compra-concluida | Lugar escolhido, reservado e comprado (compra simulada) |
| 04-carteira | O ingresso novo na carteira |
| 05-ingresso-com-bloco | O ingresso mostra setor, bloco, lugar (fila-cadeira) e portão |

## O que mudou

- **Mapa como padrão.** A chave `seatMap3D` nasce ligada. Todas as entradas da compra (Home, Jogos, Ingressos, detalhe do jogo, assistente) caem no mapa.
- **Compra antiga como reserva:** jogo em estádio sem mapa (fora de casa) e a opção "Compra antiga" no painel da demonstração, para a apresentação se algum aparelho falhar. Na web, `?mapa3d=0`.
- **Ingresso com lugar marcado:** o setor ganha a linha toda e embaixo vêm bloco, lugar e portão (antes, "Bloco 103 · O-7" era cortado).
- **Testes do serviço** (`seatmapService.test.ts`): preço do plano e da inteira, jogo sem mapa, reserva de 10 minutos, compra que grava bloco, fila e cadeira na carteira, lugar comprado sai da venda, reserva vencida não compra.

Os ajustes aprovados antes desta fase (zoom até a cadeira, pinça entre níveis, luz de dia natural, vizinhança real) continuam valendo.

## O que ainda falta (próximas fases)

- Fase 7: perfis de qualidade e metas de desempenho no aparelho, estados de erro e carregamento, acessibilidade e memória.
- Fase 8: estádio de teste, `NOVO-ESTADIO.md` e o `CLAUDE.md` com os dois mapas.
- Pedidos novos ficam para o fim (`docs/seatmap/AJUSTES.md`).
