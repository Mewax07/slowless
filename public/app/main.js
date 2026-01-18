import { ApiClient, makeServer } from "../includes/mx-lib/fetcher.js";
import Html from "../includes/mx-lib/html.js";

const baseUrl = window.location.origin;

export class Logger {
    logs = [];

    colors = {
        info: "#7289da",
        warn: "#ffa500",
        error: "#ff0000",
        debug: "#808080",
        success: "#00ff00",
    };

    originalLog = console.log;
    originalWarn = console.warn;
    originalError = console.error;
    originalDebug = console.debug;

    constructor(name, options = {}) {
        this.name = name;
        if (options.colors) {
            this.colors = { ...this.colors, ...options.colors };
        }
    }

    init() {
        console.log = (...args) => this.log("info", ...args);
        console.warn = (...args) => this.log("warn", ...args);
        console.error = (...args) => this.log("error", ...args);
        console.debug = (...args) => this.log("debug", ...args);
    }

    log(level, ...args) {
        const timestamp = new Date().toISOString();
        const color = this.colors[level] ?? this.colors.info;

        const hasStyleFormat =
            typeof args[0] === "string" && args[0].includes("%c");

        const prefix = `%c[${timestamp}] [${
            this.name
        }] [${level.toUpperCase()}]`;
        const style = `color: ${color}; font-weight: bold;`;

        const logFn = this.originalLog;

        if (hasStyleFormat) {
            logFn.call(
                console,
                `${prefix}%c ${args[0]}`,
                style,
                "",
                ...args.slice(1)
            );
        } else {
            logFn.call(console, prefix, style, ...args);
        }

        this.logs.push({ timestamp, level, args });
    }

    info(...args) {
        this.log("info", ...args);
    }

    warn(...args) {
        this.log("warn", ...args);
    }

    error(...args) {
        this.log("error", ...args);
    }

    debug(...args) {
        this.log("debug", ...args);
    }

    success(...args) {
        this.log("success", ...args);
    }
}

class ProtectionCore {
    data = {
        protectionCoreName: "chlams_nexalith_core",
        protectionCoreVersion: "0.0.1",
        protectionCoreAuthor: "Mewax07",
    };

    constructor(options = { allowedSources: [] }) {
        this.options = options;
        this.logger = new Logger(this.data.protectionCoreName);
    }

    init() {
        const self = this;
        this.logger.info("Initializing Protection Core...");

        const { allowedSources } = this.options;

        const isTraceAllowed = (stack) =>
            allowedSources.some((src) => stack.includes(src));

        [
            "append",
            "appendChild",
            "insertBefore",
            "replaceChild",
            "prepend",
        ].forEach((method) => {
            this.hookMethod(Element.prototype, method, isTraceAllowed);
        });

        [
            "getAnimations",
            "getElementById",
            "getElementsByClassName",
            "getElementsByName",
            "getElementsByTagName",
            "getElementsByTagNameNS",
            "querySelector",
            "querySelectorAll",
        ].forEach((getter) => {
            this.hookGetter(document, getter, isTraceAllowed);
        });

        this.hookMethod(
            HTMLHeadElement.prototype,
            "appendChild",
            isTraceAllowed
        );
        this.hookMethod(
            HTMLBodyElement.prototype,
            "appendChild",
            isTraceAllowed
        );

        const originalCreateElement = document.createElement.bind(document);
        document.createElement = function (tagName) {
            if (tagName.toLowerCase() === "iframe") {
                console.warn("🚫 Création d'iframe bloquée !");
                return null;
            }
            return originalCreateElement(tagName);
        };

        const originalFetch = window.fetch.bind(window);
        window.fetch = function (resource, init) {
            const url = typeof resource === "string" ? resource : resource.url;
            if (self.isBlockedUrl(url)) {
                console.warn("🚫 Tentative de requête fetch bloquée:", url);
                return Promise.reject(
                    new Error(`Blocked fetch request: ${url}`)
                );
            }
            return originalFetch(resource, init);
        };

        const originalXHROpen = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function (method, url) {
            const urlStr = typeof url === "string" ? url : url.toString();
            if (self.isBlockedUrl(urlStr)) {
                console.warn("🚫 Tentative de requête XHR bloquée:", urlStr);
                this.abort();
                return;
            }
            console.log(url, urlStr);
            return originalXHROpen.apply(this, arguments);
        };

        const overrideHistoryMethod = (method) => {
            const original = history[method];
            history[method] = function (...args) {
                const result = original.apply(this, args);
                window.dispatchEvent(new Event(method.toLowerCase()));
                window.dispatchEvent(new Event("locationchange"));
                return result;
            };
        };
        overrideHistoryMethod("pushState");
        overrideHistoryMethod("replaceState");

        return this;
    }

