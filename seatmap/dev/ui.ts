/**
 * Interface provisória da página de dev (fase 4): prévia do que vira React Native na fase 5, com
 * os tokens e as fontes do app. Folha inferior por nível, card estilo ingresso da cadeira, card do
 * camarote e a vista do lugar em tela cheia.
 */
import type { SeatPlace, StadiumSpec } from '../../src/services/seatmap/types';

/** Preço por setor no plano do torcedor de demonstração (Nação Maraca 2, NetVasco 04/2026). */
export const PLAN = 'Nação Maraca 2';
export const PRICE: Record<string, number> = {
  'norte-inferior': 42,
  'norte-superior-2': 42,
  'norte-superior-5': 42,
  'sul-inferior': 42,
  'sul-superior-2': 42,
  'sul-superior-5': 42,
  'leste-inferior': 63,
  'leste-superior': 49,
  'oeste-inferior': 70,
  'maracana-mais': 258.75,
};
/** Camarote: preço por pessoa (demonstrativo; camarotes não têm preço público). */
export const BOX_PER_PERSON = 380;

export const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: n % 1 ? 2 : 0 });

/** Correção das maiúsculas da Anybody (CLAUDE.md): maiúscula em palavra com minúsculas × 1,163. */
export function anybody(text: string) {
  return text
    .split(' ')
    .map((w) => (/[a-zà-ú]/.test(w) ? w.replace(/[A-ZÀ-Ú]/g, (c) => `<span class="cap">${c}</span>`) : w))
    .join(' ');
}

/** Código decorativo: barras a partir de um hash, que não formam código válido nenhum. */
function fakeBars(seed: string) {
  let h = 7;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  let out = '';
  for (let i = 0; i < 46; i++) {
    h = (h * 1103515245 + 12345) >>> 0;
    const w = 1 + ((h >>> 16) % 3);
    out += `<i style="width:${w}px;margin-right:${1 + ((h >>> 8) % 2)}px"></i>`;
  }
  return `<div class="bars">${out}<span>DEMONSTRATIVO</span></div>`;
}

const el = (id: string) => document.getElementById(id)!;

export interface SeatCardInfo {
  seats: SeatPlace[];
  sectorId: string;
  image: string | null;
  upgrade?: { label: string; extra: number } | null;
}

export class DevUI {
  private sheet = el('sheet');
  private card = el('card');
  private full = el('full');
  quantity = 1;
  onQuantity?: (n: number) => void;
  onAuto?: () => void;
  onKeep?: () => void;
  onOther?: () => void;
  onOpenView?: () => void;
  onCloseView?: () => void;
  onUpgrade?: () => void;
  onBoxView?: () => void;

  constructor(private spec: StadiumSpec) {}

  private sector(id: string) {
    return this.spec.sectors.find((s) => s.id === id)!;
  }

  private stepper() {
    return `<div class="qty"><span>Ingressos</span><button data-q="-1" aria-label="Menos um">−</button><b>${this.quantity}</b><button data-q="1" aria-label="Mais um">+</button></div>`;
  }
  private wireStepper(root: HTMLElement) {
    root.querySelectorAll<HTMLButtonElement>('[data-q]').forEach((b) =>
      b.addEventListener('click', () => {
        this.quantity = Math.max(1, Math.min(4, this.quantity + Number(b.dataset.q)));
        this.onQuantity?.(this.quantity);
        root.querySelector('.qty b')!.textContent = String(this.quantity);
      })
    );
  }

  /** Folha inferior por nível (sem card aberto). */
  showSheet(level: 'estadio' | 'setor' | 'bloco', sectorId?: string, free?: number, sectorView?: string | null) {
    this.card.hidden = true;
    if (level === 'estadio') {
      this.sheet.hidden = true;
      return;
    }
    const sec = this.sector(sectorId!);
    const gate = `Portão ${sec.gates.join(' ou ')} · Rampa ${sec.gates.join(' ou ')}`;
    let html = '';
    if (level === 'setor' && sec.kind === 'camarote') {
      html = `<div class="row"><div><div class="h">${anybody(sec.name.replace(/ \(.*\)$/, ''))}</div><div class="sub">Toque num camarote para ver a vista e os lugares</div></div></div>`;
    } else if (level === 'setor' && sec.seatingRule === 'assentoMarcado') {
      html = `<div class="row"><div><div class="h">${anybody(sec.ticketName)}</div><div class="sub">Lugar marcado · ${free ?? '–'} livres · ${gate}</div></div><div class="price">${brl(PRICE[sec.id] ?? 0)}</div></div>
        ${this.stepper()}
        <button class="btn primary" id="auto">Escolher para mim</button>`;
    } else if (level === 'setor') {
      html = `<div class="row"><div><div class="h">${anybody(sec.ticketName)}</div><div class="sub">Lugar livre no setor: você escolhe onde ficar na chegada</div></div><div class="price">${brl(PRICE[sec.id] ?? 0)}</div></div>
        ${sectorView ? `<figure class="view"><img src="${sectorView}" alt="Vista do setor"><figcaption>Vista do setor · aproximada · demonstração</figcaption></figure>` : ''}
        <div class="sub">${gate}${sec.extras.includes('espaco-fla-plus') ? ' · Espaço Fla+ disponível' : ''}</div>
        ${this.stepper()}
        <button class="btn primary">Continuar</button>`;
    } else {
      html = `<div class="legend"><span><i class="sw free"></i>Livre</span><span><i class="sw taken"></i>Ocupada</span><span><i class="sw mine"></i>Sua escolha</span><span><i class="sw acc"></i>Cadeirante</span></div>
        ${this.stepper()}
        <div class="sub">Toque numa cadeira livre. Numeração demonstrativa.</div>`;
    }
    this.sheet.innerHTML = html;
    this.sheet.hidden = false;
    this.wireStepper(this.sheet);
    this.sheet.querySelector('#auto')?.addEventListener('click', () => this.onAuto?.());
  }

