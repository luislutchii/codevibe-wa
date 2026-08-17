// Tipos compartilhados do CodeVibe WA

export interface Session {
  id: string;
  name: string;
  status: SessionStatus;
  phoneNumber?: string;
  profileName?: string;
  profilePictureUrl?: string;
  qrCode?: string;
  createdAt: Date;
  updatedAt: Date;
  lastConnectedAt?: Date;
  metadata?: Record<string, unknown>;
}

export type SessionStatus = 'disconnected' | 'connecting' | 'qr_ready' | 'connected' | 'error';

export type QRCodeStatus = 'scan_qr' | 'connected' | 'generating' | 'error';

export interface CreateSessionDto {
  name: string;
  metadata?: Record<string, unknown>;
}

export interface SendMessageDto {
  sessionId: string;
  number: string;
  message: string;
  options?: MessageOptions;
}

export interface MessageOptions {
  quotedMessageId?: string;
  mentions?: string[];
  linkPreview?: boolean;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: ApiError;
  meta?: Record<string, unknown>;
}

export interface ApiError {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface QRCodeResponse {
  status: QRCodeStatus;
  qrcode?: string; // Base64 data URL
  session: Pick<Session, 'id' | 'name' | 'status'>;
  message?: string;
}

export interface SessionStatusResponse {
  session: Session;
}

export interface SendMessageResponse {
  messageId: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  timestamp: number;
}

export interface WebhookPayload {
  event: WebhookEvent;
  sessionId: string;
  timestamp: number;
  data: unknown;
}

export type WebhookEvent =
  | 'session.qr_updated'
  | 'session.connected'
  | 'session.disconnected'
  | 'session.error'
  | 'message.received'
  | 'message.sent'
  | 'message.delivered'
  | 'message.read'
  | 'contact.updated'
  | 'presence.updated';

export interface BaileysConnectionState {
  connection: 'open' | 'close' | 'connecting';
  lastDisconnect?: {
    error: Error & { output?: { statusCode?: number } };
    date: Date;
  };
  qr?: string;
  isNewLogin?: boolean;
}

export interface StoredSessionData {
  creds: unknown;
  keys: Record<string, unknown>;
  sessionId: string;
  updatedAt: string;
}
