export type ChatEventKind = 'comment' | 'follow' | 'gift';

export interface ChatEvent {
  /** Id unik dari platform; dasar deduplikasi. */
  id: string;
  kind: ChatEventKind;
  platform: 'simulated' | 'tiktok';
  userId: string;
  username: string;
  text: string;
  gift?: { name: string; count: number };
  at: number;
}

export type ChatHandler = (e: ChatEvent) => void;

export interface ChatProviderStatus {
  name: string;
  connected: boolean;
  detail: string;
  received: number;
}

/** Sumber interaksi penonton. Server hanya mengenal antarmuka ini. */
export interface ChatProvider {
  readonly name: string;
  start(handler: ChatHandler): Promise<void>;
  stop(): Promise<void>;
  status(): ChatProviderStatus;
}
