export type SmsMessage = {
  sender: string;
  recipient: string;
  content: string;
  tag: string;
};

export type SmsOutcome =
  | { status: "sent"; providerMessageId: string | null }
  | { status: "rejected" | "unknown" };

export type SmsTransport = {
  send(message: SmsMessage, signal: AbortSignal): Promise<SmsOutcome>;
};

export class MemorySmsTransport implements SmsTransport {
  readonly messages: SmsMessage[] = [];

  constructor(
    private readonly response: SmsOutcome = {
      status: "sent",
      providerMessageId: "memory",
    },
  ) {}

  async send(message: SmsMessage, signal: AbortSignal): Promise<SmsOutcome> {
    signal.throwIfAborted();
    this.messages.push(message);
    return this.response;
  }
}