    isBlockedUrl(url) {
        const { allowedHttpRequest = [] } = this.options;

        for (const allowed of allowedHttpRequest) {
            if (typeof allowed === "string" && url.startsWith(allowed)) {
                return false;
            } else if (allowed instanceof RegExp && allowed.test(url)) {
                return false;
            }
        }

        const blockedPatterns = [
            /%7B/,
            /%7D/,
            /%5B/,
            /%5D/,
            /[\{\}\[\]]/,
            /\[%7Bimage%7D\]/,
        ];

        return blockedPatterns.some((pattern) => pattern.test(url));
    }

    hookMethod(obj, methodName, isAllowed) {
        const original = obj[methodName];
        obj[methodName] = function (...args) {
            const stack = new Error().stack || "";
            if (isAllowed(stack)) {
                return original.apply(this, args);
            } else {
                console.warn(`[${methodName}] Blocked call from:`, stack);
                return null;
            }
        };
    }

    hookGetter(obj, methodName, isAllowed) {
        const original = obj[methodName];
        obj[methodName] = function (...args) {
            const stack = new Error().stack || "";
            if (isAllowed(stack)) {
                return original.apply(this, args);
            } else {
                console.warn(`[${methodName}] Blocked call from:`, stack);
                return null;
            }
        };
    }
}

class ImageCache {
    constructor(maxEntries = 200) {
        this.cache = new Map();
        this.maxEntries = maxEntries;
    }

    get(url) {
        return this.cache.get(url) || null;
    }

    set(url, blobUrl) {
        if (this.cache.size >= this.maxEntries) {
            const firstKey = this.cache.keys().next().value;
            this.cache.delete(firstKey);
        }
        this.cache.set(url, blobUrl);
    }

    async fetchImage(url) {
        const cached = this.get(url);
        if (cached) return cached;

        try {
            const res = await fetch(url);
            const blob = await res.blob();
            const blobUrl = URL.createObjectURL(blob);
            this.set(url, blobUrl);
            return blobUrl;
        } catch (err) {
            console.error("Image fetch failed:", err);
            return url;
        }
    }
}

class RequestQueue {
    constructor(limit = 6) {
        this.limit = limit;
        this.active = 0;
        this.queue = [];
    }

    async add(task) {
        if (this.active >= this.limit) {
            await new Promise((resolve) => this.queue.push(resolve));
        }
        this.active++;
        try {
            return await task();
        } finally {
            this.active--;
            if (this.queue.length > 0) {
                const next = this.queue.shift();
                next();
            }
        }
    }
}

class AudioEngine {
    constructor(audioElement) {
        this.audio = audioElement;
        this.player = null;
        this.eq = null;
        this.reverb = null;
        this.gainNode = null;

        this.isPlaying = false;
        this._offset = 0;
        this._startedAt = 0;
    }

