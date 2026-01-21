import { Logger } from "./logger";

export interface RequestOptions {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: any;
    query?: Record<string, any>;
    headers?: Record<string, string>;
    signal?: AbortSignal;
    responseType?: "auto" | "json" | "text" | "blob";
    timeout?: number;
    retry?: number;
    retryDelay?: number;
    params?: Record<string, string | number>;
}

export interface ApiErrorInfo {
    status: number;
    url: string;
    details?: any;
}

export class ApiError extends Error {
    public status: number;
    public url: string;
    public details?: any;

    constructor(message: string, { status, url, details }: ApiErrorInfo) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.url = url;
        this.details = details;
    }
}

export class ApiClient {
    public baseUrl: string;
    public defaultHeaders: Record<string, string>;
    public logger?: Logger;
    public credentials?: RequestCredentials;

    constructor({
        baseUrl = typeof window !== "undefined" ? window.location.origin : "",
        defaultHeaders = {},
        logger,
        credentials = "same-origin",
    }: {
        baseUrl?: string;
        defaultHeaders?: Record<string, string>;
        logger?: Logger;
        credentials?: RequestCredentials;
    } = {}) {
        this.baseUrl = baseUrl.replace(/\/+$/, "");
        this.defaultHeaders = defaultHeaders;
        this.logger = logger;
        this.credentials = credentials;
    }

    buildPath(route: string, params: Record<string, string | number> = {}): string {
        const first = route.startsWith("/") ? route : "/" + route.replaceAll(".", "/");

        return first.replace(/:([A-Za-z0-9_]+)/g, (_, k) => encodeURIComponent(params[k]?.toString() ?? ""));
    }

    toQuery(query: Record<string, any> = {}): string {
        const sp = new URLSearchParams();
        for (const [k, v] of Object.entries(query)) {
            if (v === undefined || v === null) continue;

            if (Array.isArray(v)) {
                v.forEach((x) => sp.append(k, String(x)));
            } else if (typeof v === "object") {
                sp.append(k, JSON.stringify(v));
            } else {
                sp.append(k, String(v));
            }
        }
        const s = sp.toString();
        return s ? "?" + s : "";
    }

    private async parse(res: Response, responseType: RequestOptions["responseType"]): Promise<any> {
        const ct = res.headers.get("content-type") || "";

        if (responseType === "blob") return res.blob();
        if (responseType === "text") return res.text();
        if (responseType === "json") return res.json();

        if (ct.includes("application/json")) return res.json();
        if (ct.includes("text/")) return res.text();

        return res.blob();
    }

    async request<T = any>(route: string, opts: RequestOptions = {}): Promise<T> {
        const { method = "GET", body, query, headers = {}, responseType = "auto", signal, timeout = 12000, retry = 0, retryDelay = 400, params = {} } = opts;

        const url = this.baseUrl + this.buildPath(route, params) + this.toQuery(query);
        const allHeaders: Record<string, string> = { ...this.defaultHeaders, ...headers };

        const init: RequestInit = {
            method,
            headers: allHeaders,
            credentials: this.credentials,
            signal,
        };

        if (body !== undefined && body !== null) {
            if (body instanceof FormData) {
                init.body = body;
            } else if (typeof body === "string" || body instanceof Blob) {
                init.body = body;
            } else {
                allHeaders["Content-Type"] ??= "application/json";
                init.body = JSON.stringify(body);
            }
        }

        const doFetch = async (): Promise<T> => {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort("timeout"), timeout);

            init.signal = controller.signal;

            try {
                const res = await fetch(url, init);
                clearTimeout(timer);

                if (!res.ok) {
                    let details;
                    try {
                        details = await this.parse(res, "auto");
                    } catch {}
                    throw new ApiError(`HTTP ${res.status} on ${url}`, {
                        status: res.status,
                        url,
                        details,
                    });
                }
                return this.parse(res, responseType);
            } catch (err) {
                clearTimeout(timer);
                throw err;
            }
        };

        let lastErr: any;
        for (let attempt = 0; attempt <= retry; attempt++) {
            try {
                const out = await doFetch();
                this.logger?.info?.("[API]", method, url);
                return out;
            } catch (err) {
                lastErr = err;
                if (attempt < retry) {
                    this.logger?.warn?.(`[API:retry] ${method} ${url} (attempt ${attempt + 1}) failed:`, err instanceof Error ? err.message : err);
                    await new Promise((r) => setTimeout(r, retryDelay));
                    continue;
                }
                this.logger?.error?.(`[API:fail] ${method} ${url} failed after ${attempt} retries:`, lastErr);
                throw lastErr;
            }
        }

        throw lastErr;
    }

    get<T = any>(route: string, opts: Omit<RequestOptions, "method"> = {}): Promise<T> {
        return this.request<T>(route, { ...opts, method: "GET" });
    }

    post<T = any>(route: string, opts: Omit<RequestOptions, "method"> = {}): Promise<T> {
        return this.request<T>(route, { ...opts, method: "POST" });
    }

    put<T = any>(route: string, opts: Omit<RequestOptions, "method"> = {}): Promise<T> {
        return this.request<T>(route, { ...opts, method: "PUT" });
    }

    patch<T = any>(route: string, opts: Omit<RequestOptions, "method"> = {}): Promise<T> {
        return this.request<T>(route, { ...opts, method: "PATCH" });
    }

    delete<T = any>(route: string, opts: Omit<RequestOptions, "method"> = {}): Promise<T> {
        return this.request<T>(route, { ...opts, method: "DELETE" });
    }
}

export interface Song {
    type: "SONG" | "VIDEO";
    videoId: string;
    name: string;
    artist: {
        artistId: string | null;
        name: string;
    };
    duration: number;
    thumbnails: {
        url: string;
        width: number;
        height: number;
    }[];
    formats: any[];
    adaptiveFormats: any[];
}

export type ServerAPI = {
    home(): any;
    search(): any[];
    searchSongs(): Song[];
    song(): Song;
    download(): { success: boolean; file: string };
};

export function makeServer(api: ApiClient) {
    return {
        home: () => {
            return api.post<any>("home");
        },

        search: (query: string) => {
            return api.post<any[]>("search", { body: { query } });
        },

        searchSongs: (query: string) => {
            return api.post<Song[]>("search.songs", { body: { query } });
        },

        song: (id: string) => {
            return api.get<Song>("song/:id", { params: { id } });
        },

        download: (url: string, quality?: string) => {
            return api.post<{ success: boolean; file: string }>("download", { body: { url, quality } });
        },
    };
}
