// Types minimaux pour les bibliothèques d'avatar (fournies sans types).

declare module '@met4citizen/talkinghead' {
  export class TalkingHead {
    constructor(node: HTMLElement, opt?: Record<string, unknown>);
    audioCtx: AudioContext;
    opt: Record<string, unknown> & { update?: (dt: number) => void };
    mtAvatar: Record<string, Record<string, unknown>>;
    showAvatar(
      avatar: Record<string, unknown>,
      onprogress?: (ev: ProgressEvent) => void,
    ): Promise<void>;
    setMood(mood: string): void;
    lookAtCamera(t: number): void;
    lookAhead(t: number): void;
    makeEyeContact(t: number): void;
    speakWithHands(delay?: number, prob?: number): void;
    start(): void;
    stop(): void;
    dispose(): void;
  }
}

declare module '@met4citizen/headaudio/modules/headaudio.mjs' {
  export class HeadAudio extends AudioWorkletNode {
    constructor(audioCtx: AudioContext, options?: Record<string, unknown>);
    loadModel(url: string, reset?: boolean): Promise<void>;
    update(dt: number): void;
    onvalue: ((key: string, value: number) => void) | null;
    onstarted: ((data: unknown) => void) | null;
    onended: ((data: unknown) => void) | null;
  }
}
