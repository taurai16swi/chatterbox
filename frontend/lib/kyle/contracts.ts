export type KyleRole = "user" | "assistant";

export type KyleHistoryMessage = {
  role: KyleRole;
  content: string;
};

export type KyleProviderInput = {
  history: KyleHistoryMessage[];
  message: string;
  attachments?: KyleAttachmentInput[];
  memoryNotes?: string;
  replyToContent?: string;
  sourceContext?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
};

export type KyleAttachmentInput = {
  bytes: Uint8Array;
  mimeType: string;
  name?: string;
};

export type KyleAudioInput = {
  bytes: Uint8Array;
  mimeType: string;
};

export type KyleProvider = {
  id: string;
  generateReply(input: KyleProviderInput): Promise<string>;
  streamReply(input: KyleProviderInput): AsyncGenerator<string>;
  transcribeAudio(input: KyleAudioInput): Promise<string>;
};

export type KyleToolContext = {
  userId: string;
  conversationId: string;
};

export type KyleTool = {
  id: string;
  description: string;
  requiresConfirmation: boolean;
  run(input: Record<string, unknown>, context: KyleToolContext): Promise<unknown>;
};
