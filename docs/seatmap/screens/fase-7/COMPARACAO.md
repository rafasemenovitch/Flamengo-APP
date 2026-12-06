# Fase 7: desempenho, estados, acessibilidade e memória

## Desempenho (medido na página de dev, 390 × 844, densidade 3×, GPU do Mac)

| Perfil | Pronta em | Em movimento | Desenhos por quadro | Triângulos (estádio / bloco) | Texturas |
|---|---|---|---|---|---|
| alto | 383 ms | 59 fps | 100 (estádio), 46 (bloco) | 305 mil / 681 mil | 16 |
| baixo | 241 ms | 61 fps | 99 (estádio), 21 (bloco) | 242 mil / 295 mil | 8 |

No celular os números são outros; por isso a cena se ajusta sozinha (abaixo).

## O que mudou

- **Sombra menor:** alto 2048 (era 4096, ~64 MB de memória de vídeo), baixo 1024. A sombra é assada uma vez só.
- **Qualidade que se ajusta ao aparelho:** se a câmera anda abaixo de ~28 quadros por segundo por mais de 1,2 s, a cena desce um passo (resolução −0,25 até 1×; depois sem a oclusão de tela).
- **Medição:** depois de cada movimento a cena manda fps, desenhos e triângulos; o painel da demonstração mostra ("Último movimento: …").
- **Qualidade no painel:** trocar Alta/Baixa remonta a cena no perfil novo (antes não mudava nada).
- **3D que não abre:** se a cena não fica pronta em 15 s, ou o sistema derruba o contexto 3D (memória, app em segundo plano), aparece "O mapa 3D não abriu neste aparelho" com **Escolher pela lista** e **Tentar de novo** (remonta a cena). Sem a cena, some o trilho de setores e a atribuição do mapa (`01-sem-3d`, Chrome com 3D desligado).
- **Leitor de tela:** a cena e os nomes sobre ela ficam fora do foco; com o VoiceOver/TalkBack ligado, a lista acessível abre sozinha (no aparelho; na web não dá para detectar).
- **Memória:** a geometria das cadeiras é uma só, reaproveitada a cada bloco; ao sair da tela a WebView é destruída e tudo vai junto.
- **Teste:** os perfis não passam do limite de sombra de um celular.

## O que falta conferir

- Os números num iPhone e num Android intermediário de verdade (Expo Go): a meta é pronta em < 3 s, 60 fps no iPhone e ≥ 30 fps no Android.
