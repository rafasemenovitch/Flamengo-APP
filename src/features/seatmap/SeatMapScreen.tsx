/**
 * Escolha do lugar na compra: o mapa 3D do estádio (cena numa WebView) e a interface por cima,
 * toda em React Native. A cena desenha, anima a câmera e avisa dos toques; esta tela cuida do
 * resto: breadcrumb, folhas por nível, card do ingresso, reserva de 10 minutos, compra simulada,
 * carteira, oferta de cadastro facial e a lista acessível.
 */
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, Image, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, DemoBadge, ErrorState, Text, useTheme } from '@/design-system';
import { useAsync } from '@/hooks/useAsync';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { seatMapDemo, services } from '@/services';
import { StadiumLayout } from '@/services/seatmap/layout';
import { bestSeats, nearestGroup } from '@/services/seatmap/occupancy';
import type { Hold, MatchSeatMap } from '@/services/seatmap/SeatMapService';
import { formatCurrency, formatMatchDate } from '@/utils/format';
import { haptic } from '@/utils/haptics';

import type { FromScene, NavTarget } from '../../../seatmap/web/protocol';
import { BoxCard, HoldSummary, PurchaseDone, SeatTicketCard, type SeatCardData } from './components/cards';
import { ExtraToggle, QuantityStepper, SceneLabels, SceneTag, SeatLegend, SectorRail, Sheet, type RailItem } from './components/parts';
import { SeatList } from './components/SeatList';
import { SeatMapView, type SeatMapHandle } from './SeatMapView';
import { useSeatMapDemo } from './useSeatMapDemo';

