export type ContentCategory =
  'jogos' | 'elenco' | 'bastidores' | 'base' | 'clube' | 'socio' | 'loja' | 'feminino';

export type VideoFormat = 'short' | 'long' | 'unknown';

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  body: string[];
  category: ContentCategory;
  publishedAt: string;
  readMinutes: number;
  imageKey: string;
  author: string;
  playerIds: string[];
  tags: string[];
}

export interface Video {
  id: string;
  title: string;
  description: string;
  category: ContentCategory;
  /** Duração em segundos; 0 quando a fonte não informa. */
  durationSec: number;
  publishedAt: string;
  imageKey: string;
  views: number;
  playerIds: string[];
  /** Exclusivo para sócios. */
  membersOnly: boolean;
  /** Vídeo ligado a uma partida (melhores momentos). */
  matchId?: string;
  /** Metadados oficiais da FlaTV; ausentes apenas em conteúdo legado demonstrativo. */
  youtubeId?: string;
  thumbnailUrl?: string;
  channelTitle?: string;
  embeddable?: boolean;
  format?: VideoFormat;
}

/** Item do "Para você": notícia ou vídeo com o motivo da recomendação. */
export type RecommendedItem =
  { kind: 'news'; item: NewsArticle; reason: string } | { kind: 'video'; item: Video; reason: string };
