import { Html, HtmlImg } from "./../shared/html/index.ts";
import { ImageCache } from "./cache.ts";
import { AudioEngine, RequestQueue } from "./engine";
import { ApiClient, makeServer, ServerAPI } from "./fetcher";
import { Logger, ProtectionCore } from "./logger.ts";

const baseUrl = window.location.origin;

interface ManagedElement {
    name: string;
    element: Html;
}

class App {
    private logger!: Logger;
    private protection!: ProtectionCore;
    private api!: ApiClient;
    private server!: ServerAPI;
    private imageCache!: ImageCache;
    private requestQueue!: RequestQueue;
    private observer!: IntersectionObserver;

    private audioEngine!: AudioEngine;
    private audioElement!: HTMLAudioElement;
    private arrayElement: ManagedElement[] = [];

    public async init() {
        this.initCoreClasses();
        this.observer = this.createLazyLoader();
        await this.initUI();
    }

    private async loadImage(url: string, imgEl: HtmlImg): Promise<void> {
        return this.requestQueue.add(async () => {
            const blobUrl = await this.imageCache.fetchImage(url);
            imgEl.src(blobUrl);
        });
    }

    private createLazyLoader(): IntersectionObserver {
        return new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        const imgEl = Html.img().swapRef(Html.from(entry.target as HTMLElement)!);
                        const url = imgEl.getSrc();
                        if (url) {
                            this.loadImage(url, imgEl);
                            this.observer.unobserve(imgEl.elm);
                        }
                    }
                });
            },
            { rootMargin: "100px" },
        );
    }

    public get(identifier: string | number): Html | null {
        if (typeof identifier === "string") {
            const found = this.arrayElement.find((item) => item.name === identifier);
            return found ? found.element : null;
        }
        if (typeof identifier === "number") {
            return this.arrayElement[identifier]?.element || null;
        }
        return null;
    }

    private initCoreClasses(): void {
        this.logger = new Logger("Chlams");
        this.protection = new ProtectionCore({
            allowedSources: ["main.js", "html.js"],
            allowedHttpRequest: [],
        });
        this.protection.init();

        this.imageCache = new ImageCache();
        this.requestQueue = new RequestQueue(6);

        this.arrayElement = [];

        this.api = new ApiClient({
            baseUrl,
            defaultHeaders: { Accept: "application/json" },
            logger: this.logger,
            credentials: "same-origin",
        });
        this.server = makeServer(this.api);

        this.audioElement = document.querySelector<HTMLAudioElement>("audio#main-player")!;
        if (!this.audioElement) throw new Error("L'élément audio principal est introuvable.");

        this.audioEngine = new AudioEngine();
    }

    private async initUI(): Promise<void> {
        this.arrayElement.push({ name: "content", element: Html.from(".content")! });
        this.arrayElement.push({ name: "search", element: Html.from("#search")! });
        this.arrayElement.push({ name: "suggestions-list", element: Html.from("#suggestionsList")! });

        await this.renderHomePage();
        this.initSearch();
        this.bindPlayerControls();
    }

    public async playFromUrl(url: string): Promise<void> {
        try {
            const res = await this.server.download(url, 'best');
            if (!res.success) {
                this.logger.error("Download failed", res);
                return;
            }

            Html.from(".content-center")!.style({ display: "none" });
            Html.from(".song-center")!.style({ display: "block" });

            this.updatePlayerUI({
                title: res.title,
                artist: res.artist,
                thumbnail: res.thumbnail,
            });

            await this.audioEngine.load(`/audio/${res.file}`);
            this.audioEngine.setEQ(4, 0, 0); // Bass boost par défaut
            this.audioEngine.setReverb(0.05);
            await this.audioEngine.play();

        } catch (error) {
            this.logger.error("Failed to play from URL", error);
        }
    }
}

(async () => {
    await new App().init();
})();
