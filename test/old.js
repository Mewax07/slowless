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
        this.ctx = null;
        this.srcNode = null;
        this.gainNode = null;
        this.compNode = null;
        this.lowShelf = null;
        this.highShelf = null;
        this.streamDest = null;
    }

    ensureContext() {
        if (this.ctx) return;
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();

        this.gainNode = this.ctx.createGain();
        this.gainNode.gain.value = 0.7;

        this.compNode = this.ctx.createDynamicsCompressor();
        this.compNode.threshold.value = -24;
        this.compNode.knee.value = 30;
        this.compNode.ratio.value = 4;
        this.compNode.attack.value = 0.003;
        this.compNode.release.value = 0.25;

        this.lowShelf = this.ctx.createBiquadFilter();
        this.lowShelf.type = "lowshelf";
        this.lowShelf.frequency.value = 120;
        this.lowShelf.gain.value = 0;

        this.highShelf = this.ctx.createBiquadFilter();
        this.highShelf.type = "highshelf";
        this.highShelf.frequency.value = 8000;
        this.highShelf.gain.value = 0;

        this.streamDest = this.ctx.createMediaStreamDestination();

        this.compNode.connect(this.gainNode);
        this.gainNode.connect(this.ctx.destination);
        this.gainNode.connect(this.streamDest);

        this.wireSource();
    }

    wireSource(normalize = false) {
        if (!this.ctx) return;
        if (this.srcNode) {
            try {
                this.srcNode.disconnect();
            } catch (e) {}
        }
        this.srcNode = this.ctx.createMediaElementSource(this.audio);
        this.srcNode.connect(this.lowShelf);
        this.lowShelf.connect(this.highShelf);

        if (normalize) {
            this.highShelf.disconnect();
            this.highShelf.connect(this.compNode);
        } else {
            this.highShelf.disconnect();
            this.highShelf.connect(this.gainNode);
        }
    }

    fadeTo(value, ms) {
        if (!this.ctx) return;
        const g = this.gainNode.gain;
        const now = this.ctx.currentTime;
        const dur = Math.max(0.0001, ms / 1000);
        const current = g.value;
        g.cancelScheduledValues(now);
        g.setValueAtTime(Math.max(0.0001, current), now);
        g.exponentialRampToValueAtTime(Math.max(0.0001, value), now + dur);
    }

    playWithFade(fadeInMs = 300) {
        this.ensureContext();
        this.fadeTo(1.0, fadeInMs);
        this.audio.play();
    }

    pauseWithFade(fadeOutMs = 300) {
        this.ensureContext();
        this.fadeTo(0.0001, fadeOutMs);
        setTimeout(() => {
            this.audio.pause();
            this.gainNode.gain.setValueAtTime(1.0, this.ctx.currentTime);
        }, fadeOutMs + 20);
    }

    stopWithFade(fadeOutMs = 300) {
        this.pauseWithFade(fadeOutMs);
        setTimeout(() => {
            this.audio.currentTime = 0;
        }, fadeOutMs + 30);
    }

    setVolume(value) {
        this.ensureContext();
        this.gainNode.gain.value = value;
    }

    setBassBoost(amount = 8) {
        this.ensureContext();
        this.lowShelf.gain.value = amount;
    }

    setTreble(amount = -2) {
        this.ensureContext();
        this.highShelf.gain.value = amount;
    }

    setReverb(enabled = true) {
        this.ensureContext();
        this.convolver.disconnect();
        if (enabled) {
            this.highShelf.connect(this.convolver);
            this.convolver.connect(this.compNode);
        } else {
            this.highShelf.connect(this.compNode);
        }
    }

    setSpeed(rate = 1.0) {
        this.audio.playbackRate = rate;
        if ("preservesPitch" in this.audio) this.audio.preservesPitch = true;
        if ("mozPreservesPitch" in this.audio)
            this.audio.mozPreservesPitch = true;
        if ("webkitPreservesPitch" in this.audio)
            this.audio.webkitPreservesPitch = true;
    }

    slowedReverb() {
        this.setSpeed(0.85);
        this.setBassBoost(6);
        this.setTreble(-2);
        this.setReverb(true);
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

        // this.playFromUrl("lYBUbBu4W08");
    }

    async playFromUrl(url) {
        const res = await this.server.download(url);
        if (!res.success) return console.error("Download failed");

        console.log(res);
        this.loadTrack(res.file, {
            title: res.title,
            artist: res.artist,
            thumbnail: res.thumbnail,
        });

        await this.audioEngine.load(`/audio/${res.file}`);

        this.audioEngine.slowedReverb();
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

        playBtn.addEventListener("click", async () => {
            if (this.audioElement.paused) {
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

        this.audioElement.addEventListener("timeupdate", () => {
            const currentTime = this.audioElement.currentTime;
            const duration = this.audioElement.duration;

            if (!isNaN(duration) && duration > 0) {
                const pct = (currentTime / duration) * 100;
                progressBar.style.width = `${pct}%`;
            }

            currentTimeEl.textContent = this.formatTime(currentTime);
            if (!isNaN(duration)) {
                durationEl.textContent = this.formatTime(duration);
            }
        });

        progressBar.parentElement.addEventListener("click", (e) => {
            const audio = this.audioElement;

            if (!audio.duration || audio.readyState < 2) return;

            const rect = progressBar.parentElement.getBoundingClientRect();
            const pct = (e.clientX - rect.left) / rect.width;
            const newTime = audio.duration * pct;

            if (audio.seekable.length > 0) {
                const end = audio.seekable.end(audio.seekable.length - 1);
                if (newTime <= end) {
                    audio.currentTime = newTime;
                } else {
                    console.warn(
                        "Chrome cannot seek beyond buffered/ranged data"
                    );
                }
            }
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
    }

    async initFrame() {
        this.arrayElement.push({
            name: "content",
            element: Html.from(".content"),
        });
        this.arrayElement.push({
            name: "search",
            element: Html.from("#search") /*.on("input", () => {
                showSuggestions();
            })*/,
        });
        this.arrayElement.push({
            name: "suggestions-list",
            element: Html.from("#suggestionsList"),
        });

        await this.homeRender();

        /* Suggestion (Beta)
        const suggestions = [
            "leokarlo mulan bass boosted",
            "leokarlo mulan",
            "il bat lekchan",
            "clams casino cloud rap type beat",
            "track 10 best part",
            "who are you under there",
            "clams casino",
        ];

        const self = this;
        function showSuggestions() {
            const suggestionsList = self.get("suggestions-list");
            suggestionsList.html("");
            const input = self.get("search").getValue().toLowerCase();

            if (input.length === 0) {
                suggestionsList.style({
                    display: "none",
                });
                return;
            }

            const filtered = suggestions.filter((item) =>
                item.toLowerCase().includes(input)
            );

            if (filtered.length > 0) {
                filtered.forEach((item) => {
                    const li = new Html("li");
                    li.html(`
                        ${item}
                        <i class="fas fa-ellipsis-h"></i>
                    `);
                    suggestionsList.append(li);
                });
                suggestionsList.style({
                    display: "block",
                });
            } else {
                suggestionsList.style({
                    display: "none",
                });
            }
        }*/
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
                                .appendTo(this.get(`caroucel-home-${idx}`)),
                        });
                    }
                    break;
            }
        }
    }
}

(async () => {
    await new App().init();
})();