  /** Card estilo ingresso da cadeira escolhida. */
  showSeatCard(info: SeatCardInfo) {
    const sec = this.sector(info.sectorId);
    const first = info.seats[0]!,
      last = info.seats[info.seats.length - 1]!;
    const block = this.spec.blocks.find((b) => b.id === first.blockId)!;
    const nums = info.seats.length > 1 ? `${Math.min(first.number, last.number)}–${Math.max(first.number, last.number)}` : String(first.number);
    const price = (PRICE[sec.id] ?? 0) * info.seats.length;
    this.sheet.hidden = true;
    this.card.innerHTML = `
      <button class="shot" id="shot" aria-label="Abrir a vista em tela cheia">${info.image ? `<img src="${info.image}" alt="Sua vista">` : ''}<span class="tag">Sua vista</span><span class="note">vista aproximada · demonstração</span></button>
      <div class="ticket">
        <div class="main">
          <div class="h">${anybody(sec.ticketName)}</div>
          <div class="sub">Nível ${sec.level} · Portão ${sec.gates.join(' ou ')} · Rampa ${sec.gates.join(' ou ')}</div>
          <div class="grid"><div><small>Bloco</small><b>${block.label}</b></div><div><small>Fila</small><b>${first.row}</b></div><div><small>${info.seats.length > 1 ? 'Cadeiras' : 'Cadeira'}</small><b>${nums}</b></div></div>
        </div>
        <div class="stub">
          <small>${PLAN}</small>
          <b class="amount">${brl(price)}</b>
          ${fakeBars(first.id)}
        </div>
      </div>
      ${info.upgrade ? `<button class="upgrade" id="upgrade"><span>Upgrade para ${anybody(info.upgrade.label)}</span><b>+ ${brl(info.upgrade.extra * info.seats.length)}</b></button>` : ''}
      <div class="actions"><button class="btn secondary" id="other">Ver outro lugar</button><button class="btn primary" id="keep">Ficar com este lugar</button></div>
      <div class="foot">Numeração demonstrativa</div>`;
    this.card.hidden = false;
    el('shot').onclick = () => this.onOpenView?.();
    el('keep').onclick = () => this.onKeep?.();
    el('other').onclick = () => this.onOther?.();
    this.card.querySelector('#upgrade')?.addEventListener('click', () => this.onUpgrade?.());
  }

  /** Card do camarote. */
  showBoxCard(boxId: string, sold: boolean, image: string | null) {
    const bx = this.spec.boxes.find((b) => b.id === boxId)!;
    const sec = this.sector(bx.sectorId);
    this.sheet.hidden = true;
    this.card.innerHTML = `
      <button class="shot" id="shot" aria-label="Ver a vista">${image ? `<img src="${image}" alt="Vista do camarote">` : ''}<span class="tag">Vista do camarote</span><span class="note">vista aproximada · demonstração</span></button>
      <div class="ticket">
        <div class="main">
          <div class="h">${anybody(bx.label)}</div>
          <div class="sub">${anybody(sec.name.replace(/ \(.*\)$/, ''))} · Nível ${bx.level} · Portão ${sec.gates.join(' ou ')}</div>
          <div class="grid"><div><small>Lugares</small><b>${bx.capacity}</b></div><div><small>Situação</small><b class="${sold ? 'sold' : ''}">${sold ? 'Esgotado' : 'Livre'}</b></div></div>
        </div>
        <div class="stub"><small>Camarote inteiro</small><b class="amount">${brl(bx.capacity * BOX_PER_PERSON)}</b>${fakeBars(bx.id)}</div>
      </div>
      <div class="actions"><button class="btn secondary" id="boxview">Ver a vista</button>${sold ? '' : '<button class="btn primary" id="keep">Escolher camarote</button>'}</div>
      <div class="foot">Preço demonstrativo</div>`;
    this.card.hidden = false;
    el('shot').onclick = () => this.onBoxView?.();
    el('boxview').onclick = () => this.onBoxView?.();
    this.card.querySelector('#keep')?.addEventListener('click', () => this.onKeep?.());
  }

  /** Vista do lugar em tela cheia (3D ao vivo por trás). */
  showFullView(title: string, confirm: string | null = 'Confirmar lugar') {
    this.card.hidden = true;
    this.sheet.hidden = true;
    this.full.innerHTML = `<div class="ftitle"><span class="tag">${title}</span><span class="note">vista aproximada · demonstração · arraste para olhar em volta</span></div>
      <div class="actions"><button class="btn secondary" id="fother">${confirm ? 'Escolher outro' : 'Voltar'}</button>${confirm ? `<button class="btn primary" id="fkeep">${confirm}</button>` : ''}</div>`;
    this.full.hidden = false;
    el('fother').onclick = () => this.onCloseView?.();
    this.full.querySelector<HTMLButtonElement>('#fkeep')?.addEventListener('click', () => this.onKeep?.());
  }
  hideFullView() {
    this.full.hidden = true;
  }
  hideCard() {
    this.card.hidden = true;
  }
}
