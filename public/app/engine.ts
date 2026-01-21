import * as Tone from "tone";

type Task<T> = () => Promise<T>;
type ResolveFn = (value?: unknown) => void;

export class RequestQueue {
    private limit: number;
    private active: number;
    private queue: ResolveFn[];

    constructor(limit = 6) {
        this.limit = limit;
        this.active = 0;
        this.queue = [];
    }

    async add<T>(task: Task<T>): Promise<T> {
        if (this.active >= this.limit) {
            // FIXME: Add correct typage for resolve (not any)
            await new Promise<void>((resolve: any) => this.queue.push(resolve));
        }

        this.active++;
        try {
            return await task();
        } finally {
            this.active--;
            if (this.queue.length > 0) {
                const next = this.queue.shift();
                if (next) {
                    next();
                }
            }
        }
    }
}

export class AudioEngine {
    public isPlaying: boolean = false;

    private player: Tone.Player | null = null;
    private eq: Tone.EQ3 | null = null;
    private reverb: Tone.Reverb | null = null;
    private gainNode: Tone.Gain | null = null;
    private analyser: Tone.Analyser | null = null;

    private _offset: number = 0;
    private _startedAt: number = 0;

    constructor() {}

    private async ensureContext(): Promise<void> {
        if (this.player) return;

        await Tone.start();

        this.player = new Tone.Player({ autostart: false }).toDestination();
        this.eq = new Tone.EQ3({ low: 0, mid: 0, high: 0 });
        this.reverb = new Tone.Reverb({ decay: 4, preDelay: 0.2, wet: 0.0 });
        this.gainNode = new Tone.Gain(0.7);
        this.analyser = new Tone.Analyser("fft", 256);

        this.player.chain(this.eq, this.reverb, this.gainNode, this.analyser, Tone.Destination);
    }

    public getFrequencyData(): Float32Array {
        if (!this.analyser) {
            return new Float32Array(0);
        }
        return this.analyser.getValue() as Float32Array;
    }

    public async load(url: string): Promise<void> {
        await this.ensureContext();
        this.stopImmediate();
        this._offset = 0;
        await this.player!.load(url);
    }

    private async ensureLoaded(): Promise<void> {
        await this.ensureContext();
        if (!this.player!.loaded) {
            throw new Error("Aucun fichier chargé. Appelez load(url) d'abord.");
        }
    }

    public getCurrentTime(): number {
        if (!this.player || !this.player.loaded) return 0;

        const rate = this.player.playbackRate;
        if (this.isPlaying) {
            const elapsed = (Tone.now() - this._startedAt) * rate;
            return Math.min(this._offset + elapsed, this.getDuration());
        }

        return Math.min(this._offset, this.getDuration());
    }

    public getDuration(): number {
        return this.player?.buffer?.duration || 0;
    }

    public seek(seconds: number): void {
        if (!this.player || !this.player.loaded) return;

        const duration = this.getDuration();
        this._offset = Math.max(0, Math.min(seconds, duration));

        if (this.isPlaying) {
            this._startedAt = Tone.now();
            this.player.restart(undefined, this._offset);
        }
    }

    public setVolume(value: number, fadeDuration: number = 0.01): void {
        if (!this.gainNode) return;
        this.gainNode.gain.linearRampTo(value, fadeDuration);
    }

    public async play(fadeInDuration: number = 0.3): Promise<void> {
        await this.ensureLoaded();
        if (this.isPlaying) return;

        this._startedAt = Tone.now();
        this.player!.start(undefined, this._offset);
        this.isPlaying = true;

        this.gainNode!.gain.cancelScheduledValues(fadeInDuration);
        this.gainNode!.gain.setValueAtTime(0, Tone.now());
        this.gainNode!.gain.linearRampToValueAtTime(1.0, Tone.now() + fadeInDuration);
    }

    public async pause(fadeOutDuration: number = 0.3): Promise<void> {
        if (!this.isPlaying || !this.player) return;

        this._offset = this.getCurrentTime();
        this.isPlaying = false;

        this.gainNode!.gain.cancelScheduledValues(fadeOutDuration);
        this.gainNode!.gain.setValueAtTime(this.gainNode!.gain.value, Tone.now());
        this.gainNode!.gain.linearRampToValueAtTime(0, Tone.now() + fadeOutDuration);

        this.player.stop(`+${fadeOutDuration}`);
    }

    public stopImmediate(): void {
        if (this.player && this.player.state === "started") {
            this.player.stop();
        }
        this.isPlaying = false;
        this._offset = 0;
    }

    public setEQ(low: number, mid: number, high: number): void {
        if (!this.eq) return;
        this.eq.low.value = low;
        this.eq.mid.value = mid;
        this.eq.high.value = high;
    }

    public setReverb(wet: number): void {
        if (!this.reverb) return;
        this.reverb.wet.value = wet;
    }

    public setSpeed(rate: number): void {
        if (!this.player) return;

        const currentTime = this.getCurrentTime();
        this._offset = currentTime;
        this.player.playbackRate = rate;

        if (this.isPlaying) {
            this._startedAt = Tone.now();
            this.player.restart(undefined, this._offset);
        }
    }
}