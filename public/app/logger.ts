export type LogLevel = "info" | "warn" | "error" | "debug" | "success";

export interface LogEntry {
    timestamp: string;
    level: LogLevel;
    args: any[];
}

export interface LoggerOptions {
    colors?: Partial<Record<LogLevel, string>>;
}

export interface ProtectionOptions {
    allowedSources: string[];
    allowedHttpRequest: (string | RegExp)[];
}

export class Logger {
    public logs: LogEntry[] = [];
    public name: string;
    private colors: Record<LogLevel, string>;

    private originalLog = console.log;
    private originalWarn = console.warn;
    private originalError = console.error;
    private originalDebug = console.debug;

    constructor(name: string, options: LoggerOptions = {}) {
        this.name = name;
        this.colors = {
            info: "#7289da",
            warn: "#ffa500",
            error: "#ff0000",
            debug: "#808080",
            success: "#00ff00",
            ...options.colors,
        };
    }

    public init(): void {
        console.log = (...args: any[]) => this.log("info", ...args);
        console.warn = (...args: any[]) => this.log("warn", ...args);
        console.error = (...args: any[]) => this.log("error", ...args);
        console.debug = (...args: any[]) => this.log("debug", ...args);
    }

    public log(level: LogLevel, ...args: any[]): void {
        const timestamp = new Date().toISOString();
        const color = this.colors[level] ?? this.colors.info;

        const hasStyleFormat = typeof args[0] === "string" && args[0].includes("%c");

        const prefix = `%c[${timestamp}] [${this.name}] [${level.toUpperCase()}]`;
        const style = `color: ${color}; font-weight: bold;`;

        const logFn = this.originalLog;

        if (hasStyleFormat) {
            logFn.call(console, `${prefix}%c ${args[0]}`, style, "", ...args.slice(1));
        } else {
            logFn.call(console, prefix, style, ...args);
        }

        this.logs.push({ timestamp, level, args });
    }

    public info(...args: any[]): void {
        this.log("info", ...args);
    }

    public warn(...args: any[]): void {
        this.log("warn", ...args);
    }

    public error(...args: any[]): void {
        this.log("error", ...args);
    }

    public debug(...args: any[]): void {
        this.log("debug", ...args);
    }

    public success(...args: any[]): void {
        this.log("success", ...args);
    }
}

export class ProtectionCore {
    public readonly data = {
        protectionCoreName: "chlams_nexalith_core",
        protectionCoreVersion: "0.0.1",
        protectionCoreAuthor: "Mewax07",
    };

    private options: ProtectionOptions;
    private logger: Logger;

    constructor(options: Partial<ProtectionOptions> = {}) {
        this.options = {
            allowedSources: [],
            allowedHttpRequest: [],
            ...options,
        };
        this.logger = new Logger(this.data.protectionCoreName);
    }

    public init(): this {
        const self = this;

        this.logger.info("Initializing Protection Core...");

        const isTraceAllowed = (stack: string) => this.options.allowedSources.some((src) => stack.includes(src));

        const domManipulationMethods: (keyof Element)[] = ["append", "appendChild", "insertBefore", "replaceChild", "prepend"];
        domManipulationMethods.forEach((method) => {
            this.hookMethod(Element.prototype, method, isTraceAllowed);
        });

        const queryMethods = ["getElementById", "getElementsByClassName", "getElementsByName", "getElementsByTagName", "getElementsByTagNameNS", "querySelector", "querySelectorAll"];
        queryMethods.forEach((getter) => {
            this.hookMethod(document, getter, isTraceAllowed);
        });

        this.hookMethod(HTMLHeadElement.prototype, "appendChild", isTraceAllowed);
        this.hookMethod(HTMLBodyElement.prototype, "appendChild", isTraceAllowed);

        const originalCreateElement = document.createElement.bind(document);
        document.createElement = <K extends keyof HTMLElementTagNameMap>(tagName: K, options?: ElementCreationOptions): HTMLElementTagNameMap[K] => {
            if (tagName.toLowerCase() === "iframe") {
                this.logger.warn("🚫 Création d'iframe bloquée !");
                return document.createElement("div") as any;
            }
            return originalCreateElement(tagName, options);
        };

        const originalFetch = window.fetch.bind(window);
        (window as any).fetch = (resource: RequestInfo | URL, init?: RequestInit) => {
            const url = typeof resource === "string" ? resource : resource instanceof URL ? resource.href : resource.url;
            if (this.isBlockedUrl(url)) {
                this.logger.warn("🚫 Tentative de requête fetch bloquée:", url);
                return Promise.reject(new Error(`Blocked fetch request: ${url}`));
            }
            return originalFetch(resource, init);
        };

        const originalXHROpen = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function (method: string, url: string | URL, ...args: any[]): void {
            const urlStr = url.toString();
            if (self.isBlockedUrl(urlStr)) {
                self.logger.warn("🚫 Tentative de requête XHR bloquée:", urlStr);
                return;
            }
            return originalXHROpen.apply(this, [method, url, ...args] as any);
        };

        const overrideHistoryMethod = (method: "pushState" | "replaceState") => {
            const original = history[method];
            history[method] = (...args: any[]) => {
                // FIXME: Add correct typage for resolve (not any)
                const result = original.apply(this, args as any);
                window.dispatchEvent(new Event(method.toLowerCase()));
                window.dispatchEvent(new Event("locationchange"));
                return result;
            };
        };
        overrideHistoryMethod("pushState");
        overrideHistoryMethod("replaceState");

        return this;
    }

    private isBlockedUrl(url: string): boolean {
        for (const allowed of this.options.allowedHttpRequest) {
            if (typeof allowed === "string" && url.startsWith(allowed)) {
                return false;
            } else if (allowed instanceof RegExp && allowed.test(url)) {
                return false;
            }
        }

        const blockedPatterns = [/%7B/, /%7D/, /%5B/, /%5D/, /[\\{\\}\\[\\]]/, /\[%7Bimage%7D\]/];
        return blockedPatterns.some((pattern) => pattern.test(url));
    }

    private hookMethod(obj: any, methodName: string, isAllowed: (stack: string) => boolean): void {
        const original = obj[methodName];
        if (typeof original !== "function") return;

        obj[methodName] = function (...args: any[]) {
            const stack = new Error().stack || "";
            if (isAllowed(stack)) {
                return original.apply(this, args);
            } else {
                this.logger.warn(`[${methodName}] Blocked call from:`, stack);
                return null;
            }
        };
    }
}