    async ensureContext() {
        if (this.player) return;
        await Tone.start();

        this.player = new Tone.Player({ autostart: false });
        this.eq = new Tone.EQ3({ low: 0, mid: 0, high: 0 });
        this.reverb = new Tone.Reverb({ decay: 4, preDelay: 0.2, wet: 0.0 });
        this.gainNode = new Tone.Gain(0.7);
        this.analyser = new Tone.Analyser("fft", 256);

        this.player.chain(
            this.eq,
            this.reverb,
            this.gainNode,
            this.analyser,
            Tone.Destination
        );
    }

    getFrequencyData() {
        if (!this.analyser) return new Uint8Array(0);
        const data = new Uint8Array(this.analyser.size);
        this.analyser.getValue().copyTo(data);
        return data;
    }

    async load(url) {
        await this.ensureContext();
        this.stopImmediate();
        this._offset = 0;
        await this.player.load(url);
    }

    async ensureLoaded() {
        await this.ensureContext();
        const buf = this.player.buffer;
        if (!buf || !buf.loaded) {
            const url = this.audio?.src;
            if (!url)
                throw new Error(
                    "Aucun fichier chargé. Appelle load(url) d'abord."
                );
            await this.load(url);
        }
    }

    getCurrentTime() {
        if (!this.player || !this.player.buffer) return 0;
        const rate = this.player.playbackRate || 1;
        if (this.isPlaying) {
            const elapsed = Tone.now() - this._startedAt;
            return Math.min(this._offset + elapsed * rate, this.getDuration());
        }
        return Math.min(this._offset, this.getDuration());
    }

    getDuration() {
        return this.player?.buffer?.duration || 0;
    }

    seek(seconds) {
        if (!this.player || !this.player.buffer) return;
        const dur = this.getDuration();
        this._offset = Math.max(0, Math.min(seconds, dur));

        if (this.isPlaying) {
            this.player.stop();
            this._startedAt = Tone.now();
            this.player.start(undefined, this._offset);
        }
    }

    fadeTo(value, ms) {
        if (!this.gainNode) return;
        this.gainNode.gain.linearRampTo(value, ms / 1000);
    }

    async playWithFade(fadeInMs = 300) {
        await this.ensureLoaded();
        if (!this.isPlaying) {
            this._startedAt = Tone.now();
            this.player.start(undefined, this._offset);
            this.isPlaying = true;
        }
        this.fadeTo(1.0, fadeInMs);
    }

    async pauseWithFade(fadeOutMs = 300) {
        await this.ensureContext();
        this.fadeTo(0.0001, fadeOutMs);
        setTimeout(() => {
            if (this.isPlaying) {
                this._offset = this.getCurrentTime();
                this.player.stop();
                this.isPlaying = false;
                this.gainNode.gain.value = 1.0;
            }
        }, fadeOutMs + 20);
    }

    async stopWithFade(fadeOutMs = 300) {
        await this.pauseWithFade(fadeOutMs);
        setTimeout(() => this.seek(0), fadeOutMs + 30);
    }

    stopImmediate() {
        if (this.player) {
            try {
                this.player.stop();
            } catch {}
            this.isPlaying = false;
        }
    }

    setVolume(value) {
        if (!this.gainNode) return;
        this.gainNode.gain.value = value;
    }

    setBassBoost(amount = 8) {
        if (!this.eq) return;
        this.eq.low.value = amount;
    }

    setTreble(amount = -2) {
        if (!this.eq) return;
        this.eq.high.value = amount;
    }

    setReverb(enabled = true, wet = 0.5) {
        if (!this.reverb) return;
        this.reverb.wet.value = enabled ? wet : 0.0;
    }

    setSpeed(rate = 1.0) {
        if (!this.player) return;
        const pos = this.getCurrentTime();
        this.player.playbackRate = rate;
        if (this.isPlaying) {
            this._offset = pos;
            this._startedAt = Tone.now();
            this.player.stop();
            this.player.start(undefined, this._offset);
        } else {
            this._offset = pos;
        }
    }

    setDefaultSong() {
        this.setSpeed(1);
        this.setBassBoost(4);
        this.setTreble(0);
        this.setReverb(true, 0.05);
    }
}

