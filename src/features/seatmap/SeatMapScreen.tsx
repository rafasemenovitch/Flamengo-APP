/**
 * Escolha do lugar na compra: o mapa 3D do estádio (cena numa WebView) e a interface por cima,
 * toda em React Native. A cena desenha, anima a câmera e avisa dos toques; esta tela cuida do
 * resto: breadcrumb, folhas por nível, card do ingresso, reserva de 10 minutos, compra simulada,
 * carteira, oferta de cadastro facial e a lista acessível.
 */
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, Image, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, DemoBadge, ErrorState, Text, useTheme } from '@/design-system';
import { useAsync } from '@/hooks/useAsync';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { seatMapDemo, services } from '@/services';
import { StadiumLayout } from '@/services/seatmap/layout';
import { bestSeats, nearestGroup, seatState } from '@/services/seatmap/occupancy';
import type { Hold, MatchSeatMap } from '@/services/seatmap/SeatMapService';
import { formatCurrency, formatMatchDate } from '@/utils/format';
import { cardTitle } from '@/features/payments/PaymentParts';
import type { SavedCard } from '@/types/payments';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/navigation/types';
import { haptic } from '@/utils/haptics';

import compraDark from '../../../map/styles/compra-dark.json';
import compraLight from '../../../map/styles/compra-light.json';
import type { CompraMapInit, FromScene, NavTarget, ToScene, ViewMark } from '../../../seatmap/web/protocol';
import { BoxCard, HoldSummary, PurchaseDone, SeatTicketCard, TunnelTag, type SeatCardData } from './components/cards';
import { ExtraToggle, QuantityStepper, SceneTag, SeatLegend, SectorRail, Sheet, type RailItem } from './components/parts';
import { SeatList } from './components/SeatList';
import { SeatMapView, type SeatMapHandle } from './SeatMapView';
import { useSeatMapDemo } from './useSeatMapDemo';

type Mode =
  | { kind: 'browse' }
  | { kind: 'seat'; seatIds: string[]; sectorId: string; partial: boolean; image: string | null }
  | { kind: 'box'; boxId: string; image: string | null }
  /** Vista do lugar em tela cheia (cena 3D): de uma cadeira, um camarote ou da vista do setor livre. */
  | { kind: 'view'; back: Mode; seatId?: string }
  | { kind: 'hold'; hold: Hold; back: Mode }
  | { kind: 'done'; count: number; seatIds: string[]; sectorId: string };

/**
 * `fallback`: o que mostrar quando o estádio da partida não tem mapa de compra (jogo fora de casa):
 * a compra de sempre.
 */