type Mode =
  | { kind: 'browse' }
  | { kind: 'seat'; seatIds: string[]; sectorId: string; partial: boolean; image: string | null }
  | { kind: 'box'; boxId: string; image: string | null }
  | { kind: 'view'; back: Mode }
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
  const data = useAsync(async () => {
    const [match, map] = await Promise.all([services.matches.getMatch(matchId), services.seatmap.getMatchSeatMap(matchId)]);
    return { match, map };
  }, [matchId, demoKey, purchases]);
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
  /** Posições dos nomes que a cena manda (câmera parada). */
  const [labelPts, setLabelPts] = useState<Extract<FromScene, { type: 'labels' }>['items']>([]);
  /** Foto da vista do setor livre: só depois que a câmera para (no zoom contínuo o setor muda muito). */
  const viewTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const captures = useRef(new Map<string, (url: string | null) => void>());

  const capture = useCallback((target: { seatId?: string; boxId?: string }) => {
    const requestId = `${Date.now()}-${Math.random()}`;
    return new Promise<string | null>((resolve) => {
      captures.current.set(requestId, resolve);
      scene.current?.send({ type: 'captureView', requestId, ...target });
      setTimeout(() => captures.current.delete(requestId) && resolve(null), 4000);
    });
  }, []);

  // a cena carregou e os dados chegaram: init (de novo quando os dados da demonstração mudam)
  useEffect(() => {
    if (!loaded || !map || !data.data) return;
    const key = `${matchId}|${demoKey}|${purchases}|${scheme}`;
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
        quality: demo.quality === 'auto' ? undefined : demo.quality,
        matchDate: data.data.match.kickoff,
        sectorStates: map.sectorStates,
        occupancy: map.occupancy,
        reducedMotion: reduceMotion,
      });
    }
    initSent.current = key;
  }, [loaded, map, data.data, matchId, demoKey, purchases, scheme, demo.quality, reduceMotion]);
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
        setMode((cur) => (cur.kind === 'hold' || cur.kind === 'done' ? cur : { kind: 'browse' }));
        setSectorView(null);
        clearTimeout(viewTimer.current);
        if (m.target.level === 'setor' && map && sector(m.target.sectorId)?.seatingRule === 'setorLivre') {
          const pick = bestSeats(map.spec, layout!, map.availability, m.target.sectorId!, 1);
          if (pick) viewTimer.current = setTimeout(() => capture({ seatId: pick[0]!.id }).then(setSectorView), 1700);
        }
        return;
      case 'labels':
        return setLabelPts(m.items);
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
      scene.current?.send({ type: 'closeSeatView' });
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
  }, [listOpen, mode, nav.level]);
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
      if (mode.kind === 'view') scene.current?.send({ type: 'closeSeatView' });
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
  const confirm = async () => {
    if (mode.kind !== 'hold' || !map) return;
    setBusy(true);
    try {
      const member = map.prices[mode.hold.sectorId]?.planName != null;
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

  // nomes sobre a cena: no estádio, um por área (Norte, Leste Inferior, Visitante...), no centro
  // dos setores dela; num setor, o número de cada bloco
  const sceneLabels = (() => {
    if (!map || mode.kind !== 'browse' || !ready) return [];
    const visible = (y: number) => y > topBar + 14 && y < height - sheetH - 14;
    if (level === 'setor')
      // números dos blocos só onde o lugar é marcado (no setor livre o bloco não importa)
      return labelPts
        .filter(() => sec?.seatingRule === 'assentoMarcado')
        .filter((p) => p.kind === 'block' && visible(p.y))
        .map((p) => ({ key: p.id, kind: 'block' as const, x: p.x, y: p.y, text: map.spec.blocks.find((b) => b.id === p.id)?.label ?? '' }));
    const visitor = new Set(map.visitorSectors);
    const groups = new Map<string, { x: number; y: number; n: number }>();
    for (const p of labelPts) {
      if (p.kind !== 'sector') continue;
      const s = sector(p.id);
      if (!s) continue;
      // camarotes ficam sem nome no estádio (são pequenos e se chega a eles pelo trilho)
      const name = visitor.has(s.id) ? 'Visitante' : map.sectorStates[s.id] === 1 || s.kind === 'camarote' ? null : s.ticketName;
      if (!name) continue;
      const g = groups.get(name) ?? { x: 0, y: 0, n: 0 };
      g.x += p.x;
      g.y += p.y;
      g.n += 1;
      groups.set(name, g);
    }
    // áreas maiores primeiro; um nome que encostaria noutro já posto fica de fora
    const placed: { key: string; kind: 'sector'; text: string; x: number; y: number }[] = [];
    for (const [text, g] of [...groups].sort((a, b) => b[1].n - a[1].n)) {
      const it = { key: text, kind: 'sector' as const, text, x: g.x / g.n, y: g.y / g.n };
      if (!visible(it.y)) continue;
      if (placed.some((q) => Math.abs(q.y - it.y) < 22 && Math.abs(q.x - it.x) < (q.text.length + it.text.length) * 3.6)) continue;
      placed.push(it);
    }
    return placed;
  })();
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
          onOpenView={() => {
            scene.current?.send({ type: 'openSeatView', seatId: mode.seatIds[0] });
            setMode({ kind: 'view', back: mode });
          }}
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
        gates={`Portão ${sector(bx.sectorId)?.gates.join(' ou ')}`}
        capacity={bx.capacity}
        sold={!!map.availability.boxesSold[bx.id]}
        amount={map.boxPrices[bx.id] ?? 0}
        image={mode.image}
        busy={busy}
        onView={() => {
          scene.current?.send({ type: 'openSeatView', boxId: bx.id });
          setMode({ kind: 'view', back: mode });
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
              <View style={{ width: 88, height: 50, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.bgRaised2 }}>
                <SectorViewImage uri={sectorView} />
              </View>
            ) : null}
            <View style={{ flex: 1 }}>
              <Text variant="titleL" numberOfLines={1}>
                {sectorLabel(sec.id)}
              </Text>
              <Text variant="bodyS" tone="secondary" numberOfLines={1}>
                Lugar livre no setor · Portão {sec.gates.join(' ou ')}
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
          <SeatLegend palette={map.spec.seat.palette.map((p) => p.color)} />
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
          <DemoBadge />
        </View>
      </SafeAreaView>

      <SceneLabels items={sceneLabels} />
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

      {/* vista do lugar em tela cheia: só os botões, a cena 3D por trás */}
      {mode.kind === 'view' ? (
        <SafeAreaView edges={['bottom']} style={{ position: 'absolute', left: L.gutter, right: L.gutter, bottom: 12, gap: 10 }}>
          <Text variant="bodyS" style={{ color: colors.inkOnRed, textShadowColor: colors.scrim, textShadowRadius: 4 }}>
            Vista aproximada · demonstração · arraste para olhar em volta
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label={mode.back.kind === 'box' ? 'Voltar' : 'Escolher outro'} variant="onMedia" onPress={goBack} style={{ flex: 1 }} />
            {mode.back.kind === 'box' && map?.availability.boxesSold[mode.back.boxId] ? null : (
              <Button label={mode.back.kind === 'box' ? 'Escolher camarote' : 'Confirmar lugar'} onPress={keep} loading={busy} style={{ flex: 1 }} />
            )}
          </View>
        </SafeAreaView>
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
          onPickSeat={pickFromList}
          onPickSector={holdSector}
        />
      ) : null}
    </View>
  );
}

function SectorViewImage({ uri }: { uri: string }) {
  return <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel="Vista do setor" />;
}