function parseUrl(url) {
    if (url.includes("=w") && url.includes("-h")) {
        const newUrl = url.replace(/=w\d+-h\d+/g, "=w256-h256");
        return newUrl;
    } else {
        return url + "=w256-h256";
    }
}

class App {
    async init() {
        this.initClasses();
        this.imageCache = new ImageCache();
        this.requestQueue = new RequestQueue(6);
        this.observer = this.createLazyLoader();
        await this.initFrame();
    }

    async loadImage(url, imgEl) {
        return this.requestQueue.add(async () => {
            const blobUrl = await this.imageCache.fetchImage(url);
            imgEl.src = blobUrl;
        });
    }

    createLazyLoader() {
        return new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        const imgEl = entry.target;
                        const url = imgEl.dataset.src;
                        this.loadImage(url, imgEl);
                        this.observer.unobserve(imgEl);
                    }
                });
            },
            { rootMargin: "100px" }
        );
    }

    get(noi) {
        if (typeof noi === "string") {
            const found = this.arrayElement.find((item) => item.name === noi);
            return found ? found.element : null;
        } else if (typeof noi === "number") {
            return this.arrayElement[noi]?.element || null;
        }
        return null;
    }

    initClasses() {
        this.logger = new Logger("Chlams");

        this.protection = new ProtectionCore({
            allowedSources: ["main.js", "html.js"],
            allowedHttpRequest: [],
        });
        this.protection.init();

        this.arrayElement = [];

        this.api = new ApiClient({
            baseUrl,
            defaultHeaders: { Accept: "application/json" },
            logger: this.logger,
            credentials: "same-origin",
        });
        this.server = makeServer(this.api);

        this.audioElement = document.querySelector("audio#main-player");
        this.audioEngine = new AudioEngine(this.audioElement);

        this.bindPlayerControls();
    }

    async playFromUrl(url) {
        const res = await this.server.download(url);
        if (!res.success) return console.error("Download failed");

        Html.from(".content-center").style({
            display: "none",
        });
        Html.from(".song-center").style({
            display: "block",
        });

        console.log(res);
        this.loadTrack(res.file, {
            title: res.title,
            artist: res.artist,
            thumbnail: res.thumbnail,
        });

        await this.audioEngine.load(`/audio/${res.file}`);

        this.audioEngine.setDefaultSong();
        this.audioEngine.playWithFade(800);
    }

    bindPlayerControls() {
        const playBtn = document.querySelector(".player .controls .control i");
        const nextBtn = document.querySelector(".player .controls .next");
        const prevBtn = document.querySelector(".player .controls .back");
        const volumeBar = document.querySelector(
            ".player .right .volume .progress"
        );
        const progressBar = document.querySelector(
            ".player .time .progress-bar"
        );
        const currentTimeEl = document.querySelector(
            ".player .time .current-time"
        );
        const durationEl = document.querySelector(".player .time .duration");
        const popup = document.querySelector(".customizer-popup");
        const settingsBtn = document.querySelector(".settings i");

        settingsBtn.addEventListener("click", () => {
            popup.classList.toggle("hidden");
        });

        const speedControl = document.querySelector("#speedControl");
        const bassControl = document.querySelector("#bassControl");
        const trebleControl = document.querySelector("#trebleControl");
        const reverbControl = document.querySelector("#reverbControl");

        const speedValue = document.querySelector("#speedValue");
        const bassValue = document.querySelector("#bassValue");
        const trebleValue = document.querySelector("#trebleValue");
        const reverbValue = document.querySelector("#reverbValue");

        speedControl.addEventListener("input", (e) => {
            const val = parseFloat(e.target.value);
            this.audioEngine.setSpeed(val);
            speedValue.textContent = `x${val.toFixed(2)}`;
        });

        bassControl.addEventListener("input", (e) => {
            const val = parseFloat(e.target.value);
            this.audioEngine.setBassBoost(val);
            bassValue.textContent = `${val} dB`;
        });

        trebleControl.addEventListener("input", (e) => {
            const val = parseFloat(e.target.value);
            this.audioEngine.setTreble(val);
            trebleValue.textContent = `${val} dB`;
        });

        reverbControl.addEventListener("input", (e) => {
            const val = parseFloat(e.target.value);
            this.audioEngine.setReverb(true, val);
            reverbValue.textContent = val.toFixed(2);
        });

        const presets = {
            normal: { speed: 1, bass: 3, treble: 0, reverb: 0.05 },
            slowed: { speed: 0.9, bass: 4, treble: -1, reverb: 0.05 },
            "super-slowed": { speed: 0.85, bass: 4, treble: -1, reverb: 0.05 },
            "mega-slowed": { speed: 0.8, bass: 5, treble: -2, reverb: 0.1 },
            "ultra-slowed": { speed: 0.7, bass: 5, treble: -2, reverb: 0.1 },
            speedup: { speed: 1.2, bass: 4, treble: 0, reverb: 0.03 },
            "super-speedup": { speed: 1.35, bass: 3, treble: 1, reverb: 0.02 },
        };

        document.querySelectorAll(".presets button").forEach((btn) => {
            btn.addEventListener("click", () => {
                const preset = presets[btn.dataset.preset];
                if (!preset) return;

                this.audioEngine.setSpeed(preset.speed);
                this.audioEngine.setBassBoost(preset.bass);
                this.audioEngine.setTreble(preset.treble);
                this.audioEngine.setReverb(true, preset.reverb);

                speedControl.value = preset.speed;
                speedValue.textContent = `x${preset.speed.toFixed(2)}`;

                bassControl.value = preset.bass;
                bassValue.textContent = `${preset.bass} dB`;

                trebleControl.value = preset.treble;
                trebleValue.textContent = `${preset.treble} dB`;

                reverbControl.value = preset.reverb;
                reverbValue.textContent = preset.reverb.toFixed(2);
            });
        });

        playBtn.addEventListener("click", async () => {
            if (!this.audioEngine.isPlaying) {
                await this.audioEngine.playWithFade(800);
                playBtn.classList.replace("fa-play", "fa-pause");
            } else {
                await this.audioEngine.pauseWithFade(800);
                playBtn.classList.replace("fa-pause", "fa-play");
            }
        });

        volumeBar.addEventListener("click", (e) => {
            const rect = volumeBar.getBoundingClientRect();
            const pct = (e.clientX - rect.left) / rect.width;
            this.audioEngine.setVolume(pct);
            volumeBar.querySelector(".volume-bar").style.width = `${
                pct * 100
            }%`;
        });

        const tick = () => {
            const dur = this.audioEngine.getDuration();
            if (dur > 0) {
                const cur = this.audioEngine.getCurrentTime();
                progressBar.style.width = `${(cur / dur) * 100}%`;
                currentTimeEl.textContent = this.formatTime(cur);
                durationEl.textContent = this.formatTime(dur);
            }
            requestAnimationFrame(tick);
        };
        tick();

        progressBar.parentElement.addEventListener("click", (e) => {
            const dur = this.audioEngine.getDuration();
            if (dur <= 0) return;
            const rect = progressBar.parentElement.getBoundingClientRect();
            const pct = (e.clientX - rect.left) / rect.width;
            this.audioEngine.seek(dur * pct);
        });
    }

    formatTime(seconds) {
        const minutes = Math.floor(seconds / 60);
        const remainingSeconds = Math.floor(seconds % 60);
        return `${minutes}:${
            remainingSeconds < 10 ? "0" : ""
        }${remainingSeconds}`;
    }

    loadTrack(file, meta = {}) {
        this.audioElement.src = `/audio/${file}`;
        this.audioElement.load();

        const titleEl = document.querySelector(".player .infos .title");
        const artistEl = document.querySelector(".player .infos .artist");
        const thumbEl = document.querySelector(".player .thumbnails img");

        if (meta.title) titleEl.textContent = meta.title;
        if (meta.artist) artistEl.textContent = meta.artist;
        if (meta.thumbnail) thumbEl.src = meta.thumbnail;

        const progressBar = document.querySelector(
            ".player .time .progress-bar"
        );
        progressBar.style.width = "0%";

        const playBtn = document.querySelector(".player .controls .control i");
        playBtn.classList.replace("fa-play", "fa-pause");
    }

    async initFrame() {
        this.arrayElement.push({
            name: "content",
            element: Html.from(".content"),
        });
        this.arrayElement.push({
            name: "search",
            element: Html.from("#search"),
        });
        this.arrayElement.push({
            name: "suggestions-list",
            element: Html.from("#suggestionsList"),
        });

        await this.homeRender();
        await this.initSearch();
    }

    async homeRender() {
        const home = await this.server.home();

        for (let [idx, child] of home.entries()) {
            const prevBtn = new Html("button")
                .class("btn-nav")
                .id(`prev-btn-${idx}`)
                .append(new Html("i").class("fas", "fa-chevron-left"));

            const nextBtn = new Html("button")
                .class("btn-nav")
                .id(`next-btn-${idx}`)
                .append(new Html("i").class("fas", "fa-chevron-right"));

            switch (child.title) {
                case "Quick picks":
                    prevBtn.elm.setAttribute("disabled", "");

                    this.arrayElement.push({
                        name: `section-container-${idx}`,
                        element: new Html()
                            .class("section-container")
                            .append(
                                new Html()
                                    .class("section-header")
                                    .append(
                                        new Html("h2")
                                            .text(child.title)
                                            .dataset({
                                                key: "translate",
                                                obj:
                                                    "home." +
                                                    child.title
                                                        .toString()
                                                        .replaceAll(" ", "_")
                                                        .toLowerCase(),
                                            })
                                    )
                                    .append(
                                        new Html()
                                            .class("section-actions")
                                            .append(
                                                new Html("a")
                                                    .class("btn-show-all")
                                                    .text("Read all")
                                                    .dataset({
                                                        key: "translate",
                                                        obj: "global.read_all",
                                                    })
                                            )
                                            .append(prevBtn)
                                            .append(nextBtn)
                                    )
                            )
                            .appendTo(this.get("content")),
                    });

                    this.arrayElement.push({
                        name: `caroucel-home-${idx}`,
                        element: new Html()
                            .class("carousel-quick-selection")
                            .appendTo(this.get(`section-container-${idx}`)),
                    });

                    for (let track of child.contents) {
                        // const url = parseUrl(track.thumbnails[0].url);
                        const url =
                            "https://images.unsplash.com/photo-1501612780327-45045538702b?w=200&h=200&fit=crop&crop=center";

                        const imgEl = new Html("img")
                            .classOn("track-thumbnail-small")
                            .attr({ "data-src": url }).elm;

                        this.observer.observe(imgEl);

                        this.arrayElement.push({
                            name: `caroucel-item-${idx}-${track.id}`,
                            element: new Html()
                                .classOn("track-item")
                                .append(imgEl)
                                .append(
                                    new Html("div")
                                        .classOn("track-name")
                                        .text(track.name)
                                )
                                .append(
                                    new Html("div")
                                        .classOn("track-info-line")
                                        .append(
                                            new Html("span")
                                                .classOn("track-artist")
                                                .text(track.artist.name)
                                        )
                                        .append(
                                            new Html("span")
                                                .classOn("separator")
                                                .text("•")
                                        )
                                        .append(
                                            new Html("span")
                                                .classOn("track-artist")
                                                .text(track.artist.name)
                                        )
                                )
                                .on("click", () => {
                                    this.playFromUrl("J_oY3ND6u3Q");
                                })
                                .appendTo(this.get(`caroucel-home-${idx}`)),
                        });
                    }
                    break;

                default:
                    prevBtn.elm.setAttribute("disabled", "");

                    this.arrayElement.push({
                        name: `section-container-${idx}`,
                        element: new Html()
                            .class("section-container")
                            .append(
                                new Html()
                                    .class("section-header")
                                    .append(
                                        new Html("h2")
                                            .text(child.title)
                                            .dataset({
                                                key: "translate",
                                                obj:
                                                    "home." +
                                                    child.title
                                                        .toString()
                                                        .replaceAll(" ", "_")
                                                        .toLowerCase(),
                                            })
                                    )
                                    .append(
                                        new Html()
                                            .class("section-actions")
                                            .append(prevBtn)
                                            .append(nextBtn)
                                    )
                            )
                            .appendTo(this.get("content")),
                    });

                    this.arrayElement.push({
                        name: `caroucel-home-${idx}`,
                        element: new Html()
                            .class("carousel-container")
                            .appendTo(this.get(`section-container-${idx}`)),
                    });

                    for (let track of child.contents) {
                        // const url = parseUrl(track.thumbnails[0].url);
                        const url =
                            "https://images.unsplash.com/photo-1501612780327-45045538702b?w=200&h=200&fit=crop&crop=center";

                        const imgEl = new Html("img")
                            .classOn("track-thumbnail")
                            .attr({ "data-src": url }).elm;

                        this.observer.observe(imgEl);

                        this.arrayElement.push({
                            name: `caroucel-item-${idx}-${track.id}`,
                            element: new Html()
                                .classOn("track-card")
                                .append(imgEl)
                                .append(
                                    new Html("div")
                                        .classOn("track-title")
                                        .text(track.name)
                                )
                                .append(
                                    new Html("div")
                                        .classOn("track-artist")
                                        .text(track.artist.name)
                                )
                                .on("click", () => {
                                    this.playFromUrl("J_oY3ND6u3Q");
                                })
                                .appendTo(this.get(`caroucel-home-${idx}`)),
                        });
                    }
                    break;
            }
        }
    }

    async initSearch() {
        const searchInput = document.querySelector("#search");
        const suggestionsList = document.querySelector("#suggestionsList");

        let debounceTimer;

        searchInput.addEventListener("input", () => {
            clearTimeout(debounceTimer);
            const query = searchInput.value.trim();
            if (!query) {
                suggestionsList.innerHTML = "";
                suggestionsList.style.display = "none";
                return;
            }

            debounceTimer = setTimeout(async () => {
                try {
                    const results = await this.server.searchSongs(query);
                    displaySearchResults(results);
                } catch (err) {
                    console.error("Search error:", err);
                }
            }, 300);
        });

        const self = this;

        function displaySearchResults(results) {
            suggestionsList.innerHTML = "";
            if (!results || results.length === 0) {
                suggestionsList.style.display = "none";
                return;
            }

            results.forEach((song) => {
                const li = document.createElement("li");
                li.className = "suggestion-item";
                li.innerHTML = `
                    <div class="info">
                        <p class="title">${song.name}</p>
                        <p class="artist">${song.artist?.name || ""}</p>
                    </div>
                `;
                li.addEventListener("click", async () => {
                    Html.from(".content-center").style({ display: "none" });
                    Html.from(".song-center").style({ display: "block" });

                    const track = await self.server.download(song.videoId);
                    self.loadTrack(track.file, {
                        title: track.title,
                        artist: track.artist,
                        thumbnail: track.thumbnail,
                    });

                    await self.audioEngine.load(`/audio/${track.file}`);
                    self.audioEngine.setDefaultSong();
                    self.audioEngine.playWithFade(800);

                    suggestionsList.innerHTML = "";
                    suggestionsList.style.display = "none";
                });

                suggestionsList.appendChild(li);
            });

            suggestionsList.style.display = "block";
        }
    }
}

(async () => {
    await new App().init();
})();