export function SeatMapScreen({ matchId, fallback }: { matchId: string; fallback?: React.ReactNode }) {
  const navigation = useNavigation();
  const { colors, scheme, layout: L } = useTheme();
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const demo = useSeatMapDemo();
  const demoKey = `${demo.scenario}|${demo.soldOutSector}|${demo.planId}`;
  const [purchases, setPurchases] = useState(0);
  /** "Atualizar lugares": busca a ocupação de novo (outros podem ter comprado nesse meio tempo). */
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const data = useAsync(async () => {
    const [match, map] = await Promise.all([services.matches.getMatch(matchId), services.seatmap.getMatchSeatMap(matchId)]);
    // o mapa de compra é o do Modo Maracanã: mesmos dados do estádio
    const venue = await services.venueMap.getStadiumData(match.venue.id);
    return { match, map, venue };
  }, [matchId, demoKey, purchases, refreshKey]);
  const face = useAsync(() => services.profile.getFaceEnrollment(), [purchases]);

  const map: MatchSeatMap | undefined = data.data?.map;
  const layout = useMemo(() => (map ? new StadiumLayout(map.spec) : null), [map]);
  const scene = useRef<SeatMapHandle>(null);
  const [loaded, setLoaded] = useState(false);
  const [ready, setReady] = useState(false);
  const [sceneError, setSceneError] = useState(false);
  /** Trocar a chave remonta a cena do zero ("Tentar de novo"). */
  const [sceneKey, setSceneKey] = useState(0);
  const initSent = useRef<string | null>(null);
  const [nav, setNav] = useState<NavTarget>({ level: 'estadio' });
  const [quantity, setQuantity] = useState(1);
  const [mode, setMode] = useState<Mode>({ kind: 'browse' });
  const [sectorView, setSectorView] = useState<string | null>(null);
  const [extra, setExtra] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [tag, setTag] = useState<{ x: number; y: number; title: string; detail?: string } | null>(null);
  const [listOpen, setListOpen] = useState(false);
  /** Foto da vista do setor livre: só depois que a câmera para (no zoom contínuo o setor muda muito). */
  const viewTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const captures = useRef(new Map<string, (url: string | null) => void>());

  // ── vista do lugar: a cena 3D só aparece para isso. Monta escondida na primeira vista pedida e
  // fica pronta para as próximas (foto do card e "Ver a vista" para olhar em volta).
  const view3d = useRef<SeatMapHandle>(null);
  const [want3d, setWant3d] = useState(false);
  const [loaded3d, setLoaded3d] = useState(false);
  const ready3d = useRef(false);
  const queue3d = useRef<ToScene[]>([]);
  const init3d = useRef(false);
  /** Marcas de orientação (túnel dos jogadores) de cada foto e da vista aberta. */
  const [marksOf, setMarksOf] = useState<Record<string, ViewMark[]>>({});
  const [liveMarks, setLiveMarks] = useState<ViewMark[]>([]);
  /** Último uso da vista 3D (a cada pedido): depois de um tempo parada, ela sai da memória. */
  const [used3d, setUsed3d] = useState(0);
  const send3d = useCallback((msg: ToScene) => {
    setWant3d(true);
    setUsed3d((n) => n + 1);
    if (ready3d.current) view3d.current?.send(msg);
    else queue3d.current.push(msg);
  }, []);
  // a vista 3D pesa (WebGL, texturas, a vizinhança): 90 s sem uso, fora da tela cheia, ela fecha;
  // a próxima foto ou "Ver a vista" monta de novo
  useEffect(() => {
    if (!want3d || mode.kind === 'view') return;
    const t = setTimeout(() => {
      if (captures.current.size) return;
      ready3d.current = false;
      init3d.current = false;
      queue3d.current = [];
      setLoaded3d(false);
      setWant3d(false);
    }, 90_000);
    return () => clearTimeout(t);
  }, [want3d, used3d, mode.kind]);

  const capture = useCallback(
    (target: { seatId?: string; boxId?: string }) => {
      const requestId = `${Date.now()}-${Math.random()}`;
      return new Promise<string | null>((resolve) => {
        captures.current.set(requestId, resolve);
        send3d({ type: 'captureView', requestId, ...target });
        // a primeira vista espera a cena 3D montar
        setTimeout(() => captures.current.delete(requestId) && resolve(null), 20000);
      });
    },
    [send3d]
  );

  // a cena carregou e os dados chegaram: init (de novo quando os dados da demonstração mudam)
  useEffect(() => {
    if (!loaded || !map || !data.data) return;
    const key = `${matchId}|${demoKey}|${purchases}|${refreshKey}|${scheme}`;
    if (initSent.current === key) return;
    if (initSent.current) {
      scene.current?.send({ type: 'setOccupancy', occupancy: map.occupancy, sectorStates: map.sectorStates });
      scene.current?.send({ type: 'setTheme', theme: scheme === 'dark' ? 'escuro' : 'claro' });
    } else {
      scene.current?.send({
        type: 'init',
        spec: map.spec,
        theme: scheme === 'dark' ? 'escuro' : 'claro',
        surroundings: map.surroundings,
        map: compraInit(map, data.data.venue),
        quality: demo.quality === 'auto' ? undefined : demo.quality,
        matchDate: data.data.match.kickoff,
        sectorStates: map.sectorStates,
        occupancy: map.occupancy,
        reducedMotion: reduceMotion,
      });
    }
    initSent.current = key;
  }, [loaded, map, data.data, matchId, demoKey, purchases, refreshKey, scheme, demo.quality, reduceMotion]);

  /**
   * "Atualizar lugares": busca a ocupação de novo, diz quantos foram vendidos desde a última vez e
   * solta o lugar escolhido se ele acabou de ser vendido; depois o mapa e a lista se redesenham.
   */
  const refresh = async () => {
    if (!map || !layout || refreshing) return;
    haptic.select();
    setRefreshing(true);
    const free = (m: MatchSeatMap) => Object.values(m.availability.sectors).reduce((n, x) => n + (x?.free ?? 0), 0);
    try {
      const fresh = await services.seatmap.getMatchSeatMap(matchId, { refresh: true });
      const sold = Math.max(0, free(map) - free(fresh));
      const mineGone = mode.kind === 'seat' && mode.seatIds.some((id) => seatState(layout, fresh.availability, fresh.spec, id) !== 0);
      if (mineGone) {
        haptic.error();
        scene.current?.send({ type: 'clearSelection' });
        setMode({ kind: 'browse' });
        setNotice('Esse lugar acabou de ser vendido. Escolha outro.');
      } else setNotice(sold ? `Lugares atualizados · ${sold.toLocaleString('pt-BR')} vendidos desde a última vez` : 'Lugares atualizados · nada mudou');
      setRefreshKey((k) => k + 1);
    } catch {
      setNotice('Não deu para atualizar agora. Tente de novo.');
    } finally {
      setRefreshing(false);
    }
  };
  // a cena 3D da vista: mesmos dados da partida (sem o mapa)
  useEffect(() => {
    if (!loaded3d || !map || !data.data || init3d.current) return;
    init3d.current = true;
    view3d.current?.send({
      type: 'init',
      spec: map.spec,
      theme: scheme === 'dark' ? 'escuro' : 'claro',
      surroundings: map.surroundings,
      quality: demo.quality === 'auto' ? undefined : demo.quality,
      matchDate: data.data.match.kickoff,
      sectorStates: map.sectorStates,
      occupancy: map.occupancy,
      reducedMotion: reduceMotion,
    });
  }, [loaded3d, map, data.data, scheme, demo.quality, reduceMotion]);
  const onMessage3d = (m: FromScene) => {
    switch (m.type) {
      case 'loaded':
        return setLoaded3d(true);
      case 'ready':
        ready3d.current = true;
        queue3d.current.splice(0).forEach((x) => view3d.current?.send(x));
        return;
      case 'viewCaptured': {
        if (m.imageDataUrl) {
          const url = m.imageDataUrl;
          setMarksOf((cur) => ({ ...cur, [url]: m.marks ?? [] }));
        }
        const r = captures.current.get(m.requestId);
        captures.current.delete(m.requestId);
        r?.(m.imageDataUrl);
        return;
      }
      case 'viewMarks':
        return setLiveMarks(m.items);
      case 'seatViewOpened':
        // um quadro depois: a câmera já está no olho do torcedor
        requestAnimationFrame(() => setViewShown(true));
        return;
      case 'error':
        // sem 3D: as fotos não vêm e "Ver a vista" some; a compra continua
        ready3d.current = false;
        queue3d.current = [];
        captures.current.forEach((r) => r(null));
        captures.current.clear();
        return setWant3d(false);
    }
  };
  /** A vista aparece direto na cadeira: a cena 3D só fica visível depois de já estar lá. */
  const [viewShown, setViewShown] = useState(false);
  const openView = (target: { seatId?: string; boxId?: string }, back: Mode) => {
    setViewShown(false);
    send3d({ type: 'openSeatView', ...target, animate: false });
    setLiveMarks([]);
    setMode({ kind: 'view', back, seatId: target.seatId });
  };

  useEffect(() => {
    if (ready) scene.current?.send({ type: 'setReducedMotion', on: reduceMotion });
  }, [ready, reduceMotion]);
  useEffect(() => {
    if (ready) scene.current?.send({ type: 'setQuantity', quantity });
  }, [ready, quantity]);

  // a cena não ficou pronta em 15 s (aparelho sem 3D, memória): erro com a lista e "Tentar de novo"
  useEffect(() => {
    if (ready || sceneError || !map) return;
    const t = setTimeout(() => setSceneError(true), 15000);
    return () => clearTimeout(t);
  }, [ready, sceneError, map, sceneKey]);
  const retryScene = () => {
    initSent.current = null;
    setLoaded(false);
    setReady(false);
    setSceneError(false);
    setSceneKey((k) => k + 1);
  };

  // qualidade trocada no painel da demonstração: a cena recomeça no perfil novo
  const qualitySeen = useRef(demo.quality);
  useEffect(() => {
    if (qualitySeen.current === demo.quality) return;
    qualitySeen.current = demo.quality;
    initSent.current = null;
    setLoaded(false);
    setReady(false);
    setSceneError(false);
    setSceneKey((k) => k + 1);
  }, [demo.quality]);

  // leitor de tela ligado: a lista acessível abre sozinha (a cena 3D não é navegável por ele)
  const listShown = useRef(false);
  useEffect(() => {
    // na web não dá para saber (o React Native Web responde sempre "ligado"): só no aparelho
    if (!map || listShown.current || Platform.OS === 'web') return;
    let alive = true;
    AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (alive && on && !listShown.current) {
        listShown.current = true;
        setListOpen(true);
      }
    });
    return () => {
      alive = false;
    };
  }, [map]);

  const sector = (id?: string) => map?.spec.sectors.find((s) => s.id === id);
  const sectorLabel = (id?: string) => {
    const s = sector(id);
    if (!s || !map) return '';
    if (s.kind === 'camarote') return s.name.replace(/ \(.*\)$/, '').replace(/ e Tribuna/, '');
    return map.spec.sectors.filter((x) => x.ticketName === s.ticketName).length > 1 ? `${s.ticketName} · nível ${s.level}` : s.ticketName;
  };
  const gatesOf = (id?: string) => {
    const g = sector(id)?.gates ?? [];
    return `Portão ${g.join(' ou ')} · Rampa ${g.join(' ou ')}`;
  };

  /** Abre o card da cadeira com a foto do ponto de vista. */
  const openSeatCard = useCallback(
    async (seatIds: string[], partial: boolean) => {
      if (!map) return;
      const sectorId = map.spec.blocks.find((b) => b.id === seatIds[0]!.slice(0, seatIds[0]!.indexOf(':')))!.sectorId;
      setMode({ kind: 'seat', seatIds, sectorId, partial, image: null });
      const image = await capture({ seatId: seatIds[0] });
      setMode((m) => (m.kind === 'seat' && m.seatIds[0] === seatIds[0] ? { ...m, image } : m));
    },
    [map, capture]
  );

  const onMessage = (m: FromScene) => {
    switch (m.type) {
      case 'loaded':
        return setLoaded(true);
      case 'ready':
        return setReady(true);
      case 'error':
        return setSceneError(true);
      case 'perf':
        return seatMapDemo.set({ perf: { fps: m.fps, drawCalls: m.drawCalls, triangles: m.triangles } });
      case 'levelChanged':
        setNav(m.target);
        setTag(null);
        // o card da cadeira continua aberto se o mapa só chegou ao bloco dela (escolha pela lista,
        // "Escolher para mim")
        setMode((cur) =>
          cur.kind === 'hold' || cur.kind === 'done'
            ? cur
            : cur.kind === 'seat' && m.target.level === 'bloco' && cur.seatIds[0]!.startsWith(`${m.target.blockId}:`)
              ? cur
              : { kind: 'browse' }
        );
        setSectorView(null);
        clearTimeout(viewTimer.current);
        if (m.target.level === 'setor' && map && sector(m.target.sectorId)?.seatingRule === 'setorLivre') {
          // vista representativa: uma cadeira no meio do setor (meio da faixa, meio das fileiras)
          const mid = middleSeat(map, layout!, m.target.sectorId!);
          if (mid) viewTimer.current = setTimeout(() => capture({ seatId: mid }).then(setSectorView), 900);
        }
        return;
      case 'labels':
        return;
      case 'sectorTapped':
        haptic.select();
        if (!m.available) {
          const st = map?.sectorStates[m.sectorId];
          setNotice(st === 2 ? `${sectorLabel(m.sectorId)} esgotado` : `${sectorLabel(m.sectorId)} fora da venda nesta partida`);
        }
        return;
      case 'blockTapped':
        return haptic.select();
      case 'seatTapped':
        haptic.select();
        return void openSeatCard(m.seatIds, m.partial);
      case 'seatUnavailableTapped':
        haptic.error();
        setTag({ x: m.x, y: m.y, title: 'Ocupada', detail: 'Toque numa cadeira livre' });
        setTimeout(() => setTag(null), 1400);
        return;
      case 'boxTapped':
        if (nav.level === 'estadio') return;
        haptic.select();
        setMode({ kind: 'box', boxId: m.boxId, image: null });
        capture({ boxId: m.boxId }).then((image) => setMode((cur) => (cur.kind === 'box' && cur.boxId === m.boxId ? { ...cur, image } : cur)));
        return;
      case 'longPressed': {
        haptic.select();
        const s = sector(m.sectorId);
        const st = map?.sectorStates[m.sectorId];
        let title = sectorLabel(m.sectorId),
          detail = '';
        if (m.kind === 'sector') {
          const rule = s?.kind === 'camarote' ? 'Camarote' : s?.seatingRule === 'assentoMarcado' ? 'Lugar marcado' : 'Lugar livre no setor';
          detail = st === 2 ? 'Esgotado' : st === 1 ? 'Fora da venda' : `${rule} · a partir de ${formatCurrency(map?.prices[m.sectorId]?.plan ?? 0)}`;
        } else if (m.kind === 'block') {
          const b = map!.spec.blocks.find((x) => x.id === m.id)!;
          const free = map!.availability.blocks[b.id]!.reduce((n, x) => n + (x === 0 ? 1 : 0), 0);
          title = `Bloco ${b.label}`;
          detail = `${free} livres`;
        } else {
          const bx = map!.spec.boxes.find((x) => x.id === m.id)!;
          title = bx.label;
          detail = map!.availability.boxesSold[bx.id] ? 'Esgotado' : `${bx.capacity} lugares`;
        }
        setTag({ x: m.x, y: m.y + topBar, title, detail });
        return;
      }
      case 'longPressEnded':
        setTimeout(() => setTag(null), 1600);
        return;
      case 'viewCaptured': {
        const r = captures.current.get(m.requestId);
        captures.current.delete(m.requestId);
        r?.(m.imageDataUrl);
        return;
      }
      case 'seatViewClosed':
        return;
    }
  };

  // voltar (botão do app e do sistema): fecha o que estiver aberto, depois sobe um nível
  const goBack = useCallback(() => {
    if (listOpen) return setListOpen(false), true;
    if (mode.kind === 'view') {
      send3d({ type: 'closeSeatView' });
      setMode(mode.back);
      return true;
    }
    if (mode.kind === 'hold') return true;
    if (mode.kind === 'seat' || mode.kind === 'box') {
      scene.current?.send({ type: 'clearSelection' });
      setMode({ kind: 'browse' });
      return true;
    }
    if (nav.level !== 'estadio') {
      scene.current?.send({ type: 'back' });
      return true;
    }
    return false;
  }, [listOpen, mode, nav.level, send3d]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => sub.remove();
  }, [goBack]);

  // ── reserva e compra
  const keep = async () => {
    if (!map || (mode.kind !== 'seat' && mode.kind !== 'box' && !(mode.kind === 'view' && mode.back.kind === 'seat'))) return;
    const m = mode.kind === 'view' ? mode.back : mode;
    setBusy(true);
    try {
      const hold =
        m.kind === 'seat'
          ? await services.seatmap.holdSeats(matchId, m.sectorId, m.seatIds, m.seatIds.length)
          : m.kind === 'box'
            ? await services.seatmap.holdSeats(matchId, map.spec.boxes.find((b) => b.id === m.boxId)!.sectorId, [], map.spec.boxes.find((b) => b.id === m.boxId)!.capacity, m.boxId)
            : null;
      if (!hold) return;
      if (mode.kind === 'view') send3d({ type: 'closeSeatView' });
      haptic.success();
      setMode({ kind: 'hold', hold, back: m });
    } catch (e) {
      haptic.error();
      setNotice(e instanceof Error ? e.message : 'Não foi possível guardar os lugares.');
    } finally {
      setBusy(false);
    }
  };
  const holdSector = async (sectorId: string) => {
    setBusy(true);
    try {
      const hold = await services.seatmap.holdSeats(matchId, sectorId, [], quantity);
      haptic.success();
      setListOpen(false);
      setMode({ kind: 'hold', hold, back: { kind: 'browse' } });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Não foi possível guardar os lugares.');
    } finally {
      setBusy(false);
    }
  };
  const cancelHold = async () => {
    if (mode.kind !== 'hold') return;
    await services.seatmap.releaseHold(mode.hold.id);
    setMode(mode.back);
  };
  const expire = useCallback(() => {
    setMode((m) => {
      if (m.kind !== 'hold') return m;
      haptic.error();
      setNotice('O tempo de reserva acabou. Os lugares continuam sugeridos enquanto estiverem livres.');
      void services.seatmap.releaseHold(m.hold.id);
      return m.back;
    });
  }, []);
  // cartão que paga os ingressos: o padrão; "Trocar" escolhe outro e volta
  const [payCard, setPayCard] = useState<SavedCard | null>(null);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void services.payments.getCards().then((list) => alive && setPayCard(list.find((c) => c.isDefault) ?? list[0] ?? null));
      return () => {
        alive = false;
      };
    }, [])
  );
  const confirm = async () => {
    if (mode.kind !== 'hold' || !map) return;
    if (!payCard) {
      navigation.navigate('AddCard' as never);
      return;
    }
    setBusy(true);
    try {
      const member = map.prices[mode.hold.sectorId]?.planName != null;
      const hs = sector(mode.hold.sectorId)!;
      const total = map.prices[hs.id]!.plan * mode.hold.quantity + (hs.extras.includes('espaco-fla-plus') && extra ? map.espacoFlaPlus * mode.hold.quantity : 0);
      const paid = await services.payments.pay({
        amount: total,
        description: `Ingressos · ${matchLine}`,
        purpose: 'ingresso',
        choice: { kind: 'card', cardId: payCard.id, installments: 1 },
      });
      if (paid.status !== 'approved') {
        haptic.error();
        setNotice(paid.reason ?? 'Pagamento recusado. Tente outro cartão.');
        return;
      }
      const result = await services.seatmap.confirmPurchase(mode.hold.id, { type: member ? 'member' : 'full', espacoFlaPlus: extra });
      haptic.success();
      const seatIds = mode.hold.seatIds;
      setMode({ kind: 'done', count: result.tickets.length, seatIds, sectorId: mode.hold.sectorId });
      // a câmera voa até o lugar comprado, aceso
      if (seatIds.length) scene.current?.send({ type: 'highlightTicket', seatIds });
      setPurchases((n) => n + 1);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Não foi possível concluir.');
    } finally {
      setBusy(false);
    }
  };

  // ── ações da folha
  const autoPick = () => {
    if (!map || !nav.sectorId) return;
    const pick = bestSeats(map.spec, layout!, map.availability, nav.sectorId, quantity);
    if (!pick) return setNotice(`Não há ${quantity} lugares juntos livres neste setor.`);
    haptic.select();
    const ids = pick.map((s) => s.id);
    scene.current?.send({ type: 'selectSeats', seatIds: ids });
    setTimeout(() => void openSeatCard(ids, false), 1500);
  };
  const upgrade = () => {
    if (!map || mode.kind !== 'seat') return;
    const pick = bestSeats(map.spec, layout!, map.availability, 'maracana-mais', mode.seatIds.length);
    if (!pick) return;
    const ids = pick.map((s) => s.id);
    scene.current?.send({ type: 'selectSeats', seatIds: ids });
    setMode({ kind: 'browse' });
    setTimeout(() => void openSeatCard(ids, false), 1500);
  };
  /** Camarote escolhido na lista: o card dele, com a vista (como no mapa). */
  const pickBoxFromList = (boxId: string) => {
    setListOpen(false);
    haptic.select();
    scene.current?.send({ type: 'selectBox', boxId });
    setMode({ kind: 'box', boxId, image: null });
    capture({ boxId }).then((image) => setMode((cur) => (cur.kind === 'box' && cur.boxId === boxId ? { ...cur, image } : cur)));
  };
  const pickFromList = (seatId: string) => {
    if (!map) return;
    const group = nearestGroup(layout!, map.availability, map.spec, seatId, quantity) ?? [];
    const ids = group.length ? group.map((s) => s.id) : [seatId];
    setListOpen(false);
    scene.current?.send({ type: 'selectSeats', seatIds: ids });
    void openSeatCard(ids, group.length < quantity);
  };

  // ── dados derivados
  const railItems: RailItem[] = useMemo(() => {
    if (!map) return [];
    return map.spec.sectors
      .filter((s) => s.kind !== 'cativa' && s.kind !== 'imprensa' && map.sectorStates[s.id] !== 1)
      .map((s) => {
        const st = map.sectorStates[s.id];
        const free = map.availability.sectors[s.id];
        const few = free && free.free / free.total < 0.08;
        return {
          id: s.id,
          name: sectorLabel(s.id),
          price: s.kind === 'camarote' ? null : (map.prices[s.id]?.plan ?? null),
          status: st === 2 ? 'Esgotado' : s.kind === 'camarote' ? 'Camarotes' : few ? 'Últimos lugares' : null,
          disabled: st === 2,
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  const seatCard = (m: Extract<Mode, { kind: 'seat' }>): SeatCardData | null => {
    if (!map || !layout) return null;
    const seats = m.seatIds.map((id) => {
      const block = map.spec.blocks.find((b) => b.id === id.slice(0, id.indexOf(':')))!;
      return { block, seat: layout.seats(block).find((s) => s.id === id)! };
    });
    const first = seats[0]!,
      nums = seats.map((x) => x.seat.number);
    const s = sector(m.sectorId)!;
    const price = map.prices[m.sectorId]!;
    const mm = map.prices['maracana-mais'];
    const upgradeOk = m.sectorId === 'oeste-inferior' && mm && bestSeats(map.spec, layout, map.availability, 'maracana-mais', m.seatIds.length);
    return {
      sectorName: s.ticketName,
      level: s.level,
      gates: gatesOf(m.sectorId),
      block: first.block.label,
      row: first.seat.row,
      seats: nums.length > 1 ? `${Math.min(...nums)}–${Math.max(...nums)}` : String(nums[0]),
      plural: nums.length > 1,
      amount: price.plan * m.seatIds.length,
      planLabel: price.planName ?? 'Inteira',
      seed: first.seat.id,
      image: m.image,
      marks: m.image ? (marksOf[m.image] ?? []) : [],
      upgrade: upgradeOk ? { label: 'Maracanã Mais', extra: (mm.plan - price.plan) * m.seatIds.length } : null,
      partial: m.partial,
    };
  };

  // ── cabeçalho
  const [topBar, setTopBar] = useState(0);
  const crumbs: { text: string; to: NavTarget }[] = [{ text: map?.spec.name ?? 'Estádio', to: { level: 'estadio' } }];
  if (nav.level !== 'estadio' && nav.sectorId) crumbs.push({ text: sectorLabel(nav.sectorId), to: { level: 'setor', sectorId: nav.sectorId } });
  if (nav.level === 'bloco' && nav.blockId) crumbs.push({ text: `Bloco ${map?.spec.blocks.find((b) => b.id === nav.blockId)?.label ?? ''}`, to: nav });
  const match = data.data?.match;
  const matchLine = match ? `${match.homeTeam.shortName} × ${match.awayTeam.shortName} · ${formatMatchDate(match.kickoff)}` : '';

  // espaço coberto pela interface, para a cena enquadrar o estádio entre o topo e a folha
  const [sheetH, setSheetH] = useState(0);
  useEffect(() => {
    if (ready && height) scene.current?.send({ type: 'setInsets', top: topBar / height, bottom: sheetH / height });
  }, [ready, topBar, sheetH, height]);

  if (data.error?.name === 'SeatMapUnavailableError' && fallback) return <>{fallback}</>;
  if (data.error && !data.data)
    return (
      <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
        <ErrorState onRetry={data.reload} />
      </View>
    );

  const level = nav.level;
  const sec = sector(nav.sectorId);

  let sheet: React.ReactNode = null;
  if (mode.kind === 'done') {
    sheet = (
      <PurchaseDone
        count={mode.count}
        needsFace={face.data?.status !== 'enrolled'}
        onFace={() => navigation.navigate('FaceEnrollment' as never)}
        onTickets={() => navigation.navigate('TicketWallet' as never)}
      />
    );
  } else if (mode.kind === 'hold' && map) {
    const s = sector(mode.hold.sectorId)!;
    const price = map.prices[s.id]!;
    const box = mode.hold.boxId ? map.spec.boxes.find((b) => b.id === mode.hold.boxId) : undefined;
    const unit = box ? price.plan : price.plan;
    const lines = box
      ? [`${box.label} · ${box.capacity} lugares`]
      : mode.hold.seatIds.length && layout
        ? mode.hold.seatIds.map((id) => {
            const block = map.spec.blocks.find((b) => b.id === id.slice(0, id.indexOf(':')))!;
            const seat = layout.seats(block).find((x) => x.id === id)!;
            return `${s.ticketName} · Bloco ${block.label} · Fila ${seat.row} · Cadeira ${seat.number}`;
          })
        : [`${sectorLabel(s.id)} · lugar livre no setor`];
    const allowExtra = s.extras.includes('espaco-fla-plus');
    const total = unit * mode.hold.quantity + (allowExtra && extra ? map.espacoFlaPlus * mode.hold.quantity : 0);
    sheet = (
      <View style={{ gap: 10 }}>
        {allowExtra ? <ExtraToggle on={extra} price={map.espacoFlaPlus} onChange={setExtra} /> : null}
        <HoldSummary
          expiresAt={mode.hold.expiresAt}
          onExpire={expire}
          match={matchLine}
          lines={[...lines, gatesOf(s.id)]}
          unitLabel={box ? 'Camarote (por pessoa)' : (price.planName ?? 'Inteira')}
          unit={unit}
          quantity={mode.hold.quantity}
          extra={allowExtra ? { price: map.espacoFlaPlus, on: extra } : null}
          total={total}
          onConfirm={confirm}
          onCancel={cancelHold}
          busy={busy}
          payment={{
            label: payCard ? cardTitle(payCard) : null,
            onChange: () => (navigation as unknown as NativeStackNavigationProp<RootStackParamList>).navigate('PaymentMethods', { purpose: 'compra' }),
          }}
        />
      </View>
    );
  } else if (mode.kind === 'seat') {
    const d = seatCard(mode);
    if (d)
      sheet = (
        <SeatTicketCard
          data={d}
          busy={busy}
          onOpenView={() => openView({ seatId: mode.seatIds[0] }, mode)}
          onKeep={keep}
          onOther={() => {
            scene.current?.send({ type: 'clearSelection' });
            setMode({ kind: 'browse' });
          }}
          onUpgrade={upgrade}
        />
      );
  } else if (mode.kind === 'box' && map) {
    const bx = map.spec.boxes.find((b) => b.id === mode.boxId)!;
    sheet = (
      <BoxCard
        label={bx.label}
        area={sectorLabel(bx.sectorId)}
        level={bx.level}
        gates={`Portão\u00a0${sector(bx.sectorId)?.gates.join(' ou ')}`}
        capacity={bx.capacity}
        sold={!!map.availability.boxesSold[bx.id]}
        amount={map.boxPrices[bx.id] ?? 0}
        image={mode.image}
        marks={mode.image ? (marksOf[mode.image] ?? []) : []}
        busy={busy}
        onView={() => {
          openView({ boxId: bx.id }, mode);
        }}
        onKeep={keep}
      />
    );
  } else if (mode.kind === 'browse' && map) {
    if (level === 'estadio') {
      sheet = (
        <>
          <Text variant="titleM">Escolha seu setor</Text>
          <SectorRail items={railItems} selected={null} onPick={(id) => scene.current?.send({ type: 'goTo', target: { level: 'setor', sectorId: id } })} />
        </>
      );
    } else if (sec?.kind === 'camarote') {
      sheet = (
        <>
          <Text variant="displayM">{sectorLabel(sec.id)}</Text>
          <Text variant="bodyS" tone="secondary">
            Toque num camarote para ver a vista e os lugares.
          </Text>
        </>
      );
    } else if (sec && level === 'setor' && sec.seatingRule === 'assentoMarcado') {
      sheet = (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Text variant="titleL">{sectorLabel(sec.id)}</Text>
              <Text variant="bodyS" tone="secondary" numberOfLines={1}>
                Lugar marcado · {(map.availability.sectors[sec.id]?.free ?? 0).toLocaleString('pt-BR')} livres · Portão {sec.gates.join(' ou ')}
              </Text>
            </View>
            <Text variant="displayS">{formatCurrency(map.prices[sec.id]?.plan ?? 0)}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <QuantityStepper value={quantity} onChange={setQuantity} bare />
            <Button label="Escolher para mim" onPress={autoPick} fullWidth style={{ flex: 1 }} />
          </View>
        </>
      );
    } else if (sec && level === 'setor') {
      // compacta: a cena tem que continuar à vista; a foto da vista vira miniatura ao lado do nome
      sheet = (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            {sectorView ? (
              <Pressable
                onPress={() => {
                  const mid = middleSeat(map, layout!, sec.id);
                  if (mid) openView({ seatId: mid }, { kind: 'browse' });
                }}
                accessibilityRole="imagebutton"
                accessibilityLabel={`Vista do setor ${sectorLabel(sec.id)}. Toque para olhar em volta.`}
                style={{ width: 88, height: 50, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.bgRaised2 }}
              >
                <SectorViewImage uri={sectorView} />
              </Pressable>
            ) : null}
            <View style={{ flex: 1 }}>
              <Text variant="titleL" numberOfLines={1}>
                {sectorLabel(sec.id)}
              </Text>
              <Text variant="bodyS" tone="secondary" numberOfLines={1}>
                Lugar livre · Portão {sec.gates.join(' ou ')}
              </Text>
            </View>
            <Text variant="displayS">{formatCurrency(map.prices[sec.id]?.plan ?? 0)}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <QuantityStepper value={quantity} onChange={setQuantity} bare />
            <Button label="Continuar" onPress={() => holdSector(sec.id)} loading={busy} fullWidth style={{ flex: 1 }} />
          </View>
        </>
      );
    } else if (level === 'bloco') {
      sheet = (
        <>
          <SeatLegend />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text variant="bodyS" tone="secondary" style={{ flex: 1 }}>
              Toque numa cadeira livre. Numeração demonstrativa.
            </Text>
            <QuantityStepper value={quantity} onChange={setQuantity} bare />
          </View>
        </>
      );
    }
  }

  const showList = mode.kind === 'browse' && level !== 'bloco' && sec?.seatingRule !== 'setorLivre';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      {/* o leitor de tela não usa a cena 3D: o caminho dele é a lista (abre sozinha) */}
      <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SeatMapView key={sceneKey} ref={scene} onMessage={onMessage} background={colors.bgCanvas} />
      </View>
      {/* cena 3D da vista do lugar: montada na primeira vista pedida, escondida até "Ver a vista" */}
      {want3d ? (
        <View
          pointerEvents={mode.kind === 'view' ? 'auto' : 'none'}
          style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, opacity: mode.kind === 'view' && viewShown ? 1 : 0 }}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <SeatMapView ref={view3d} engine="3d" onMessage={onMessage3d} background={colors.bgCanvas} />
        </View>
      ) : null}

      {/* carregando: o nome do estádio enquanto a cena monta (sem spinner genérico) */}
      {!ready && !sceneError ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: height * 0.38, alignItems: 'center', gap: 6 }}>
          <Text variant="displayM">{map?.spec.name ?? ' '}</Text>
          <Text variant="bodyS" tone="secondary">
            Montando o estádio
          </Text>
        </View>
      ) : null}
      {sceneError ? (
        <View style={{ position: 'absolute', left: L.gutter, right: L.gutter, top: height * 0.35, gap: 12 }}>
          <Text variant="titleM">O mapa 3D não abriu neste aparelho.</Text>
          <Text variant="bodyS" tone="secondary">
            Dá para escolher o lugar pela lista, com os mesmos preços.
          </Text>
          <Button label="Escolher pela lista" onPress={() => setListOpen(true)} />
          <Button label="Tentar de novo" variant="secondary" onPress={retryScene} />
        </View>
      ) : null}

      {/* topo: voltar, onde você está e a partida */}
      <SafeAreaView
        edges={['top']}
        onLayout={(e) => setTopBar(e.nativeEvent.layout.height)}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, backgroundColor: colors.bgCanvas, borderBottomWidth: 1, borderColor: colors.lineHairline }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: L.gutter, minHeight: 52 }}>
          <Pressable
            onPress={() => !goBack() && navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Voltar"
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name="chevron-back" size={24} color={colors.inkPrimary} />
          </Pressable>
          <View style={{ flex: 1, marginRight: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'nowrap', overflow: 'hidden' }} accessibilityRole="header">
              {crumbs.map((c, i) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', flexShrink: i === crumbs.length - 1 ? 0 : 1, minWidth: 0 }}>
                  {i ? (
                    <Text variant="bodyS" tone="tertiary" style={{ marginHorizontal: 6 }}>
                      ›
                    </Text>
                  ) : null}
                  <Pressable
                    disabled={i === crumbs.length - 1}
                    onPress={() => {
                      haptic.select();
                      scene.current?.send({ type: 'goTo', target: c.to });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Voltar para ${c.text}`}
                    hitSlop={8}
                    style={{ flexShrink: 1, minWidth: 0 }}
                  >
                    <Text variant={i === crumbs.length - 1 ? 'titleM' : 'bodyM'} tone={i === crumbs.length - 1 ? 'primary' : 'secondary'} numberOfLines={1}>
                      {c.text}
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>
            <Text variant="bodyS" tone="secondary" numberOfLines={1}>
              {matchLine}
            </Text>
          </View>
          <Pressable
            onPress={() => void refresh()}
            disabled={refreshing}
            accessibilityRole="button"
            accessibilityLabel="Atualizar lugares"
            accessibilityHint="Busca de novo quais lugares ainda estão livres"
            hitSlop={6}
            style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', opacity: refreshing ? 0.4 : 1 }}
          >
            <Ionicons name="refresh" size={21} color={colors.inkPrimary} />
          </Pressable>
          <DemoBadge />
        </View>
      </SafeAreaView>

      {tag ? <SceneTag x={tag.x} y={tag.y} title={tag.title} detail={tag.detail} width={width} /> : null}

      {/* vizinhança do OpenStreetMap (ODbL): atribuição enquanto ela aparece */}
      {level === 'estadio' && map?.surroundings && mode.kind === 'browse' && ready && !sceneError ? (
        <Text variant="caption" tone="secondary" style={{ position: 'absolute', right: L.gutter, bottom: sheetH + 6 }} pointerEvents="none">
          © OpenStreetMap
        </Text>
      ) : null}

      {notice ? (
        <Pressable
          onPress={() => setNotice(null)}
          accessibilityRole="alert"
          style={{ position: 'absolute', left: L.gutter, right: L.gutter, top: topBar + 12, padding: 14, borderRadius: 12, backgroundColor: colors.bgRaised, borderWidth: 1, borderColor: colors.lineHairline }}
        >
          <Text variant="bodyM">{notice}</Text>
        </Pressable>
      ) : null}

      {/* vista do lugar em tela cheia: a cena 3D por cima do mapa, as marcas e os botões */}
      {mode.kind === 'view' ? (
        <>
          <ViewMarks marks={liveMarks} width={width} height={height} />
          {/* fundo escuro translúcido: os botões leem sobre o céu, o gramado ou o piso claro */}
          <SafeAreaView
            edges={['bottom']}
            style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: L.gutter, paddingTop: 14, paddingBottom: 12, gap: 10, backgroundColor: colors.scrim }}
          >
            <Text variant="bodyS" style={{ color: colors.inkOnRed }}>
              Vista aproximada · demonstração · arraste para olhar em volta
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {mode.back.kind === 'seat' ? (
                <>
                  <Button label="Escolher outro" variant="onMedia" onPress={goBack} style={{ flex: 1 }} />
                  <Button label="Confirmar lugar" onPress={keep} loading={busy} style={{ flex: 1 }} />
                </>
              ) : mode.back.kind === 'box' ? (
                <>
                  <Button label="Voltar" variant="onMedia" onPress={goBack} style={{ flex: 1 }} />
                  {map?.availability.boxesSold[mode.back.boxId] ? null : <Button label="Escolher camarote" onPress={keep} loading={busy} style={{ flex: 1 }} />}
                </>
              ) : (
                <Button label="Voltar" variant="onMedia" onPress={goBack} style={{ flex: 1 }} />
              )}
            </View>
          </SafeAreaView>
        </>
      ) : sheet && !sceneError ? (
        <Sheet
          onLayoutHeight={setSheetH}
          onDismiss={(mode.kind === 'browse' && level !== 'estadio') || mode.kind === 'seat' || mode.kind === 'box' ? () => void goBack() : undefined}
        >
          {sheet}
          {showList ? (
            <Button label="Escolher pela lista" variant="link" icon="list" onPress={() => setListOpen(true)} />
          ) : null}
        </Sheet>
      ) : null}

      {map && layout ? (
        <SeatList
          visible={listOpen}
          data={map}
          layout={layout}
          quantity={quantity}
          onQuantity={setQuantity}
          onClose={() => setListOpen(false)}
          matchLine={matchLine}
          onRefresh={() => void refresh()}
          refreshing={refreshing}
          notice={notice}
          onPickSeat={pickFromList}
          onPickSector={holdSector}
          onPickBox={pickBoxFromList}
        />
      ) : null}
    </View>
  );
}

function SectorViewImage({ uri }: { uri: string }) {
  return <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel="Vista do setor" />;
}

/**
 * O que o mapa de compra recebe: os dados do estádio (os mesmos do Modo Maracanã), os estilos da
 * compra e os nomes das áreas, um por nome de venda (Norte, Leste Inferior...), mais "Visitante".
 * Setores fora da venda (cativas, imprensa) e camarotes ficam sem nome no estádio.
 */
function compraInit(map: MatchSeatMap, venue: unknown): CompraMapInit {
  const visitor = new Set(map.visitorSectors);
  const groups = new Map<string, string[]>();
  for (const s of map.spec.sectors) {
    const name = visitor.has(s.id) ? 'Visitante' : map.sectorStates[s.id] === 1 || s.kind === 'camarote' ? null : s.ticketName;
    if (name) groups.set(name, [...(groups.get(name) ?? []), s.id]);
  }
  return {
    data: venue,
    styles: { light: compraLight, dark: compraDark },
    areaLabels: [...groups].map(([text, sectorIds]) => ({ text, sectorIds })),
    visitorSectors: map.visitorSectors,
  };
}

/**
 * Cadeira do meio de um setor (bloco do meio da faixa, fileira do meio, cadeira do meio): a vista
 * representativa dos setores de lugar livre.
 */
function middleSeat(map: MatchSeatMap, layout: StadiumLayout, sectorId: string): string | null {
  const blocks = map.spec.blocks.filter((b) => b.sectorId === sectorId);
  if (!blocks.length) return null;
  const tiers = [...new Set(blocks.map((b) => b.tierId))];
  const ring = blocks.filter((b) => b.tierId === tiers[0]);
  const block = ring[Math.floor(ring.length / 2)]!;
  const seats = layout.seats(block);
  const rows = [...new Set(seats.map((s) => s.row))];
  const row = rows[Math.floor(rows.length / 2)];
  const inRow = seats.filter((s) => s.row === row);
  return inRow[Math.floor(inRow.length / 2)]?.id ?? seats[0]?.id ?? null;
}

/** Nome do túnel dos jogadores em cima da vista aberta (posição em frações da tela). */
function ViewMarks({ marks, width, height }: { marks: ViewMark[]; width: number; height: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
      {marks.map((m) => (
        <TunnelTag key={m.kind} x={m.x * width} y={m.y * height} />
      ))}
    </View>
  );
}
